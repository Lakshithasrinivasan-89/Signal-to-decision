from collections import Counter
from datetime import datetime
from typing import Dict, List, Literal, Optional, Tuple
import numpy as np
from sklearn.cluster import KMeans
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import silhouette_score
from sklearn.metrics.pairwise import cosine_similarity

from app.schemas.analysis import (
    ClusterMemberOut,
    ClusterOut,
    FeedbackItemInput,
    SentimentResult,
)
from app.services.embeddings import generate_embeddings
from app.services.sentiment import analyze_sentiment
from app.services.text_cleaner import clean_feedback_text


def _parse_iso_date(raw: Optional[str]) -> Optional[datetime]:
    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


def _compute_trend(dates: List[Optional[datetime]]) -> Literal["UP", "STABLE", "DOWN"]:
    valid_dates = sorted([d for d in dates if d is not None])
    if len(valid_dates) < 4:
        return "STABLE"
    midpoint = valid_dates[0] + (valid_dates[-1] - valid_dates[0]) / 2
    earlier = sum(1 for d in valid_dates if d <= midpoint)
    recent = len(valid_dates) - earlier
    if earlier == 0:
        return "UP" if recent > 0 else "STABLE"
    ratio = (recent - earlier) / earlier
    if ratio >= 0.15:
        return "UP"
    if ratio <= -0.15:
        return "DOWN"
    return "STABLE"


def _extract_cluster_label(cluster_texts: List[str], all_texts: List[str], fallback_idx: int) -> Tuple[str, List[str]]:
    """Extract readable cluster title and top keywords using discriminative TF-IDF over cluster text."""
    joined_cluster = " ".join(cluster_texts).strip()
    if not joined_cluster:
        return f"Feedback Theme {fallback_idx + 1}", ["general"]

    vectorizer = TfidfVectorizer(
        ngram_range=(1, 2),
        stop_words="english",
        max_features=300,
        min_df=1,
    )
    try:
        # Compare this cluster document against the rest of the corpus
        other_docs = [t for t in all_texts if t not in set(cluster_texts)]
        corpus = [joined_cluster] + (other_docs if other_docs else [joined_cluster])
        mat = vectorizer.fit_transform(corpus)
        terms = np.array(vectorizer.get_feature_names_out())
        row = mat[0].toarray().ravel()
        top_indices = row.argsort()[::-1][:6]
        keywords = [str(terms[i]) for i in top_indices if row[i] > 0]
    except Exception:
        keywords = []

    if not keywords:
        return f"Feedback Theme {fallback_idx + 1}", ["feedback"]

    # Prefer a meaningful 2-gram or top two unigrams for a crisp title
    bigrams = [k for k in keywords if " " in k]
    if bigrams:
        primary = bigrams[0].title()
        secondary = next((k.title() for k in keywords if k not in bigrams[0]), "")
        title = f"{primary} ({secondary})" if secondary and len(primary) < 18 else primary
    else:
        title = " & ".join(k.title() for k in keywords[:2])

    return title, keywords[:5]


def run_clustering_pipeline(
    items: List[FeedbackItemInput],
    algorithm: Literal["auto", "kmeans", "hdbscan"] = "auto",
    num_clusters: Optional[int] = None,
    min_cluster_size: int = 5,
):
    cleaned_items: List[str] = []
    sentiments: List[SentimentResult] = []

    for item in items:
        cleaned = clean_feedback_text(item.text)
        label, score = analyze_sentiment(cleaned)
        cleaned_items.append(cleaned if cleaned else item.text.strip())
        sentiments.append(
            SentimentResult(
                id=item.id,
                cleaned_text=cleaned if cleaned else item.text.strip(),
                sentiment_label=label,
                sentiment_score=score,
            )
        )

    n = len(items)
    embeddings, embedding_model, is_fallback = generate_embeddings(cleaned_items)

    used_algo = "kmeans"
    sil_score: Optional[float] = None
    labels: np.ndarray

    if n <= 2:
        labels = np.zeros(n, dtype=int)
        used_algo = "single-group"
    elif algorithm == "hdbscan":
        try:
            from sklearn.cluster import HDBSCAN

            clusterer = HDBSCAN(min_cluster_size=min(min_cluster_size, max(2, n // 3)), metric="cosine")
            labels = clusterer.fit_predict(embeddings.astype(np.float64))
            used_algo = "hdbscan"
            # Reassign noise (-1) to nearest valid cluster if any valid clusters exist
            valid_mask = labels >= 0
            if valid_mask.any() and (~valid_mask).any():
                unique_valid = [c for c in np.unique(labels) if c >= 0]
                centroids = np.vstack([embeddings[labels == c].mean(axis=0) for c in unique_valid])
                for idx in np.where(~valid_mask)[0]:
                    sims = cosine_similarity(embeddings[idx : idx + 1], centroids)[0]
                    labels[idx] = unique_valid[int(np.argmax(sims))]
            elif not valid_mask.any():
                labels = np.zeros(n, dtype=int)
        except Exception:
            algorithm = "kmeans"

    if algorithm in ("auto", "kmeans") and n > 2:
        if num_clusters is not None:
            k = max(2, min(num_clusters, n - 1))
            km = KMeans(n_clusters=k, random_state=42, n_init=10)
            labels = km.fit_predict(embeddings)
            used_algo = "kmeans"
        else:
            k_min = min(3, n - 1)
            k_max = min(9, max(k_min, n // 4))
            best_k = k_min
            best_sil = -1.0
            best_labels = None
            for k in range(k_min, k_max + 1):
                km = KMeans(n_clusters=k, random_state=42, n_init=10)
                cand = km.fit_predict(embeddings)
                if len(set(cand)) < 2:
                    continue
                score = float(silhouette_score(embeddings, cand, metric="cosine"))
                if score > best_sil:
                    best_sil = score
                    best_k = k
                    best_labels = cand
            if best_labels is None:
                km = KMeans(n_clusters=k_min, random_state=42, n_init=10)
                labels = km.fit_predict(embeddings)
            else:
                labels = best_labels
                sil_score = round(best_sil, 4)
            used_algo = f"kmeans-silhouette(k={best_k})"

    if sil_score is None and len(set(labels)) > 1 and n > len(set(labels)):
        try:
            sil_score = round(float(silhouette_score(embeddings, labels, metric="cosine")), 4)
        except Exception:
            sil_score = None

    unique_clusters = sorted(set(int(c) for c in labels))
    clusters_out: List[ClusterOut] = []

    for c_idx, cid in enumerate(unique_clusters):
        member_indices = [i for i, lbl in enumerate(labels) if int(lbl) == cid]
        cluster_vecs = embeddings[member_indices]
        centroid = cluster_vecs.mean(axis=0, keepdims=True)
        sims = cosine_similarity(cluster_vecs, centroid).ravel()

        # Order members by similarity to centroid descending; top 3 are representative
        ranked = sorted(zip(member_indices, sims), key=lambda x: x[1], reverse=True)
        members: List[ClusterMemberOut] = []
        for pos, (m_idx, sim) in enumerate(ranked):
            members.append(
                ClusterMemberOut(
                    feedback_id=items[m_idx].id,
                    similarity_score=round(float(max(0.0, min(1.0, sim))), 4),
                    is_representative=(pos < 3),
                )
            )

        c_texts = [cleaned_items[i] for i in member_indices]
        title, keywords = _extract_cluster_label(c_texts, cleaned_items, c_idx)

        c_sentiments = [sentiments[i] for i in member_indices]
        avg_sent = round(sum(s.sentiment_score for s in c_sentiments) / len(c_sentiments), 4)
        dist_counts = Counter(s.sentiment_label for s in c_sentiments)
        sentiment_dist = {
            "POSITIVE": int(dist_counts.get("POSITIVE", 0)),
            "NEUTRAL": int(dist_counts.get("NEUTRAL", 0)),
            "NEGATIVE": int(dist_counts.get("NEGATIVE", 0)),
        }

        confidence = round(float(np.clip(np.mean(sims) * 100.0, 25.0, 99.0)), 2)
        c_dates = [_parse_iso_date(items[i].date) for i in member_indices]
        trend = _compute_trend(c_dates)

        top_area = Counter(items[i].product_area or "General" for i in member_indices).most_common(1)[0][0]
        description = (
            f"Cluster of {len(member_indices)} feedback items primarily affecting {top_area}. "
            f"Dominant themes: {', '.join(keywords[:3])}. "
            f"Sentiment breakdown: {sentiment_dist['NEGATIVE']} negative, "
            f"{sentiment_dist['NEUTRAL']} neutral, {sentiment_dist['POSITIVE']} positive."
        )

        clusters_out.append(
            ClusterOut(
                title=title,
                description=description,
                keywords=keywords,
                size=len(member_indices),
                avg_sentiment=avg_sent,
                sentiment_dist=sentiment_dist,
                confidence=confidence,
                trend_direction=trend,
                members=members,
            )
        )

    clusters_out.sort(key=lambda c: c.size, reverse=True)

    return {
        "ai_generated": True,
        "engine_used": "nlp-pipeline-v1",
        "embedding_model": embedding_model,
        "clustering_algorithm": used_algo,
        "is_fallback": is_fallback,
        "silhouette_score": sil_score,
        "total_analyzed": n,
        "sentiments": sentiments,
        "clusters": clusters_out,
    }

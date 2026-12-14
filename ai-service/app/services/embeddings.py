import os
from typing import List, Tuple
import numpy as np
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

_MODEL_CACHE = None


def generate_embeddings(texts: List[str]) -> Tuple[np.ndarray, str, bool]:
    """
    Generate semantic embeddings for feedback texts.
    Uses sentence-transformers when enabled and installed; otherwise falls back deterministically
    to L2-normalized TF-IDF + TruncatedSVD (Latent Semantic Analysis).
    Returns: (embeddings_matrix, model_name, is_fallback)
    """
    use_st = os.getenv("USE_SENTENCE_TRANSFORMERS", "false").lower() == "true"
    model_name = os.getenv("EMBEDDING_MODEL", "all-MiniLM-L6-v2")

    if use_st:
        global _MODEL_CACHE
        try:
            from sentence_transformers import SentenceTransformer

            if _MODEL_CACHE is None:
                _MODEL_CACHE = SentenceTransformer(model_name)
            vecs = _MODEL_CACHE.encode(texts, normalize_embeddings=True, show_progress_bar=False)
            return np.asarray(vecs, dtype=np.float32), f"sentence-transformers/{model_name}", False
        except Exception:
            pass

    vectorizer = TfidfVectorizer(
        ngram_range=(1, 2),
        min_df=1,
        max_features=2500,
        stop_words="english",
        sublinear_tf=True,
    )
    tfidf = vectorizer.fit_transform(texts)
    n_docs, n_terms = tfidf.shape
    max_components = min(64, n_docs - 1, n_terms - 1)

    if max_components >= 2:
        svd = TruncatedSVD(n_components=max_components, random_state=42)
        dense = svd.fit_transform(tfidf)
    else:
        dense = tfidf.toarray()

    normed = normalize(dense, norm="l2", axis=1)
    return np.asarray(normed, dtype=np.float32), "deterministic-tfidf-svd-lsa", True

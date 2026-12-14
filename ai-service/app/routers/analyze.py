from fastapi import APIRouter
from app.schemas.analysis import (
    ClusterAnalysisRequest,
    ClusterAnalysisResponse,
    InsightRequest,
    InsightResponse,
    SentimentBatchRequest,
    SentimentBatchResponse,
)
from app.services.clustering import run_clustering_pipeline
from app.services.insights import generate_grounded_insight
from app.services.sentiment import analyze_sentiment
from app.services.text_cleaner import clean_feedback_text

router = APIRouter(prefix="/analyze", tags=["AI Analysis"])


@router.post("/cluster", response_model=ClusterAnalysisResponse)
def analyze_clusters(payload: ClusterAnalysisRequest):
    return run_clustering_pipeline(
        items=payload.items,
        algorithm=payload.algorithm,
        num_clusters=payload.num_clusters,
        min_cluster_size=payload.min_cluster_size,
    )


@router.post("/sentiment", response_model=SentimentBatchResponse)
def analyze_sentiment_batch(payload: SentimentBatchRequest):
    results = []
    for item in payload.items:
        cleaned = clean_feedback_text(item.text)
        label, score = analyze_sentiment(cleaned)
        results.append(
            {
                "id": item.id,
                "cleaned_text": cleaned,
                "sentiment_label": label,
                "sentiment_score": score,
            }
        )
    return {
        "ai_generated": True,
        "engine_used": "lexicon-negation-sentiment-v1",
        "results": results,
    }


@router.post("/insights", response_model=InsightResponse)
async def create_insight(payload: InsightRequest):
    return await generate_grounded_insight(payload.kind, payload.context)

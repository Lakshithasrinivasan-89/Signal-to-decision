from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class FeedbackItemInput(BaseModel):
    id: str
    text: str
    date: Optional[str] = None
    source: Optional[str] = None
    rating: Optional[int] = None
    product_area: Optional[str] = None


class ClusterAnalysisRequest(BaseModel):
    items: List[FeedbackItemInput] = Field(..., min_length=1)
    algorithm: Literal["auto", "kmeans", "hdbscan"] = "auto"
    num_clusters: Optional[int] = Field(default=None, ge=2, le=20)
    min_cluster_size: int = Field(default=5, ge=2, le=50)


class SentimentResult(BaseModel):
    id: str
    cleaned_text: str
    sentiment_label: Literal["POSITIVE", "NEUTRAL", "NEGATIVE"]
    sentiment_score: float


class ClusterMemberOut(BaseModel):
    feedback_id: str
    similarity_score: float
    is_representative: bool


class ClusterOut(BaseModel):
    title: str
    description: str
    keywords: List[str]
    size: int
    avg_sentiment: float
    sentiment_dist: Dict[str, int]
    confidence: float
    trend_direction: Literal["UP", "STABLE", "DOWN"]
    members: List[ClusterMemberOut]


class ClusterAnalysisResponse(BaseModel):
    ai_generated: bool = True
    engine_used: str
    embedding_model: str
    clustering_algorithm: str
    is_fallback: bool
    silhouette_score: Optional[float] = None
    total_analyzed: int
    sentiments: List[SentimentResult]
    clusters: List[ClusterOut]


class SentimentBatchRequest(BaseModel):
    items: List[FeedbackItemInput] = Field(..., min_length=1)


class SentimentBatchResponse(BaseModel):
    ai_generated: bool = True
    engine_used: str
    results: List[SentimentResult]


class InsightRequest(BaseModel):
    kind: Literal["cluster_summary", "problem_statement", "prioritization_explanation", "experiment_summary"]
    context: Dict[str, Any]


class InsightResponse(BaseModel):
    ai_generated: bool = True
    engine_used: str
    is_fallback: bool
    summary: str
    grounded_facts: List[str]

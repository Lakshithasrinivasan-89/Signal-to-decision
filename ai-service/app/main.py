from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers.analyze import router as analyze_router

app = FastAPI(
    title="Signal to Decision AI Service",
    description="NLP clustering, sentiment analysis, and evidence-grounded insight synthesis.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(analyze_router)


@app.get("/health")
def health_check():
    return {"status": "ok", "service": "signal-to-decision-ai"}

import asyncio
import httpx
from app.main import app
from app.services.sentiment import analyze_sentiment
from app.services.text_cleaner import clean_feedback_text


def _asgi_request(method: str, url: str, json_body=None):
    async def _call():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.request(method, url, json=json_body)

    return asyncio.run(_call())


def test_health_endpoint():
    res = _asgi_request("GET", "/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_text_cleaner_removes_html_and_urls():
    raw = "<p>Check https://flowdesk.io/docs please!   Very slow loading.</p>"
    cleaned = clean_feedback_text(raw)
    assert "<p>" not in cleaned
    assert "https://" not in cleaned
    assert "Very slow loading." in cleaned


def test_sentiment_negation_and_polarity():
    pos_label, pos_score = analyze_sentiment("Love the clean interface, super fast and intuitive!")
    neg_label, neg_score = analyze_sentiment("App is very slow, crashes often and onboarding is confusing.")
    _, negated_score = analyze_sentiment("The setup is not intuitive and not easy.")
    assert pos_label == "POSITIVE" and pos_score > 0
    assert neg_label == "NEGATIVE" and neg_score < 0
    assert negated_score < 0


def test_clustering_pipeline_groups_semantic_themes():
    items = [
        {"id": "f1", "text": "Onboarding tutorial is confusing and hard to complete.", "product_area": "Onboarding", "date": "2026-10-01T10:00:00Z"},
        {"id": "f2", "text": "First-time setup steps are very confusing for new users.", "product_area": "Onboarding", "date": "2026-10-05T10:00:00Z"},
        {"id": "f3", "text": "New user onboarding flow takes too long and is unclear.", "product_area": "Onboarding", "date": "2026-10-10T10:00:00Z"},
        {"id": "f4", "text": "Dashboard takes forever to load, very slow loading times.", "product_area": "Performance", "date": "2026-10-02T10:00:00Z"},
        {"id": "f5", "text": "App is sluggish and page loading speed is terrible.", "product_area": "Performance", "date": "2026-10-08T10:00:00Z"},
        {"id": "f6", "text": "Slow loading spinner whenever switching workspaces.", "product_area": "Performance", "date": "2026-10-12T10:00:00Z"},
        {"id": "f7", "text": "Too many email and push notifications, notification overload.", "product_area": "Notifications", "date": "2026-10-03T10:00:00Z"},
        {"id": "f8", "text": "Notification spam is overwhelming, cannot mute alerts.", "product_area": "Notifications", "date": "2026-10-09T10:00:00Z"},
        {"id": "f9", "text": "Constant notification alerts distract me during work.", "product_area": "Notifications", "date": "2026-10-14T10:00:00Z"},
    ]
    res = _asgi_request("POST", "/analyze/cluster", {"items": items, "num_clusters": 3})
    assert res.status_code == 200
    body = res.json()
    assert body["ai_generated"] is True
    assert body["total_analyzed"] == 9
    assert len(body["clusters"]) == 3
    total_members = sum(c["size"] for c in body["clusters"])
    assert total_members == 9
    for cluster in body["clusters"]:
        assert 0 <= cluster["confidence"] <= 100
        assert any(m["is_representative"] for m in cluster["members"])


def test_grounded_insight_fallback():
    res = _asgi_request(
        "POST",
        "/analyze/insights",
        {
            "kind": "prioritization_explanation",
            "context": {
                "feature_name": "Guided Checklist",
                "priority_score": 82.4,
                "impact": 88,
                "frequency": 79,
                "confidence": 84,
                "effort": 35,
            },
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["ai_generated"] is True
    assert "Guided Checklist" in data["summary"]
    assert "82.4" in data["summary"]

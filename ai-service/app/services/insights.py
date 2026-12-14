import json
import os
from typing import Any, Dict, List
import httpx


async def generate_grounded_insight(kind: str, context: Dict[str, Any]):
    """
    Generate an evidence-grounded analytical summary.
    Uses an external OpenAI-compatible LLM only when LLM_API_KEY is configured;
    otherwise generates a deterministic grounded narrative strictly from the supplied context.
    """
    api_key = os.getenv("LLM_API_KEY", "").strip()
    model = os.getenv("LLM_MODEL", "gpt-4o-mini")
    base_url = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")

    facts = _extract_grounded_facts(kind, context)
    deterministic = _build_deterministic_summary(kind, context, facts)

    if not api_key:
        return {
            "ai_generated": True,
            "engine_used": "deterministic-grounded-synthesizer",
            "is_fallback": True,
            "summary": deterministic,
            "grounded_facts": facts,
        }

    prompt = (
        f"You are an analytical product intelligence assistant. Write a concise 2-3 sentence '{kind}' summary.\n"
        "STRICT RULE: Only state numbers, metrics, and facts present in the JSON below. Do not invent facts.\n"
        f"FACTS JSON:\n{json.dumps(context, default=str)}"
    )
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{base_url}/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": model,
                    "temperature": 0.1,
                    "messages": [{"role": "user", "content": prompt}],
                },
            )
            resp.raise_for_status()
            data = resp.json()
            text = data["choices"][0]["message"]["content"].strip()
            return {
                "ai_generated": True,
                "engine_used": f"llm:{model}",
                "is_fallback": False,
                "summary": text,
                "grounded_facts": facts,
            }
    except Exception:
        return {
            "ai_generated": True,
            "engine_used": "deterministic-grounded-synthesizer",
            "is_fallback": True,
            "summary": deterministic,
            "grounded_facts": facts,
        }


def _extract_grounded_facts(kind: str, ctx: Dict[str, Any]) -> List[str]:
    facts: List[str] = []
    for key, val in ctx.items():
        if val is not None and isinstance(val, (str, int, float, bool)):
            facts.append(f"{key}: {val}")
    return facts[:10]


def _build_deterministic_summary(kind: str, ctx: Dict[str, Any], facts: List[str]) -> str:
    if kind == "cluster_summary":
        title = ctx.get("title", "Unnamed cluster")
        size = ctx.get("size", 0)
        avg_sent = ctx.get("avg_sentiment", 0)
        area = ctx.get("product_area", "the product")
        return (
            f"Cluster '{title}' groups {size} observed feedback records centered around {area}, "
            f"with a mean sentiment score of {avg_sent}. "
            "Recommendation: validate severity against funnel drop-off metrics before committing roadmap effort."
        )
    if kind == "problem_statement":
        title = ctx.get("title", "Identified problem")
        users = ctx.get("affected_users", 0)
        freq = ctx.get("feedback_frequency", 0)
        drop = ctx.get("funnel_drop_off", "N/A")
        return (
            f"Observed evidence links '{title}' to {freq} feedback reports across {users} distinct users, "
            f"coinciding with a measured funnel drop-off of {drop}%."
        )
    if kind == "prioritization_explanation":
        fname = ctx.get("feature_name", "Feature")
        score = ctx.get("priority_score", 0)
        impact = ctx.get("impact", 0)
        freq = ctx.get("frequency", 0)
        conf = ctx.get("confidence", 0)
        effort = ctx.get("effort", 0)
        return (
            f"'{fname}' achieved a weighted priority score of {score}/100 based on "
            f"Impact ({impact}), normalized Frequency ({freq}), Confidence ({conf}), and Effort ({effort} -> inverse {round(100 - float(effort), 2)})."
        )
    if kind == "experiment_summary":
        name = ctx.get("name", "Experiment")
        lift = ctx.get("relative_lift", "N/A")
        p_val = ctx.get("p_value", "N/A")
        sig = ctx.get("is_statistically_significant", False)
        return (
            f"Experiment '{name}' recorded a relative lift of {lift}% (p-value: {p_val}). "
            + ("Statistical significance criteria were met under the two-proportion z-test." if sig else "Statistical significance was not established from the available sample.")
        )
    return "Grounded summary generated from: " + "; ".join(facts)

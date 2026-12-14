import re
from typing import Dict, Literal, Tuple

_POSITIVE_LEXICON: Dict[str, float] = {
    "amazing": 0.85, "awesome": 0.8, "clean": 0.5, "clear": 0.45,
    "delightful": 0.8, "easy": 0.55, "efficient": 0.65, "excellent": 0.85,
    "fast": 0.6, "friendly": 0.55, "good": 0.55, "great": 0.75,
    "helpful": 0.65, "impressed": 0.7, "intuitive": 0.7, "love": 0.85,
    "loved": 0.85, "neat": 0.5, "nice": 0.5, "organized": 0.55,
    "perfect": 0.9, "productive": 0.65, "quick": 0.55, "reliable": 0.7,
    "responsive": 0.6, "seamless": 0.75, "smooth": 0.65, "solid": 0.55,
    "solved": 0.6, "useful": 0.6, "well": 0.4, "works": 0.4, "smoothly": 0.65,
}

_NEGATIVE_LEXICON: Dict[str, float] = {
    "annoying": -0.7, "awful": -0.85, "bad": -0.65, "bloated": -0.6,
    "broken": -0.85, "bug": -0.7, "bugs": -0.75, "buggy": -0.8,
    "chaotic": -0.7, "clunky": -0.65, "complex": -0.45, "complicated": -0.6,
    "confusing": -0.75, "confused": -0.65, "crash": -0.85, "crashes": -0.85,
    "crashing": -0.85, "delayed": -0.55, "difficult": -0.65, "disappointing": -0.75,
    "duplicate": -0.45, "error": -0.7, "errors": -0.7, "fail": -0.75,
    "failed": -0.75, "fails": -0.75, "freeze": -0.75, "freezes": -0.75,
    "frustrated": -0.8, "frustrating": -0.8, "hard": -0.45, "hate": -0.85,
    "impossible": -0.8, "lag": -0.7, "laggy": -0.75, "lags": -0.7,
    "lost": -0.6, "messy": -0.65, "missing": -0.6, "noise": -0.5,
    "noisy": -0.55, "overloaded": -0.65, "overload": -0.7, "overwhelming": -0.7,
    "painful": -0.75, "poor": -0.7, "problem": -0.55, "problems": -0.6,
    "slow": -0.7, "slower": -0.7, "sluggish": -0.75, "spam": -0.65,
    "stuck": -0.7, "terrible": -0.9, "timeout": -0.7, "timeouts": -0.75,
    "unable": -0.65, "unintuitive": -0.75, "unusable": -0.9, "useless": -0.85,
    "waste": -0.7, "worse": -0.75, "worst": -0.9,
}

_NEGATIONS = {"not", "no", "never", "hardly", "barely", "cant", "cannot", "dont", "doesnt", "didnt", "isnt", "wasnt", "without"}
_INTENSIFIERS = {"very": 1.3, "extremely": 1.45, "really": 1.25, "super": 1.3, "too": 1.2, "completely": 1.35, "totally": 1.3}
_TOKEN_RE = re.compile(r"[a-zA-Z']+")


def analyze_sentiment(cleaned_text: str) -> Tuple[Literal["POSITIVE", "NEUTRAL", "NEGATIVE"], float]:
    """Deterministic lexicon + negation + intensifier sentiment scorer returning (label, score in [-1, 1])."""
    tokens = [t.lower().replace("'", "") for t in _TOKEN_RE.findall(cleaned_text)]
    if not tokens:
        return "NEUTRAL", 0.0

    total = 0.0
    hits = 0
    for idx, tok in enumerate(tokens):
        val = _POSITIVE_LEXICON.get(tok)
        if val is None:
            val = _NEGATIVE_LEXICON.get(tok)
        if val is None:
            continue

        window = tokens[max(0, idx - 3) : idx]
        negated = any(w in _NEGATIONS for w in window)
        intensifier = 1.0
        for w in window:
            if w in _INTENSIFIERS:
                intensifier = max(intensifier, _INTENSIFIERS[w])

        adjusted = val * intensifier
        if negated:
            adjusted = -0.75 * adjusted

        total += adjusted
        hits += 1

    if hits == 0:
        return "NEUTRAL", 0.0

    # Smooth normalization into [-1, 1] using tanh-like saturation
    raw_avg = total / (hits ** 0.65)
    score = max(-1.0, min(1.0, round(raw_avg, 4)))

    if score >= 0.15:
        return "POSITIVE", score
    if score <= -0.15:
        return "NEGATIVE", score
    return "NEUTRAL", score

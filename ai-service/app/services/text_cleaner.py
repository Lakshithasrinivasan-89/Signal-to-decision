import html
import re


_URL_RE = re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE)
_HTML_TAG_RE = re.compile(r"<[^>]+>")
_WHITESPACE_RE = re.compile(r"\s+")
_BOILERPLATE_RE = re.compile(
    r"(sent from my (iphone|ipad|android)|best regards,|thanks,\s*$|cheers,\s*$)",
    re.IGNORECASE,
)


def clean_feedback_text(raw: str) -> str:
    """Normalize feedback text by stripping HTML, URLs, boilerplate, and extra whitespace."""
    if not raw:
        return ""
    text = html.unescape(raw)
    text = _HTML_TAG_RE.sub(" ", text)
    text = _URL_RE.sub(" ", text)
    text = _BOILERPLATE_RE.sub(" ", text)
    text = re.sub(r"[^\w\s.,!?'-]", " ", text)
    text = _WHITESPACE_RE.sub(" ", text).strip()
    return text

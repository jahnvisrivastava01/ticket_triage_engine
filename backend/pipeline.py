"""
Customer Review & Support Ticket Triage Engine - Cleaning & Guardrails
Made by Jahnvi Srivastava
"""

import re
from typing import Dict, List, Tuple

EMAIL_RE = re.compile(r"[\w.-]+@[\w.-]+\.\w+")
PHONE_RE = re.compile(r"\+?\d[\d\s\-()]{7,}\d")
ORDER_ID_RE = re.compile(r"(?i)(?:order|invoice|inv|ref)\s*#?\s*\d{3,}")
HTML_RE = re.compile(r"<[^>]+>")


def clean_and_redact(raw: str) -> Tuple[str, int, List[str]]:
    checks: List[str] = []
    text = HTML_RE.sub(" ", raw or "")
    if text != (raw or ""):
        checks.append("HTML Stripped")

    text, email_hits = EMAIL_RE.subn("[REDACTED_EMAIL]", text)
    text, phone_hits = PHONE_RE.subn("[REDACTED_PHONE]", text)
    text, order_hits = ORDER_ID_RE.subn("[REDACTED_ORDER_ID]", text)

    total_pii = email_hits + phone_hits + order_hits
    checks.append(f"PII Redacted ({total_pii})" if total_pii > 0 else "No PII Detected")

    text = re.sub(r"!{2,}", "!", text)
    text = re.sub(r"\?{2,}", "?", text)
    text = re.sub(r"\s+", " ", text).strip()
    checks.append("Whitespace Normalized")
    return text, total_pii, checks


def normalize_sentiment(raw_sentiment: str, lower: str) -> str:
    s = (raw_sentiment or "").strip()
    if s in ("Very Negative", "Negative"):
        return "Negative"
    if s == "Positive":
        return "Positive"
    if s == "Neutral":
        return "Neutral"

    neg_words = ["fail", "failed", "crash", "charged twice", "overcharged", "refund", "bug", "freeze", "syncing", "expired", "delay", "urgent"]
    pos_words = ["love", "great", "smooth", "awesome", "resolved", "saves"]
    neg_score = sum(1 for w in neg_words if w in lower)
    pos_score = sum(1 for w in pos_words if w in lower)
    if neg_score > pos_score:
        return "Negative"
    if pos_score > neg_score:
        return "Positive"
    return "Neutral"


def run_triage(
    raw_text: str,
    seed_sentiment: str = "",
    seed_priority: str = "",
    seed_category: str = "",
    seed_subcategory: str = "",
) -> Dict:
    cleaned, pii_count, checks = clean_and_redact(raw_text)
    lower = cleaned.lower()
    sentiment = normalize_sentiment(seed_sentiment, lower)

    valid_priorities = {"Low", "Medium", "High", "Critical"}
    if seed_priority in valid_priorities:
        urgency = seed_priority
    else:
        if any(k in lower for k in ["charged twice", "overcharged", "fraud", "outage", "urgent"]):
            urgency = "Critical"
        elif any(k in lower for k in ["crash", "freeze", "failed", "syncing", "expired"]):
            urgency = "High"
        elif sentiment == "Negative" or "delay" in lower:
            urgency = "Medium"
        else:
            urgency = "Low"

    tags: List[str] = []
    if seed_category:
        tags.append(seed_category)
    if seed_subcategory and seed_subcategory not in tags:
        tags.append(seed_subcategory)
    if not tags:
        tags.append("General Feedback")

    base_conf = 0.88 if seed_sentiment else 0.71
    signal = sum(1 for w in ["fail", "crash", "refund", "overcharged", "love", "smooth", "urgent"] if w in lower)
    confidence = round(min(0.97, base_conf + signal * 0.025), 2)
    needs_review = confidence < 0.72 or (seed_sentiment == "Very Negative" and urgency == "Critical")
    checks.append("Flagged for Human Review" if needs_review else "Auto-Routed Safely")

    return {
        "cleaned_text": cleaned,
        "sentiment": sentiment,
        "urgency": urgency,
        "tags": tags[:3],
        "confidence_score": confidence,
        "pii_redacted_count": pii_count,
        "needs_human_review": needs_review,
        "review_status": "needs_review" if needs_review else "auto_routed",
        "guardrail_checks": checks,
    }

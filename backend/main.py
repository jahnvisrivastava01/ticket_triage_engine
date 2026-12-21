"""
Customer Review & Support Ticket Triage Engine - FastAPI Backend (Paginated + Kaggle CSV)
Made by Jahnvi Srivastava
"""

import csv
import io
import math
import os
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import Boolean, Column, DateTime, Float, Integer, String, Text, create_engine, desc
from sqlalchemy.orm import Session, declarative_base, sessionmaker

from pipeline import run_triage

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./triage_engine.db")
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

CSV_PATH = Path(__file__).resolve().parent / "data" / "support_tickets_kaggle.csv"


class TicketModel(Base):
    __tablename__ = "triaged_tickets"

    id = Column(Integer, primary_key=True, index=True)
    ticket_id = Column(String(32), unique=True, index=True, nullable=False)
    source_channel = Column(String(64), nullable=False)
    category = Column(String(64), index=True, default="General Inquiry")
    product = Column(String(64), index=True, default="CloudSync Pro")
    region = Column(String(64), default="Global")
    raw_text = Column(Text, nullable=False)
    cleaned_text = Column(Text, nullable=False)
    sentiment = Column(String(24), index=True, nullable=False)
    urgency = Column(String(16), index=True, nullable=False)
    complaint_tags = Column(Text, nullable=False)
    confidence_score = Column(Float, nullable=False)
    csat_score = Column(Float, nullable=True)
    pii_redacted_count = Column(Integer, default=0)
    needs_human_review = Column(Boolean, default=False)
    review_status = Column(String(24), default="auto_routed")
    created_at = Column(DateTime, default=datetime.utcnow)


Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def parse_dt(val: str) -> datetime:
    if not val:
        return datetime.utcnow()
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(val.strip(), fmt)
        except ValueError:
            continue
    return datetime.utcnow()


def seed_from_kaggle_csv():
    if not CSV_PATH.exists():
        return
    db = SessionLocal()
    try:
        if db.query(TicketModel).count() > 0:
            return
        batch = []
        with open(CSV_PATH, newline="", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for idx, row in enumerate(reader, start=1):
                raw_msg = row.get("message") or ""
                res = run_triage(
                    raw_msg,
                    seed_sentiment=row.get("sentiment") or "",
                    seed_priority=row.get("priority") or "",
                    seed_category=row.get("category") or "",
                    seed_subcategory=row.get("subcategory") or "",
                )
                csat_raw = row.get("csat_score")
                csat_val = float(csat_raw) if csat_raw not in (None, "", "nan", "NaN") else None

                batch.append(
                    TicketModel(
                        ticket_id=row.get("ticket_id") or f"TKT-{idx:05d}",
                        source_channel=row.get("channel") or "email",
                        category=row.get("category") or "General Inquiry",
                        product=row.get("product") or "CloudSync Pro",
                        region=row.get("region") or "Global",
                        raw_text=raw_msg,
                        cleaned_text=res["cleaned_text"],
                        sentiment=res["sentiment"],
                        urgency=res["urgency"],
                        complaint_tags="; ".join(res["tags"]),
                        confidence_score=res["confidence_score"],
                        csat_score=csat_val,
                        pii_redacted_count=res["pii_redacted_count"],
                        needs_human_review=res["needs_human_review"],
                        review_status=res["review_status"],
                        created_at=parse_dt(row.get("created_at") or ""),
                    )
                )
                if len(batch) >= 500:
                    db.bulk_save_objects(batch)
                    db.commit()
                    batch.clear()
        if batch:
            db.bulk_save_objects(batch)
            db.commit()
    finally:
        db.close()


seed_from_kaggle_csv()

app = FastAPI(title="Customer Ticket Triage Engine API", version="3.0.0")

allowed = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "*").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed if allowed else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TriageRequest(BaseModel):
    source_channel: str = Field(default="email")
    product: str = Field(default="CloudSync Pro")
    raw_text: str = Field(..., min_length=3)


class ReviewStatusUpdate(BaseModel):
    review_status: str = Field(..., pattern="^(approved|auto_routed|needs_review|escalated)$")


def serialize_ticket(t: TicketModel) -> dict:
    return {
        "id": t.ticket_id,
        "source": t.source_channel,
        "category": t.category,
        "product": t.product,
        "region": t.region,
        "text": t.cleaned_text,
        "sentiment": t.sentiment,
        "urgency": t.urgency,
        "tags": [x for x in (t.complaint_tags or "").split("; ") if x],
        "confidence": t.confidence_score,
        "csatScore": t.csat_score,
        "piiRedacted": t.pii_redacted_count,
        "needsReview": t.needs_human_review,
        "reviewStatus": t.review_status,
        "createdAt": t.created_at.isoformat() if t.created_at else None,
    }


@app.get("/api/health")
def health():
    db_type = "postgresql" if DATABASE_URL.startswith("postgresql") else "sqlite"
    return {"status": "ok", "database": db_type, "dataset": "support_tickets_kaggle.csv"}


@app.get("/api/tickets")
def list_tickets(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=5, le=100),
    sentiment: Optional[str] = Query(default=None),
    urgency: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    product: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(TicketModel)
    if sentiment and sentiment != "ALL":
        query = query.filter(TicketModel.sentiment == sentiment)
    if urgency and urgency != "ALL":
        query = query.filter(TicketModel.urgency == urgency)
    if category and category != "ALL":
        query = query.filter(TicketModel.category == category)
    if product and product != "ALL":
        query = query.filter(TicketModel.product == product)
    if search:
        q = f"%{search.strip()}%"
        query = query.filter(
            TicketModel.cleaned_text.ilike(q)
            | TicketModel.ticket_id.ilike(q)
            | TicketModel.complaint_tags.ilike(q)
            | TicketModel.product.ilike(q)
        )

    total = query.count()
    total_pages = max(1, math.ceil(total / page_size))
    safe_page = min(page, total_pages)
    rows = (
        query.order_by(desc(TicketModel.created_at), desc(TicketModel.id))
        .offset((safe_page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "items": [serialize_ticket(r) for r in rows],
        "total": total,
        "page": safe_page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


@app.post("/api/triage/preview")
def preview_triage(payload: TriageRequest):
    res = run_triage(payload.raw_text)
    return {
        "source": payload.source_channel,
        "product": payload.product,
        "text": res["cleaned_text"],
        "sentiment": res["sentiment"],
        "urgency": res["urgency"],
        "tags": res["tags"],
        "confidence": res["confidence_score"],
        "piiRedacted": res["pii_redacted_count"],
        "needsReview": res["needs_human_review"],
        "reviewStatus": res["review_status"],
        "guardrailChecks": res["guardrail_checks"],
    }


@app.post("/api/triage")
def create_triaged_ticket(payload: TriageRequest, db: Session = Depends(get_db)):
    res = run_triage(payload.raw_text)
    count = db.query(TicketModel).count() + 1
    ticket_id = f"TKT-{count:05d}"
    while db.query(TicketModel).filter(TicketModel.ticket_id == ticket_id).first():
        count += 1
        ticket_id = f"TKT-{count:05d}"

    row = TicketModel(
        ticket_id=ticket_id,
        source_channel=payload.source_channel,
        category=res["tags"][0] if res["tags"] else "General Feedback",
        product=payload.product,
        region="Live Ingest",
        raw_text=payload.raw_text,
        cleaned_text=res["cleaned_text"],
        sentiment=res["sentiment"],
        urgency=res["urgency"],
        complaint_tags="; ".join(res["tags"]),
        confidence_score=res["confidence_score"],
        pii_redacted_count=res["pii_redacted_count"],
        needs_human_review=res["needs_human_review"],
        review_status=res["review_status"],
        created_at=datetime.utcnow(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    out = serialize_ticket(row)
    out["guardrailChecks"] = res["guardrail_checks"]
    return out


@app.patch("/api/tickets/{ticket_id}/review")
def update_review_status(ticket_id: str, payload: ReviewStatusUpdate, db: Session = Depends(get_db)):
    row = db.query(TicketModel).filter(TicketModel.ticket_id == ticket_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Ticket not found")
    row.review_status = payload.review_status
    row.needs_human_review = payload.review_status == "needs_review"
    db.commit()
    db.refresh(row)
    return serialize_ticket(row)


@app.get("/api/summary")
def get_summary(db: Session = Depends(get_db)):
    rows = db.query(TicketModel).all()
    total = len(rows)
    urgent = sum(1 for r in rows if r.urgency in ("High", "Critical"))
    neg = sum(1 for r in rows if r.sentiment == "Negative")
    pos = sum(1 for r in rows if r.sentiment == "Positive")
    neu = sum(1 for r in rows if r.sentiment == "Neutral")
    pii_total = sum(r.pii_redacted_count for r in rows)
    review_count = sum(1 for r in rows if r.needs_human_review)
    avg_conf = round(sum(r.confidence_score for r in rows) / total, 3) if total else 0.0
    csat_vals = [r.csat_score for r in rows if r.csat_score is not None]
    avg_csat = round(sum(csat_vals) / len(csat_vals), 2) if csat_vals else 0.0

    tag_counter = Counter()
    prod_counter = Counter()
    cat_counter = Counter()
    for r in rows:
        prod_counter[r.product] += 1
        cat_counter[r.category] += 1
        for tag in (r.complaint_tags or "").split("; "):
            if tag:
                tag_counter[tag] += 1

    weekday_order = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    buckets = {d: {"day": d, "pos": 0, "neu": 0, "neg": 0} for d in weekday_order}
    for r in rows:
        if r.created_at:
            d = r.created_at.strftime("%a")
            if r.sentiment == "Positive":
                buckets[d]["pos"] += 1
            elif r.sentiment == "Negative":
                buckets[d]["neg"] += 1
            else:
                buckets[d]["neu"] += 1

    return {
        "total": total,
        "urgent": urgent,
        "negativePct": round((neg / total) * 100) if total else 0,
        "positiveCount": pos,
        "neutralCount": neu,
        "negativeCount": neg,
        "piiRedacted": pii_total,
        "needsReview": review_count,
        "avgConfidence": round(avg_conf * 100, 1),
        "avgCsat": avg_csat,
        "topTags": [{"tag": k, "count": v} for k, v in tag_counter.most_common(8)],
        "products": sorted(prod_counter.keys()),
        "categories": sorted(cat_counter.keys()),
        "dailyTrend": [buckets[d] for d in weekday_order],
    }


@app.get("/api/export/csv")
def export_csv(db: Session = Depends(get_db)):
    rows = db.query(TicketModel).order_by(desc(TicketModel.created_at)).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["ticket_id", "source_channel", "product", "category", "sentiment", "urgency", "confidence", "csat_score", "review_status", "cleaned_text"])
    for r in rows:
        writer.writerow([
            r.ticket_id, r.source_channel, r.product, r.category, r.sentiment,
            r.urgency, r.confidence_score, r.csat_score, r.review_status, r.cleaned_text,
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=kaggle_triaged_tickets.csv"},
    )

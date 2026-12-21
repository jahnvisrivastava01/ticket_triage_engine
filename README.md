# Customer Review & Support Ticket Triage Engine

**Made by Jahnvi Srivastava**

An end-to-end support ticket ingestion, guardrail, and analytics pipeline built with **FastAPI, PostgreSQL, and React**. It transforms noisy customer feedback into structured urgency tiers, redacts sensitive PII locally, flags low-confidence predictions for human review, and surfaces weekly complaint trends in a responsive SaaS dashboard.

---

## Why I Built This & Design Decisions
* **Privacy-First Guardrails:** Raw support messages often contain emails, phone numbers, and HTML clutter. `pipeline.py` strips markup and redacts PII locally before classification and storage.
* **Confidence-Based Human Review:** Instead of blindly trusting automated labels on high-impact bugs, ambiguous tickets below the confidence threshold are routed to a `Human Review` queue.
* **PostgreSQL + SQLite Resilience:** Uses PostgreSQL (or Supabase) in production for strict schema enforcement and weekly `DATE_TRUNC` aggregations, with an automatic SQLite fallback (`triage_engine.db`) for zero-config local runs.
* **Interactive SaaS Analytics:** A responsive, theme-aware React dashboard featuring real-time triage testing, multi-filter queue search, pagination, and one-click CSV reporting.

---

## System Architecture
```text
Kaggle CSV / Live Feedback
        │
        ▼
┌──────────────────────────────────────────┐
│  Python ETL & Guardrails (pipeline.py)   │
│  • HTML & noise stripping                │
│  • Regex PII redaction (email / phone)   │
│  • Sentiment, urgency & tag extraction   │
│  • Confidence-based human-review flag    │
└───────────────────┬──────────────────────┘
                    │
                    ▼
┌──────────────────────────────────────────┐
│  PostgreSQL / SQLite (schema.sql)        │
│  • Normalized ticket storage             │
│  • Weekly sentiment & tag aggregations   │
└───────────────────┬──────────────────────┘
                    │
                    ▼
┌──────────────────────────────────────────┐
│  FastAPI + React Dashboard               │
│  • Weekly Summary KPIs & Stacked Charts  │
│  • Live Triage & Guardrail Lab           │
│  • Filterable Ticket Queue & CSV Export  │
└──────────────────────────────────────────┘

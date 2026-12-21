
# Customer Review & Support Ticket Triage Engine

**Made by Jahnvi Srivastava**

An end-to-end support ticket ingestion, guardrail, and analytics pipeline built with **FastAPI, Neon PostgreSQL, and React/Vite**. It transforms noisy customer feedback (2,000-row Kaggle dataset + live submissions) into structured urgency tiers, strips markup and redacts PII locally, routes low-confidence predictions to human review, and surfaces weekly complaint trends in a responsive SaaS dashboard with server-side pagination and CSV export.

---

## Live Deployment
- **Frontend (Vercel):** https://ticket-triage-engine.vercel.app/
- **Backend API (Render):** https://ticket-triage-engine.onrender.com
- **Database (Neon PostgreSQL):** Pooled `ap-southeast-1` (Singapore) instance (`neondb`), with automatic SQLite fallback (`triage_engine.db`) for zero-config local runs

---

## Key Features
- **Privacy-First PII Redaction:** Strips HTML clutter and redacts sensitive emails and phone numbers locally in `pipeline.py` before classification and database persistence.
- **Automated Triage & Urgency Tiering:** Classifies customer sentiment, urgency tiers, and issue tags across both the 2,000-row Kaggle dataset and live submitted feedback.
- **Confidence-Based Human Review Guardrail:** Flags ambiguous or low-confidence predictions for a dedicated `Human Review` queue rather than trusting automated labels blindly.
- **Server-Side Pagination & Filtering:** Filterable ticket queue supporting `10 / 15 / 30 / 50` rows per page with smooth Next/Prev navigation.
- **Weekly Analytics & CSV Export:** Dashboard KPIs, stacked weekly trend charts, and one-click CSV reporting (`/api/export/csv`).
- **Accessible SaaS UI:** Full-width, mobile-responsive React/Vite dashboard with Google Sans typography, light/dark theme toggle, and real-time triage testing lab.

---

## Why I Built This & Design Decisions
- **Privacy-First Guardrails:** Raw support messages frequently contain emails, phone numbers, and HTML noise. Running regex redaction and sanitization locally inside `pipeline.py` ensures raw PII is never stored or exposed downstream.
- **Human-in-the-Loop Safety:** High-impact customer complaints shouldn't rely solely on automated labels. Routing low-confidence predictions to `Human Review` keeps triage trustworthy.
- **PostgreSQL + SQLite Resilience:** Runs on **Neon PostgreSQL** (`psycopg[binary]` + SQLAlchemy `pool_pre_ping=True`) in production for strict schema enforcement and weekly `DATE_TRUNC` aggregations, while automatically falling back to local **SQLite** (`triage_engine.db`) if `DATABASE_URL` is unset.
- **Cloud-Native Lightweight Stack:** Deployed across Neon (DB), Render (FastAPI), and Vercel (React/Vite) with no local Docker overhead.

---

## System Architecture
```text
Kaggle CSV (2,000 rows) / Live Feedback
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
│  Neon PostgreSQL / SQLite (schema.sql)   │
│  • Normalized ticket storage             │
│  • Weekly sentiment & tag aggregations   │
└───────────────────┬──────────────────────┘
                    │
                    ▼
┌──────────────────────────────────────────┐
│  FastAPI (Render) + React (Vercel)       │
│  • Weekly Summary KPIs & Stacked Charts  │
│  • Live Triage & Guardrail Lab           │
│  • Paginated Queue & CSV Export          │
└──────────────────────────────────────────┘

```

---

## Tech Stack

* **Frontend:** React, Vite, CSS3 (Google Sans, responsive cards/tables, light/dark theme)
* **Backend:** FastAPI, Uvicorn, SQLAlchemy, `psycopg[binary]`, `python-dotenv`
* **Database:** Neon PostgreSQL (`ap-southeast-1` Singapore, pooled) + SQLite local fallback
* **Data / ETL:** Python, Pandas/CSV pipeline (`pipeline.py`), 2,000-row Kaggle support ticket dataset
* **Hosting:** Vercel (Frontend), Render (Backend), Neon (Database)

---

## Project Structure

```text
triage-engine-fullstack/
├── .gitignore
├── README.md
├── backend/
│   ├── .env.example
│   ├── main.py
│   ├── pipeline.py
│   ├── requirements.txt
│   ├── schema.sql
│   └── data/
│       └── support_tickets_kaggle.csv
└── frontend/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── main.jsx
        ├── App.jsx
        └── styles.css

```

---

## API Endpoints

* `GET /api/health` — Returns service status, active database engine (`postgresql` or `sqlite`), and dataset name.
```json
{"status":"ok","database":"postgresql","dataset":"support_tickets_kaggle.csv"}

```


* `GET /api/tickets?page=1&page_size=15` — Server-side paginated and filterable ticket queue.
* `GET /api/export/csv` — Downloads the triaged ticket dataset as a CSV file.

---

## Local Development

### 1. Clone the Repository

```powershell
git clone [https://github.com/jahnvisrivastava01/YOUR_REPO_NAME.git](https://github.com/jahnvisrivastava01/YOUR_REPO_NAME.git)
cd triage-engine-fullstack

```

### 2. Backend Setup (FastAPI + PostgreSQL/SQLite)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt

```

Create `backend/.env` (never commit `.env` to Git):

```env
DATABASE_URL=postgresql://USER:PASSWORD@ep-snowy-truth-bi753yib-pooler.c-5.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
ALLOWED_ORIGINS=http://localhost:5173

```

*(Omit `DATABASE_URL` to run locally on the automatic SQLite fallback `triage_engine.db`.)*

Start the API server:

```powershell
python -m uvicorn main:app --reload --port 8000

```

### 3. Frontend Setup (React + Vite)

```powershell
cd ../frontend
npm install

```

Create `frontend/.env`:

```env
VITE_API_URL=http://localhost:8000

```

Run the dev server:

```powershell
npm run dev

```

---

## Deployment Notes (Neon + Render + Vercel)

* **Neon PostgreSQL:** Run `backend/schema.sql` against `neondb` in the Neon SQL Editor and use the **pooled** connection string (`?sslmode=require`).
* **Render (Backend Web Service):**
* Root Directory: `backend`
* Build Command: `pip install -r requirements.txt`
* Start Command: `python -m uvicorn main:app --host 0.0.0.0 --port $PORT`
* Env Vars: `DATABASE_URL` (Neon pooled URI), `ALLOWED_ORIGINS` (`https://ticket-triage-engine.vercel.app,http://localhost:5173`)


* **Vercel (Frontend):**
* Root Directory: `frontend`
* Env Var: `VITE_API_URL=https://ticket-triage-engine.onrender.com` (no trailing slash)



---

## Author

Project built by **Jahnvi Srivastava**.

```


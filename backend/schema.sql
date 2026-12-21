-- Customer Review & Support Ticket Triage Engine (Kaggle Edition)
-- Made by Jahnvi Srivastava

CREATE TABLE IF NOT EXISTS triaged_tickets (
    id SERIAL PRIMARY KEY,
    ticket_id VARCHAR(32) UNIQUE NOT NULL,
    source_channel VARCHAR(64) NOT NULL,
    category VARCHAR(64) DEFAULT 'General Inquiry',
    product VARCHAR(64) DEFAULT 'CloudSync Pro',
    region VARCHAR(64) DEFAULT 'Global',
    raw_text TEXT NOT NULL,
    cleaned_text TEXT NOT NULL,
    sentiment VARCHAR(24) NOT NULL,
    urgency VARCHAR(16) NOT NULL,
    complaint_tags TEXT NOT NULL,
    confidence_score NUMERIC(4,2) NOT NULL,
    csat_score REAL,
    pii_redacted_count INT DEFAULT 0,
    needs_human_review BOOLEAN DEFAULT FALSE,
    review_status VARCHAR(24) DEFAULT 'auto_routed',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

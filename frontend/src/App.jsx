import React, { useCallback, useEffect, useState } from 'react';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');

const TAB_INFO = {
  overview: {
    title: 'Weekly Summary & Health',
    subtitle: '2,000 real Kaggle support tickets stored in PostgreSQL & served via FastAPI.',
  },
  triage: {
    title: 'Live Triage & Guardrail Lab',
    subtitle: 'Test messy feedback against regex cleaning, PII scrubbing, and auto-routing.',
  },
  queue: {
    title: 'Paginated Ticket Queue',
    subtitle: 'Smooth server-side pagination, mobile-friendly cards, search, and human review.',
  },
  architecture: {
    title: 'PostgreSQL & Pipeline',
    subtitle: 'Schema, pagination endpoint, and Render + Vercel + Supabase setup.',
  },
};

function sentimentClass(s) {
  if (s === 'Positive') return 'pill-pos';
  if (s === 'Negative') return 'pill-neg';
  return 'pill-neu';
}

function urgencyClass(u) {
  if (u === 'Critical') return 'pill-crit';
  if (u === 'High') return 'pill-neg';
  if (u === 'Medium') return 'pill-warn';
  return 'pill-neu';
}

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [theme, setTheme] = useState(() => localStorage.getItem('triage-theme') || 'dark');
  const [apiStatus, setApiStatus] = useState({ state: 'checking', db: '...' });

  const [summary, setSummary] = useState(null);
  const [queueData, setQueueData] = useState({ items: [], total: 0, page: 1, page_size: 15, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [tableKey, setTableKey] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  // Triage Lab
  const [source, setSource] = useState('email');
  const [product, setProduct] = useState('CloudSync Pro');
  const [rawInput, setRawInput] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [sentimentFilter, setSentimentFilter] = useState('ALL');
  const [urgencyFilter, setUrgencyFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [productFilter, setProductFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('triage-theme', theme);
  }, [theme]);

  const loadData = useCallback(async () => {
    setIsTransitioning(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams({
        page: String(page),
        page_size: String(pageSize),
        sentiment: sentimentFilter,
        urgency: urgencyFilter,
        category: categoryFilter,
        product: productFilter,
        search,
      });
      const [hRes, sRes, tRes] = await Promise.all([
        fetch(`${API_BASE}/api/health`),
        fetch(`${API_BASE}/api/summary`),
        fetch(`${API_BASE}/api/tickets?${params.toString()}`),
      ]);
      if (!hRes.ok || !sRes.ok || !tRes.ok) throw new Error('API error');
      const h = await hRes.json();
      setApiStatus({ state: 'online', db: h.database });
      setSummary(await sRes.json());
      setQueueData(await tRes.json());
      setTableKey((k) => k + 1);
    } catch {
      setApiStatus({ state: 'offline', db: 'unreachable' });
      setErrorMsg(`Cannot reach FastAPI at ${API_BASE}. Start it with: uvicorn main:app --reload`);
    } finally {
      setLoading(false);
      setTimeout(() => setIsTransitioning(false), 180);
    }
  }, [page, pageSize, sentimentFilter, urgencyFilter, categoryFilter, productFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handlePreview() {
    if (!rawInput.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/triage/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source_channel: source, product, raw_text: rawInput }),
      });
      if (res.ok) setPreview(await res.json());
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTicket() {
    if (!rawInput.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/triage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source_channel: source, product, raw_text: rawInput }),
      });
      if (res.ok) {
        setRawInput('');
        setPreview(null);
        setPage(1);
        await loadData();
        setActiveTab('queue');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewAction(ticketId, status) {
    const res = await fetch(`${API_BASE}/api/tickets/${ticketId}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ review_status: status }),
    });
    if (res.ok) await loadData();
  }

  const maxTrend = summary
    ? Math.max(1, ...summary.dailyTrend.map((d) => d.pos + d.neu + d.neg))
    : 1;
  const maxTag = summary && summary.topTags.length ? summary.topTags[0].count : 1;

  return (
    <div className="app-shell">
      <div className="ambient-glow glow-a" aria-hidden="true" />
      <div className="ambient-glow glow-b" aria-hidden="true" />

      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">TE</div>
          <div>
            <div className="brand-name">Triage Engine</div>
            <div className="brand-sub">PostgreSQL • Full-Stack AI</div>
          </div>
        </div>

        <nav className="nav-menu" aria-label="Main navigation">
          {[
            ['overview', 'Weekly Summary'],
            ['triage', 'Live Triage Lab'],
            ['queue', 'Ticket Queue'],
            ['architecture', 'SQL & Pipeline'],
          ].map(([key, label]) => (
            <button
              key={key}
              className={`nav-item ${activeTab === key ? 'active' : ''}`}
              onClick={() => setActiveTab(key)}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button
            className="theme-toggle"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          </button>

          <div className="status-card">
            <div className="status-line">
              <span className={`pulse-dot ${apiStatus.state === 'online' ? 'online' : 'offline'}`} />
              <span>API {apiStatus.state === 'online' ? 'Connected' : apiStatus.state}</span>
            </div>
            <div className="status-meta">DB: {apiStatus.db.toUpperCase()}</div>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div>
            <h1>{TAB_INFO[activeTab].title}</h1>
            <p>{TAB_INFO[activeTab].subtitle}</p>
          </div>
          <div className="topbar-actions">
            <a className="btn btn-secondary" href={`${API_BASE}/api/export/csv`} target="_blank" rel="noreferrer">
              Export CSV
            </a>
            <button className="btn btn-primary" onClick={() => setActiveTab('triage')}>
              + New Ticket
            </button>
          </div>
        </header>

        <main className="content">
          {errorMsg && <div className="alert-banner animate-in">{errorMsg}</div>}

          {activeTab === 'overview' && (
            <div className="tab-stage" key="overview">
              <div className="kpi-grid">
                <div className="card kpi-card animate-in">
                  <div className="kpi-label">Total Tickets</div>
                  <div className="kpi-value">{summary ? summary.total.toLocaleString() : '—'}</div>
                  <div className="kpi-meta">support_tickets_kaggle.csv</div>
                </div>
                <div className="card kpi-card animate-in" style={{ animationDelay: '60ms' }}>
                  <div className="kpi-label">High &amp; Critical</div>
                  <div className="kpi-value accent-red">{summary ? summary.urgent.toLocaleString() : '—'}</div>
                  <div className="kpi-meta">Escalation-ready queue</div>
                </div>
                <div className="card kpi-card animate-in" style={{ animationDelay: '120ms' }}>
                  <div className="kpi-label">Negative Share</div>
                  <div className="kpi-value">{summary ? `${summary.negativePct}%` : '—'}</div>
                  <div className="kpi-meta">Negative + Very Negative</div>
                </div>
                <div className="card kpi-card animate-in" style={{ animationDelay: '180ms' }}>
                  <div className="kpi-label">Avg CSAT Score</div>
                  <div className="kpi-value accent-green">{summary ? `${summary.avgCsat} / 5` : '—'}</div>
                  <div className="kpi-meta">{summary ? summary.needsReview : 0} flagged for review</div>
                </div>
              </div>

              <div className="two-col-grid">
                <div className="card animate-in" style={{ animationDelay: '100ms' }}>
                  <div className="card-header">
                    <h2>Sentiment by Weekday</h2>
                    <span className="card-hint">Aggregated across all loaded tickets</span>
                  </div>
                  <div className="stacked-chart">
                    {(summary?.dailyTrend || []).map((d, i) => (
                      <div className="chart-col" key={d.day}>
                        <div className="bar-stack">
                          <div className="seg seg-pos grow-bar" style={{ height: `${(d.pos / maxTrend) * 100}%`, animationDelay: `${i * 50}ms` }} />
                          <div className="seg seg-neu grow-bar" style={{ height: `${(d.neu / maxTrend) * 100}%`, animationDelay: `${i * 50 + 35}ms` }} />
                          <div className="seg seg-neg grow-bar" style={{ height: `${(d.neg / maxTrend) * 100}%`, animationDelay: `${i * 50 + 70}ms` }} />
                        </div>
                        <span className="chart-day">{d.day}</span>
                      </div>
                    ))}
                  </div>
                  <div className="legend-row">
                    <span><i className="dot dot-pos" />Positive</span>
                    <span><i className="dot dot-neu" />Neutral</span>
                    <span><i className="dot dot-neg" />Negative</span>
                  </div>
                </div>

                <div className="card animate-in" style={{ animationDelay: '160ms' }}>
                  <div className="card-header">
                    <h2>Top Categories &amp; Tags</h2>
                    <span className="card-hint">Billing, Technical Issue, Account Access &amp; more</span>
                  </div>
                  <div className="bar-list">
                    {(summary?.topTags || []).map((item, i) => (
                      <div key={item.tag}>
                        <div className="bar-row-top">
                          <span>{item.tag}</span>
                          <strong>{item.count}</strong>
                        </div>
                        <div className="bar-track">
                          <div className="bar-fill" style={{ width: `${(item.count / maxTag) * 100}%`, animationDelay: `${i * 55}ms` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'triage' && (
            <div className="two-col-grid tab-stage" key="triage">
              <div className="card animate-in">
                <div className="card-header">
                  <h2>Ingest Raw Feedback</h2>
                  <span className="card-hint">Persists new tickets directly to PostgreSQL</span>
                </div>
                <label className="field-label" htmlFor="source-select">Channel</label>
                <select id="source-select" className="input-field" value={source} onChange={(e) => setSource(e.target.value)}>
                  <option value="email">email</option>
                  <option value="whatsapp">whatsapp</option>
                  <option value="chat">chat</option>
                  <option value="helpdesk_portal">helpdesk_portal</option>
                </select>

                <label className="field-label" htmlFor="product-select">Product</label>
                <select id="product-select" className="input-field" value={product} onChange={(e) => setProduct(e.target.value)}>
                  <option>CloudSync Pro</option>
                  <option>DataDash</option>
                  <option>InvoiceFlow</option>
                  <option>TaskBoard</option>
                  <option>SecureVault</option>
                </select>

                <label className="field-label" htmlFor="raw-text">Raw Customer Message</label>
                <textarea
                  id="raw-text"
                  className="textarea-field"
                  rows={5}
                  value={rawInput}
                  onChange={(e) => setRawInput(e.target.value)}
                  placeholder="URGENT!! <br> Double charged on invoice #99214! Call +1 555-019-2834..."
                />

                <div className="form-actions">
                  <button className="btn btn-primary" disabled={busy} onClick={handlePreview}>
                    {busy ? 'Analyzing...' : 'Run Guardrails Preview'}
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() =>
                      setRawInput('URGENT!! <br> Double charged on invoice #99214! Email demo@example.com or call +1 555-019-2834.')
                    }
                  >
                    Load Messy Sample
                  </button>
                </div>
              </div>

              <div className="card animate-in" style={{ animationDelay: '80ms' }}>
                <div className="card-header">
                  <h2>Structured Pipeline Output</h2>
                </div>
                {!preview ? (
                  <p className="empty-state">Run a preview on the left to inspect regex cleaning, PII redaction, and guardrails.</p>
                ) : (
                  <div className="result-stack">
                    <div className="result-row">
                      <div>
                        <span className="field-label">Sentiment</span>
                        <span className={`pill ${sentimentClass(preview.sentiment)}`}>{preview.sentiment}</span>
                      </div>
                      <div>
                        <span className="field-label">Urgency</span>
                        <span className={`pill ${urgencyClass(preview.urgency)}`}>{preview.urgency}</span>
                      </div>
                      <div>
                        <span className="field-label">Confidence</span>
                        <div className="metric-big">{Math.round(preview.confidence * 100)}%</div>
                      </div>
                    </div>
                    <div>
                      <span className="field-label">Cleaned Text</span>
                      <div className="mono-box">{preview.text}</div>
                    </div>
                    <div className="chip-row">
                      {(preview.guardrailChecks || []).map((c) => (
                        <span className="badge badge-ok" key={c}>{c}</span>
                      ))}
                    </div>
                    <button className="btn btn-primary" disabled={busy} onClick={handleSaveTicket}>
                      Save Triaged Ticket to DB
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'queue' && (
            <div className="card tab-stage animate-in" key="queue">
              <div className="filter-bar">
                <input
                  type="text"
                  className="input-field search-field"
                  placeholder="Search ticket ID, message, product, or tag..."
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                />
                <select className="input-field filter-select" value={productFilter} onChange={(e) => { setProductFilter(e.target.value); setPage(1); }}>
                  <option value="ALL">All Products</option>
                  {(summary?.products || []).map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
                <select className="input-field filter-select" value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}>
                  <option value="ALL">All Categories</option>
                  {(summary?.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select className="input-field filter-select" value={sentimentFilter} onChange={(e) => { setSentimentFilter(e.target.value); setPage(1); }}>
                  <option value="ALL">All Sentiments</option>
                  <option value="Negative">Negative</option>
                  <option value="Neutral">Neutral</option>
                  <option value="Positive">Positive</option>
                </select>
                <select className="input-field filter-select" value={urgencyFilter} onChange={(e) => { setUrgencyFilter(e.target.value); setPage(1); }}>
                  <option value="ALL">All Priorities</option>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>

              <div className="pagination-bar">
                <div className="pagination-info">
                  Showing <strong>{queueData.items.length}</strong> of <strong>{queueData.total.toLocaleString()}</strong> tickets
                  {' '}• Page <strong>{queueData.page}</strong> of <strong>{queueData.total_pages}</strong>
                </div>
                <div className="pagination-controls">
                  <select
                    aria-label="Rows per page"
                    className="input-field page-size-select"
                    value={pageSize}
                    onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                  >
                    <option value={10}>10 / page</option>
                    <option value={15}>15 / page</option>
                    <option value={30}>30 / page</option>
                    <option value={50}>50 / page</option>
                  </select>
                  <button
                    className="btn btn-sm btn-secondary"
                    disabled={queueData.page <= 1 || isTransitioning}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Prev
                  </button>
                  <button
                    className="btn btn-sm btn-primary"
                    disabled={queueData.page >= queueData.total_pages || isTransitioning}
                    onClick={() => setPage((p) => Math.min(queueData.total_pages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>

              {loading ? (
                <p className="empty-state">Loading paginated tickets from PostgreSQL...</p>
              ) : (
                <div className={`table-shell ${isTransitioning ? 'is-swapping' : ''}`}>
                  <div className="table-wrap" key={tableKey}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>ID</th>
                          <th>Product</th>
                          <th>Channel</th>
                          <th>Cleaned Message</th>
                          <th>Sentiment</th>
                          <th>Priority</th>
                          <th>Review</th>
                        </tr>
                      </thead>
                      <tbody>
                        {queueData.items.map((t, idx) => (
                          <tr
                            key={t.id}
                            className="row-animate"
                            style={{ animationDelay: `${Math.min(idx, 18) * 28}ms` }}
                          >
                            <td data-label="ID"><strong>{t.id}</strong></td>
                            <td data-label="Product">{t.product}</td>
                            <td data-label="Channel">{t.source}</td>
                            <td data-label="Message" className="msg-cell">{t.text}</td>
                            <td data-label="Sentiment">
                              <span className={`pill ${sentimentClass(t.sentiment)}`}>{t.sentiment}</span>
                            </td>
                            <td data-label="Priority">
                              <span className={`pill ${urgencyClass(t.urgency)}`}>{t.urgency}</span>
                            </td>
                            <td data-label="Review">
                              {t.needsReview ? (
                                <button className="btn btn-sm btn-primary" onClick={() => handleReviewAction(t.id, 'approved')}>
                                  Approve
                                </button>
                              ) : (
                                <span className="badge badge-ok">{t.reviewStatus.replace('_', ' ')}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'architecture' && (
            <div className="card tab-stage animate-in" key="architecture">
              <div className="card-header">
                <h2>PostgreSQL &amp; Pagination Design</h2>
                <span className="card-hint">Run backend/schema.sql in Supabase or local PostgreSQL</span>
              </div>
              <pre className="code-block"><code>{`# backend/.env
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@db.YOUR_PROJECT.supabase.co:5432/postgres
ALLOWED_ORIGINS=http://localhost:5173,https://your-vercel-app.vercel.app

# Paginated API
GET /api/tickets?page=1&page_size=50&product=CloudSync%20Pro`}</code></pre>
            </div>
          )}
        </main>

        <footer className="site-footer">
          <div className="footer-left">Made by Jahnvi Srivastava</div>
          <div className="footer-right">Customer Review &amp; Support Ticket Triage Engine • PostgreSQL + FastAPI + React</div>
        </footer>
      </div>
    </div>
  );
}

# Cloudera PS · Consultant Project Portfolio

A Cloudera-branded survey for Professional Services consultants to submit CDP project histories. Built with static HTML/CSS/JS, Node API handlers, Supabase storage, and Netlify deployment.

## Quick start

```bash
cd consultant-project-survey
cp .env.example .env
# Edit .env with Supabase credentials and ADMIN_TOKEN

# Run schema in Supabase SQL Editor
# File: supabase/schema.sql

npm install
npm start
# Open http://localhost:3000
```

## Deploy (Netlify)

1. Push to GitHub and connect to Netlify, or deploy the folder directly.
2. Set environment variables in Netlify → Site settings → Environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`
   - `ADMIN_TOKEN`
   - `GROQ_API_KEY` (optional — enables AI polish on paragraph fields)
3. Deploy. API routes are handled by `netlify/functions/api.js`.

## Features

- **Resume-style form** — employee header + Geo(s) + repeatable project cards
- **Deployment environments** — DS, Public Cloud, On-premise (multi-select)
- **Solution areas** — NiFi, ETL, Data Lake, AI, GenAI Agents, App/Solutions, Platform
- **Offload targets** — Databricks, Snowflake, Teradata, DataStage, Confluent, Other
- **Categories** — Platform, App/Solutions, Data Prep/DE, AI/GenAI
- **AI polish** — rewrite paragraph fields (rate-limited; see guardrails below)
- **Admin dashboard** — view submissions, expand projects, export CSV
- **Flexible dates** — free-text (e.g. "Jan 2018", "Present")

## API

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/submissions` | None | Submit consultant + projects |
| POST | `/api/polish` | None | AI-polish paragraph text |
| GET | `/api/polish/status` | None | Check if AI polish is configured |
| GET | `/api/submissions` | Bearer `ADMIN_TOKEN` | List all submissions |
| GET | `/api/health` | None | Health check |

### AI polish guardrails

Server-enforced limits (configurable via env):

| Rule | Default |
|------|---------|
| Credits per browser session | 5 |
| Polishes per exact text version | 2 |
| Cooldown between requests | 8 seconds |
| Hourly limit per IP | 40 |
| Minimum input (project fields) | 20 chars, 4 words |
| Minimum input (background notes) | 10 chars, 2 words |
| Session binding | Signed token tied to IP, 4-hour TTL |

Set `POLISH_SIGNING_SECRET` in production (falls back to `ADMIN_TOKEN`).

## Docs

- [Design spec](docs/superpowers/specs/2026-08-30-consultant-project-survey-design.md)
- [Consultant email template](docs/consultant-email-template.md)
- [Rollout checklist](docs/rollout-checklist.md)

## Project structure

```
consultant-project-survey/
├── index.html          # Survey + admin UI
├── app.js              # Form logic
├── styles.css
├── lib/
│   ├── api-handlers.js
│   └── supabase-store.js
├── netlify/functions/api.js
├── server.js           # Local dev server
└── supabase/schema.sql
```

# Consultant Project History Survey — Design Spec

**Date:** 2026-08-30  
**Status:** Approved (custom web form selected)

## Problem

Professional services consultants hold years of project knowledge in their heads, but it is not centralized. Leadership needs a structured way to collect project histories going back as far as consultants remember — formatted like a resume — to build a searchable skills and experience inventory.

## Goals

1. Make it easy for every consultant to submit **all projects they remember**, not just recent ones.
2. Capture enough detail that each entry can serve as a **resume line item**.
3. Encourage **rich, free-form detail** while keeping a consistent structure for later analysis.
4. Store submissions in a database for export, search, and reporting.

## Non-Goals

- Validating customer names against CRM (v1)
- Automatic deduplication across consultants
- Public-facing portfolio pages
- SSO / corporate identity integration (v1 uses name + optional email)

## Data Model

### `consultant_submissions`

| Field | Type | Notes |
|-------|------|-------|
| id | bigint (identity) | Primary key |
| employee_name | text | Required |
| employee_email | text | Optional, for follow-up |
| primary_geo | text | Required — consultant's Geo(s) |
| notes | text | Optional free-form intro or context |
| submitted_at | timestamptz | Auto |
| updated_at | timestamptz | Auto on resubmit |

### `consultant_projects`

| Field | Type | Notes |
|-------|------|-------|
| id | bigint (identity) | Primary key |
| submission_id | bigint | FK → consultant_submissions |
| customer_name | text | Required |
| project_name | text | Required |
| geo | text | Project Geo — defaults to consultant primary_geo |
| cloud_provider | text | e.g. AWS, Azure, GCP, DS, on-prem |
| start_date | text | Flexible (e.g. "Jan 2018") |
| end_date | text | Flexible (e.g. "Mar 2020" or "Present") |
| use_case | text | Business problem / use case |
| responsibilities | text | What the consultant did |
| skills_tools | text | Technologies, platforms, tools |
| deployment_environments | jsonb | Array: DS, Public Cloud, On-premise |
| solution_areas | jsonb | Array: NiFi, ETL, Data Lake, AI, GenAI Agents, App/Solutions, Platform |
| offload_targets | jsonb | Array: Databricks, Snowflake, Teradata, DataStage, Confluent, Other |
| offload_other | text | Free-text for other offload targets |
| category | text | One of: Platform, App, Data Prep/DE, AI |
| sort_order | int | Display order within submission |

One submission = one consultant + N projects. Consultants can add unlimited project blocks before submitting.

## UX Design

### Landing / form screen

- Warm, professional intro encouraging consultants to go **as far back as they can remember**.
- Prompts to include: NiFi, ETL, Data Lake, AI, GenAI Agents, offloads (Databricks, Snowflake, Teradata, DataStage, Confluent), DS/public cloud/on-prem delivery, and Geo.
- Employee name, Geo(s), and optional email at the top — like a resume header.
- Repeatable **project cards** with deployment environment, solution areas, and offload targets (multi-select).
- "Add another project" button.
- Category selector as radio buttons with short descriptions.
- Submit → confirmation screen with option to add more later (new submission).

### Admin screen (protected by env token)

- Table of all submissions with project counts.
- Expand to view projects.
- Export JSON / CSV for downstream use.

## Architecture

```
Browser (static HTML/CSS/JS)
    ↓ POST /api/submissions
Netlify Function (or local server.js)
    ↓ service role key
Supabase (consultant_submissions + consultant_projects)
```

Same pattern as `cloudera-quiz-wheel`: static frontend, Node API handlers, Supabase backend, Netlify deploy.

## Category Definitions

| Category | When to use |
|----------|-------------|
| **Platform** | Infrastructure, cluster setup, security, migration, ops — DS, on-prem, or cloud |
| **App** | Application development, microservices, streaming apps, App/Solutions delivery |
| **Data Prep/DE** | ETL/ELT, NiFi, ingestion, Data Lake, Spark, offload pipelines |
| **AI** | ML, LLM, RAG, GenAI agents, model serving, feature stores |

## Solution Areas (multi-select per project)

NiFi · ETL · Data Lake · AI · GenAI Agents · App/Solutions · Platform

## Deployment Environments (multi-select per project)

DS · Public Cloud · On-premise

## Offload / Migration Targets (multi-select, optional)

Databricks · Snowflake · Teradata · DataStage · Confluent · Other (free text)

## Rollout

1. Deploy to Netlify with Supabase credentials.
2. Run `supabase/schema.sql` in Supabase SQL Editor.
3. Send consultant email (see `docs/consultant-email-template.md`) with survey link.
4. Monitor submissions via admin view.
5. Export data after collection window closes.

## Success Criteria

- ≥80% of consultants submit at least one project within 2 weeks.
- Average ≥3 projects per submission.
- Submissions contain usable detail in responsibilities and skills fields (qualitative review).

# Consultant Project Survey — Rollout Checklist

## Pre-launch (1–2 days)

- [ ] Create Supabase project (or reuse existing)
- [ ] Run `supabase/schema.sql` in Supabase SQL Editor
- [ ] Copy `.env.example` → `.env` and fill in:
  - `SUPABASE_URL`
  - `SUPABASE_SECRET_KEY` (secret key, not publishable)
  - `ADMIN_TOKEN` (long random string for admin export)
- [ ] Test locally: `npm install && npm start` → http://localhost:3000
- [ ] Submit a test entry and verify rows in Supabase Table Editor
- [ ] Deploy to Netlify (connect repo or drag-and-drop)
- [ ] Set Netlify environment variables (same as `.env`)
- [ ] Verify production: submit test → check Supabase → delete test rows
- [ ] Confirm admin view works: footer **Admin** → enter token → export CSV

## Launch day

- [ ] Customize `docs/consultant-email-template.md` with:
  - Survey URL
  - Deadline date
  - Contact name
- [ ] Send email to all consultants (or post in team Slack/Teams channel)
- [ ] Pin message with survey link for 2 weeks
- [ ] Share category definitions in a follow-up if needed

## During collection (2 weeks)

- [ ] Monitor submission count via admin dashboard daily
- [ ] Send reminder at **day 7** to non-responders
- [ ] Send final reminder **2 days before deadline**
- [ ] Answer questions promptly (dates, categories, duplicate submissions)

## Post-collection

- [ ] Export CSV from admin dashboard
- [ ] Review data quality (empty responsibilities, missing categories)
- [ ] Optionally reach out to consultants with thin submissions
- [ ] Archive raw CSV and share with stakeholders
- [ ] Plan next phase: dedup, search UI, skills matrix (if needed)

## Success metrics

| Metric | Target |
|--------|--------|
| Consultant response rate | ≥ 80% |
| Avg projects per submission | ≥ 3 |
| Submissions with detailed responsibilities | ≥ 70% |

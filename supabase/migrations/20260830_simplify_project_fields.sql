-- Simplified project fields: technical/functional use case, tools as jsonb
-- Run in Supabase SQL Editor

alter table public.consultant_projects
  add column if not exists functional_use_case text,
  add column if not exists tools_frameworks jsonb not null default '[]'::jsonb;

-- Relax profile fields (email-only sign-in)
alter table public.consultant_submissions
  alter column employee_name drop not null;

alter table public.consultant_submissions
  alter column primary_geo drop not null;

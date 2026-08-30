-- Run if you already created tables from the initial schema.sql

alter table public.consultant_submissions
  add column if not exists primary_geo text;

alter table public.consultant_projects
  add column if not exists geo text,
  add column if not exists cloud_provider text,
  add column if not exists deployment_environments jsonb not null default '[]'::jsonb,
  add column if not exists solution_areas jsonb not null default '[]'::jsonb,
  add column if not exists offload_targets jsonb not null default '[]'::jsonb,
  add column if not exists offload_other text;

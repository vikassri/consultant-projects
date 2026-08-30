-- Run in Supabase SQL Editor (Dashboard → SQL → New query)

create table if not exists public.consultant_submissions (
  id bigint generated always as identity primary key,
  employee_name text,
  employee_email text not null,
  primary_geo text,
  notes text,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.consultant_projects (
  id bigint generated always as identity primary key,
  submission_id bigint not null references public.consultant_submissions (id) on delete cascade,
  customer_name text,
  project_name text not null,
  is_private boolean not null default false,
  geo text,
  cloud_provider text,
  start_date text,
  end_date text,
  use_case text,
  functional_use_case text,
  responsibilities text,
  skills_tools text,
  tools_frameworks jsonb not null default '[]'::jsonb,
  deployment_environments jsonb not null default '[]'::jsonb,
  solution_areas jsonb not null default '[]'::jsonb,
  offload_targets jsonb not null default '[]'::jsonb,
  offload_other text,
  project_link text,
  project_link_type text,
  category text not null check (category in ('Platform', 'App', 'Data Prep/DE', 'AI')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists consultant_projects_submission_id_idx
  on public.consultant_projects (submission_id);

create index if not exists consultant_projects_category_idx
  on public.consultant_projects (category);

create index if not exists consultant_submissions_submitted_at_idx
  on public.consultant_submissions (submitted_at desc);

alter table public.consultant_submissions enable row level security;
alter table public.consultant_projects enable row level security;

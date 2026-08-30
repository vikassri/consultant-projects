-- Allow private/personal projects without a customer name

alter table public.consultant_projects
  add column if not exists is_private boolean not null default false;

alter table public.consultant_projects
  alter column customer_name drop not null;

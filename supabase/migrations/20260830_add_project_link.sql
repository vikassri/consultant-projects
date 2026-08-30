-- Add optional project resource link (GitHub, SharePoint, Confluence, etc.)

alter table public.consultant_projects
  add column if not exists project_link text;

-- Add optional project link type (GitHub, SharePoint, etc.)

alter table public.consultant_projects
  add column if not exists project_link_type text;

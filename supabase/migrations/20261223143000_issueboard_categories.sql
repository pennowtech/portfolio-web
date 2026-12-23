-- Configurable per-project issue categories (areas) for Issueboard (PORT-66).
-- Mirrors issueboard_labels with distinct accessible colors, plus a nullable
-- category_id FK on issueboard_issues so existing issues stay backward-compatible
-- and deleting a category cleanly unsets it (on delete set null).

create table if not exists public.issueboard_categories (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.issueboard_projects(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 40),
  normalized_name text generated always as (lower(trim(name))) stored,
  background_color text not null check (background_color ~ '^#[0-9a-fA-F]{6}$'),
  text_color text not null check (text_color ~ '^#[0-9a-fA-F]{6}$'),
  created_by text not null,
  created_at timestamptz not null default now(),
  unique (project_id, normalized_name)
);

alter table public.issueboard_categories enable row level security;
revoke all on table public.issueboard_categories from public, anon, authenticated;
grant all on table public.issueboard_categories to service_role;

alter table public.issueboard_issues
  add column if not exists category_id uuid null references public.issueboard_categories(id) on delete set null;

create index if not exists issueboard_issues_category_id_idx
  on public.issueboard_issues(category_id)
  where category_id is not null;

create or replace function public.issueboard_create_category(
  project_id_input uuid,
  name_input text,
  background_color_input text,
  text_color_input text,
  actor_input text
)
returns public.issueboard_categories language plpgsql security definer set search_path = '' as $$
declare created_category public.issueboard_categories;
begin
  if not exists (select 1 from public.issueboard_projects where id = project_id_input and archived_at is null) then
    raise exception 'Project not found or archived';
  end if;

  if exists (
    select 1 from public.issueboard_categories
    where project_id = project_id_input and normalized_name = lower(trim(name_input))
  ) then
    raise exception 'CATEGORY_EXISTS: a category with this name already exists in this project';
  end if;

  insert into public.issueboard_categories (project_id, name, background_color, text_color, created_by)
  values (project_id_input, trim(name_input), background_color_input, text_color_input, actor_input)
  returning * into created_category;

  insert into public.issueboard_audit_events (project_id, actor, action, safe_metadata)
  values (project_id_input, actor_input, 'category.created', jsonb_build_object('categoryId', created_category.id, 'name', created_category.name));

  return created_category;
end;
$$;
revoke all on function public.issueboard_create_category(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.issueboard_create_category(uuid, text, text, text, text) to service_role;

create or replace function public.issueboard_update_category(
  category_id_input uuid,
  name_input text,
  background_color_input text,
  text_color_input text,
  actor_input text
)
returns public.issueboard_categories language plpgsql security definer set search_path = '' as $$
declare updated_category public.issueboard_categories;
begin
  if not exists (select 1 from public.issueboard_categories where id = category_id_input) then
    raise exception 'Category not found';
  end if;

  if exists (
    select 1 from public.issueboard_categories c
    where c.id <> category_id_input
      and c.project_id = (select project_id from public.issueboard_categories where id = category_id_input)
      and c.normalized_name = lower(trim(name_input))
  ) then
    raise exception 'CATEGORY_EXISTS: a category with this name already exists in this project';
  end if;

  update public.issueboard_categories set
    name = trim(name_input),
    background_color = background_color_input,
    text_color = text_color_input
  where id = category_id_input
  returning * into updated_category;

  insert into public.issueboard_audit_events (project_id, actor, action, safe_metadata)
  values (updated_category.project_id, actor_input, 'category.updated', jsonb_build_object('categoryId', updated_category.id, 'name', updated_category.name));

  return updated_category;
end;
$$;
revoke all on function public.issueboard_update_category(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.issueboard_update_category(uuid, text, text, text, text) to service_role;

create or replace function public.issueboard_delete_category(
  category_id_input uuid,
  actor_input text
)
returns void language plpgsql security definer set search_path = '' as $$
declare target_category public.issueboard_categories;
begin
  select * into target_category from public.issueboard_categories where id = category_id_input;
  if target_category.id is null then raise exception 'Category not found'; end if;

  delete from public.issueboard_categories where id = category_id_input;

  insert into public.issueboard_audit_events (project_id, actor, action, safe_metadata)
  values (target_category.project_id, actor_input, 'category.deleted', jsonb_build_object('categoryId', category_id_input, 'name', target_category.name));
end;
$$;
revoke all on function public.issueboard_delete_category(uuid, text) from public, anon, authenticated;
grant execute on function public.issueboard_delete_category(uuid, text) to service_role;

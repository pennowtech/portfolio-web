-- PORT-149: link an existing issue to a parent (usually an epic) or unlink it, after creation.
-- Hierarchy stays at most three levels deep (epic -> issue -> subtask) and can never loop.
create or replace function public.issueboard_set_issue_parent(
  issue_id_input uuid,
  parent_issue_id_input uuid,
  actor_input text
)
returns public.issueboard_issues language plpgsql security definer set search_path = '' as $$
declare
  current_issue public.issueboard_issues;
  parent_issue public.issueboard_issues;
  updated_issue public.issueboard_issues;
  parent_level int := 0;
  subtree_height int := 0;
  cursor_id uuid;
begin
  select * into current_issue from public.issueboard_issues where id = issue_id_input and deleted_at is null;
  if current_issue.id is null then raise exception 'Issue not found'; end if;
  if current_issue.parent_issue_id is not distinct from parent_issue_id_input then return current_issue; end if;

  if parent_issue_id_input is not null then
    if parent_issue_id_input = issue_id_input then
      raise exception 'INVALID_PARENT: an issue cannot be its own parent';
    end if;
    select * into parent_issue from public.issueboard_issues
      where id = parent_issue_id_input and project_id = current_issue.project_id and deleted_at is null;
    if parent_issue.id is null then raise exception 'INVALID_PARENT: parent issue not found in this project'; end if;
    if current_issue.issue_type = 'epic' then
      raise exception 'INVALID_PARENT: an epic cannot sit under another issue';
    end if;

    -- Walk up from the new parent: refuse loops and count its depth (1 = top level).
    cursor_id := parent_issue_id_input;
    while cursor_id is not null loop
      if cursor_id = issue_id_input then
        raise exception 'INVALID_PARENT: that issue is already below this one';
      end if;
      parent_level := parent_level + 1;
      if parent_level > 10 then exit; end if;
      select parent_issue_id into cursor_id from public.issueboard_issues where id = cursor_id;
    end loop;

    -- Height of the moving issue's own subtree (0 = no children).
    if exists (select 1 from public.issueboard_issues where parent_issue_id = issue_id_input and deleted_at is null) then
      subtree_height := 1;
      if exists (
        select 1 from public.issueboard_issues child
        join public.issueboard_issues grandchild on grandchild.parent_issue_id = child.id and grandchild.deleted_at is null
        where child.parent_issue_id = issue_id_input and child.deleted_at is null
      ) then
        subtree_height := 2;
      end if;
    end if;

    if parent_level + 1 + subtree_height > 3 then
      raise exception 'INVALID_PARENT: that would nest issues more than three levels deep';
    end if;
  end if;

  update public.issueboard_issues
    set parent_issue_id = parent_issue_id_input, updated_by = actor_input
    where id = issue_id_input
    returning * into updated_issue;

  insert into public.issueboard_audit_events (project_id, issue_id, actor, action, safe_metadata)
  values (
    updated_issue.project_id, issue_id_input, actor_input, 'issue.parent_changed',
    jsonb_build_object('from', current_issue.parent_issue_id, 'to', parent_issue_id_input)
  );

  return updated_issue;
end;
$$;
revoke all on function public.issueboard_set_issue_parent(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.issueboard_set_issue_parent(uuid, uuid, text) to service_role;

-- PORT-158: change an existing issue's type in place. The issue keeps its id and key, so
-- comments, checklists, subtasks, relationships and history stay attached.
create or replace function public.issueboard_set_issue_type(
  issue_id_input uuid,
  issue_type_input text,
  actor_input text
)
returns public.issueboard_issues language plpgsql security definer set search_path = '' as $$
declare
  current_issue public.issueboard_issues;
  updated_issue public.issueboard_issues;
begin
  select * into current_issue from public.issueboard_issues where id = issue_id_input and deleted_at is null;
  if current_issue.id is null then raise exception 'Issue not found'; end if;
  if current_issue.issue_type = issue_type_input then return current_issue; end if;

  if issue_type_input = 'subtask' and current_issue.parent_issue_id is null then
    raise exception 'INVALID_TYPE_CHANGE: a subtask needs a parent issue';
  end if;
  if issue_type_input = 'epic' and current_issue.parent_issue_id is not null then
    raise exception 'INVALID_TYPE_CHANGE: an epic cannot sit under another issue';
  end if;

  update public.issueboard_issues
    set issue_type = issue_type_input, updated_by = actor_input
    where id = issue_id_input
    returning * into updated_issue;

  insert into public.issueboard_audit_events (project_id, issue_id, actor, action, safe_metadata)
  values (
    updated_issue.project_id, issue_id_input, actor_input, 'issue.type_changed',
    jsonb_build_object('from', current_issue.issue_type, 'to', issue_type_input)
  );

  return updated_issue;
end;
$$;
revoke all on function public.issueboard_set_issue_type(uuid, text, text) from public, anon, authenticated;
grant execute on function public.issueboard_set_issue_type(uuid, text, text) to service_role;

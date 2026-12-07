-- REQ-44: the owner of a team can switch it active / non-active.
-- Additive: one function, no table or column change. The only update path on teams.
-- The owner is read from auth.uid(), never from a parameter; only `active` is changed.

create function public.set_team_active(p_team uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_rows int;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  update public.teams set active = p_active where id = p_team and owner_id = v_uid;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'not found or not owner';
  end if;
end
$$;

revoke all on function public.set_team_active(uuid, boolean) from public, anon;
grant execute on function public.set_team_active(uuid, boolean) to authenticated;

-- Rollback: drop function public.set_team_active(uuid, boolean);

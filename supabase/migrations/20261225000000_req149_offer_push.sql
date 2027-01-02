-- REQ-149: push notification to the players an offer is meant for. Copied from docs/design/REQ-149.md.
-- Additive: one column, two service-only functions. Applied by a human, never by an agent.
-- Rollback: delete the function notify-offer first, then remove the two functions and the column push_sent_at
--   (functions: offer_push_targets(uuid, uuid) and delete_push_tokens(text[])). Only the push_sent_at markers are lost.

alter table public.replacement_offers add column push_sent_at timestamptz;  -- claim marker: at most one send per offer

-- Claims the offer (creator only, once, while it is new) and returns one row per phone of every player who sees it.
-- The recipient conditions are the same as in my_replacement_offers() (REQ-81).
create function public.offer_push_targets(p_offer uuid, p_caller uuid)
returns table (token text, language text, play_date date, start_time time, place text, court text)
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  update public.replacement_offers o set push_sent_at = now()
   where o.id = p_offer and o.created_by = p_caller and o.push_sent_at is null
     and o.cancelled_at is null
     and o.created_at > now() - interval '10 minutes'
   returning o.id into v_id;
  if v_id is null then return; end if;
  return query
    select pt.token, pp.language, o.play_date, t.start_time, t.place, t.court
    from public.replacement_offers o
    join public.teams t on t.id = o.team_id
    cross join public.profiles p
    join auth.users u on u.id = p.id and u.email_confirmed_at is not null
    join public.profile_private pp on pp.id = p.id
    join public.push_tokens pt on pt.user_id = p.id
    where o.id = v_id and t.active
      and p.id <> o.created_by and t.owner_id <> p.id
      and not exists (select 1 from public.team_members m where m.team_id = o.team_id and m.user_id = p.id)
      and (not exists (select 1 from public.replacement_offer_recipients r where r.offer_id = o.id)
           or exists (select 1 from public.replacement_offer_recipients r where r.offer_id = o.id and r.user_id = p.id));
end $$;
revoke all on function public.offer_push_targets(uuid, uuid) from public, anon, authenticated;
grant execute on function public.offer_push_targets(uuid, uuid) to service_role;

-- Removes phone tokens that the push service no longer accepts.
create function public.delete_push_tokens(p_tokens text[]) returns void
language sql security definer set search_path = '' as
$$ delete from public.push_tokens where token = any (p_tokens); $$;
revoke all on function public.delete_push_tokens(text[]) from public, anon, authenticated;
grant execute on function public.delete_push_tokens(text[]) to service_role;

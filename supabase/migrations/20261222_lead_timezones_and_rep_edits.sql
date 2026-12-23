begin;

alter table public.leads add column if not exists timezone text;
alter table public.leads alter column timezone drop default;
alter table public.leads alter column timezone drop not null;
do $$
begin
  if not exists (
    select 1 from pg_constraint where conrelid = 'public.leads'::regclass and conname = 'leads_timezone_check'
  ) then
    alter table public.leads add constraint leads_timezone_check check (timezone in ('EST', 'PST', 'CST', 'MST'));
  end if;
end $$;

drop function if exists public.rep_leads();
create function public.rep_leads() returns table (
  id uuid, first_name text, last_name text, phone text, email text, address text, city text, state text, zip text,
  appt_at timestamp, timezone text, notes text, stage text, sent boolean, company text, created_at timestamptz, can_edit boolean)
language sql stable security definer set search_path = '' as $$
  select l.id, l.first_name, d.last_name, d.phone, d.email, d.address, l.city, l.state, d.zip,
         l.appt_at, l.timezone, d.notes, l.stage, l.published_at is not null, c.company, l.created_at,
         l.published_at is null and l.audio_status = 'none' and l.created_at > now() - interval '10 minutes'
  from public.leads l
  join public.lead_details d on d.lead_id = l.id
  join public.clients c on c.id = l.client_id
  where l.rep_id = (select auth.uid()) and private.has_role('rep')
  order by l.created_at desc
$$;

drop function if exists public.add_lead(text,text,text,text,text,text,text,text,timestamp,text);
drop function if exists public.add_lead(text,text,text,text,text,text,text,text,timestamp,text,text);
create function public.add_lead(p_first_name text, p_last_name text, p_phone text, p_email text, p_address text,
  p_city text, p_state text, p_zip text, p_appt_at timestamp, p_notes text, p_timezone text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  is_rep boolean := private.has_role('rep');
  new_id uuid;
begin
  if not is_rep and not private.has_role('client') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_timezone is null or p_timezone not in ('EST', 'PST', 'CST', 'MST') then raise exception 'Choose a time zone.'; end if;
  insert into public.leads (source, client_id, rep_id, first_name, city, state, appt_at, timezone, published_at)
  values (case when is_rep then 'rep' else 'own' end, private.my_client(), case when is_rep then auth.uid() end,
          p_first_name, p_city, p_state, p_appt_at, p_timezone, case when is_rep then null else now() end)
  returning id into new_id;
  insert into public.lead_details (lead_id, last_name, phone, email, address, zip, notes)
  values (new_id, p_last_name, p_phone, coalesce(p_email, ''), p_address, p_zip, coalesce(p_notes, ''));
  insert into public.events (lead_id, user_id, text) values (new_id, auth.uid(), case when is_rep then 'Lead submitted' else 'Lead added' end);
  return new_id;
end $$;

drop function if exists public.edit_lead(uuid,text,text,text,text,text,text,text,text,timestamp,text);
drop function if exists public.edit_lead(uuid,text,text,text,text,text,text,text,text,timestamp,text,text);
create function public.edit_lead(p_lead uuid, p_first_name text, p_last_name text, p_phone text, p_email text, p_address text,
  p_city text, p_state text, p_zip text, p_appt_at timestamp, p_notes text, p_timezone text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_timezone is null or p_timezone not in ('EST', 'PST', 'CST', 'MST') then raise exception 'Choose a time zone.'; end if;
  update public.leads set first_name = p_first_name, city = p_city, state = p_state, appt_at = p_appt_at, timezone = p_timezone where id = p_lead;
  update public.lead_details set last_name = p_last_name, phone = p_phone, email = coalesce(p_email, ''), address = p_address,
    zip = p_zip, notes = coalesce(p_notes, '') where lead_id = p_lead;
end $$;

drop function if exists public.edit_rep_lead(uuid,text,text,text,text,text,text,text,text,timestamp,text,text);
create function public.edit_rep_lead(p_lead uuid, p_first_name text, p_last_name text, p_phone text, p_email text, p_address text,
  p_city text, p_state text, p_zip text, p_appt_at timestamp, p_notes text, p_timezone text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('rep') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_timezone is null or p_timezone not in ('EST', 'PST', 'CST', 'MST') then raise exception 'Choose a time zone.'; end if;
  update public.leads
  set first_name = p_first_name, city = p_city, state = p_state, appt_at = p_appt_at, timezone = p_timezone
  where id = p_lead and source = 'rep' and rep_id = (select auth.uid()) and published_at is null
    and audio_status = 'none' and created_at > now() - interval '10 minutes'
    and not exists (select 1 from public.lead_recordings r where r.lead_id = public.leads.id);
  if not found then return false; end if;
  update public.lead_details set last_name = p_last_name, phone = p_phone, email = coalesce(p_email, ''), address = p_address,
    zip = p_zip, notes = coalesce(p_notes, '') where lead_id = p_lead;
  insert into public.events (lead_id, user_id, text) values (p_lead, auth.uid(), 'Rep edited lead');
  return true;
end $$;

do $$
declare f regprocedure;
begin
  foreach f in array array[
    'public.rep_leads()', 'public.add_lead(text,text,text,text,text,text,text,text,timestamp,text,text)',
    'public.edit_lead(uuid,text,text,text,text,text,text,text,text,timestamp,text,text)',
    'public.edit_rep_lead(uuid,text,text,text,text,text,text,text,text,timestamp,text,text)']::regprocedure[]
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

commit;

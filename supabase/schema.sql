-- ThinkerCall portal: database for Supabase.
-- Run it once in a NEW Supabase project: SQL Editor, paste everything, Run.
-- It is all or nothing: if any line fails, nothing is changed.
--
-- The rule that matters most is enforced here, not only on the website:
-- a client cannot read a homeowner's private details until the lead is paid for.
--   leads             what a client may see before paying
--   lead_details      last name, phone, email, address, ZIP, notes: only after paying
--   lead_recordings   the uncut call and its words: only after paying

begin;

-- ---------------------------------------------------------------- tables

create table public.clients (
  id         bigint generated always as identity primary key,
  company    text not null check (length(company) between 1 and 120),
  created_at timestamptz not null default now()
);

-- One row per login. The passwords themselves are kept by Supabase, in auth.users.
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  role         text not null check (role in ('admin', 'client', 'rep')),
  name         text not null,
  email        text not null unique,
  client_id    bigint references public.clients (id),
  active       boolean not null default true,
  password_set boolean not null default false,
  created_at   timestamptz not null default now(),
  check (role = 'admin' or client_id is not null)
);
create unique index one_login_per_client on public.profiles (client_id) where role = 'client';
create index profiles_client on public.profiles (client_id);

create table public.leads (
  id                  uuid primary key default gen_random_uuid(),
  source              text not null check (source in ('rep', 'own')),
  client_id           bigint not null references public.clients (id),
  rep_id              uuid references public.profiles (id) on delete set null,
  first_name          text not null,
  city                text not null,
  state               text not null,
  appt_at             timestamp not null, -- the homeowner's local time, so it has no time zone
  timezone            text not null check (timezone in ('EST', 'PST', 'CST', 'MST')),
  stage               text not null default 'set' check (stage in
    ('set', 'confirmed', 'showed', 'adjuster', 'closed', 'materials', 'scheduled', 'completed', 'rescheduled', 'noshow', 'lost')),
  price_cents         integer check (price_cents > 0),
  published_at        timestamptz,
  unlock_requested_at timestamptz,
  unlocked_at         timestamptz,
  adjuster_at         timestamp,
  install_at          date,
  job_value_cents     bigint check (job_value_cents >= 0),
  client_notes        text not null default '',
  audio_status        text not null default 'none' check (audio_status in ('none', 'processing', 'review', 'failed')),
  censored_path       text,
  duration            real not null default 0,
  peaks_censored      jsonb not null default '[]',
  created_at          timestamptz not null default now(),
  -- A rep's lead can only go out with a bleeped recording and a price, and can only be unlocked once it is out.
  check (source = 'own' or published_at is null or (censored_path is not null and price_cents is not null)),
  check (unlocked_at is null or published_at is not null)
);
create index leads_client on public.leads (client_id);
create index leads_rep on public.leads (rep_id);

create table public.lead_details (
  lead_id   uuid primary key references public.leads (id) on delete cascade,
  last_name text not null,
  phone     text not null,
  email     text not null default '',
  address   text not null,
  zip       text not null,
  notes     text not null default ''
);

create table public.lead_recordings (
  lead_id        uuid primary key references public.leads (id) on delete cascade,
  original_path  text not null,
  error          text,
  words          jsonb not null default '[]',
  manual_ranges  jsonb not null default '[]',
  peaks_original jsonb not null default '[]'
);

create table public.events (
  id      bigint generated always as identity primary key,
  lead_id uuid not null references public.leads (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  text    text not null,
  at      timestamptz not null default now()
);
create index events_lead on public.events (lead_id);

create table public.emails (
  id       bigint generated always as identity primary key,
  to_email text not null,
  subject  text not null,
  html     text not null,
  status   text not null,
  error    text,
  at       timestamptz not null default now()
);

create table public.settings (key text primary key, value text not null);

-- One-time links for choosing a password. Only a fingerprint of each link is kept.
create table public.password_links (
  hash       text primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null
);
create index password_links_user on public.password_links (user_id);

-- Calendar refresh tokens are encrypted by the portal server; no user or admin can query this table.
create table public.calendar_connections (
  client_id            bigint primary key references public.clients (id) on delete cascade,
  google_email         text not null,
  refresh_token_cipher text not null,
  refresh_token_iv     text not null,
  refresh_token_tag    text not null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- A deterministic Google event ID makes retries safe after timeouts or reconnects.
create table public.calendar_sync (
  lead_id         uuid primary key references public.leads (id) on delete cascade,
  client_id       bigint not null references public.clients (id) on delete cascade,
  google_event_id text not null,
  status          text not null check (status in ('pending', 'synced', 'failed')),
  error           text,
  synced_at       timestamptz,
  updated_at      timestamptz not null default now(),
  unique (client_id, google_event_id)
);
create index calendar_sync_client_status on public.calendar_sync (client_id, status);

-- ---------------------------------------------------------------- who is asking

create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create function private.has_role(wanted text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active and p.role = wanted)
$$;

-- The company of the logged-in client or rep. Empty for anyone else, or when the login is turned off.
create function private.my_client() returns bigint
language sql stable security definer set search_path = '' as $$
  select p.client_id from public.profiles p where p.id = (select auth.uid()) and p.active and p.role <> 'admin'
$$;

-- True only when this client added the lead themselves or has paid for it.
create function private.is_open_to_me(lead uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role('client') and exists (
    select 1 from public.leads l
    where l.id = lead and l.client_id = private.my_client()
      and l.published_at is not null and (l.source = 'own' or l.unlocked_at is not null))
$$;

-- The admin, or the portal's own server. Stripe will use the second one later.
create function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_role('admin') or coalesce((select auth.role()), '') = 'service_role') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end $$;

revoke all on all functions in schema private from public;
grant execute on function private.has_role(text), private.my_client(), private.is_open_to_me(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------- who can read and change what

alter table public.clients         enable row level security;
alter table public.profiles        enable row level security;
alter table public.leads           enable row level security;
alter table public.lead_details    enable row level security;
alter table public.lead_recordings enable row level security;
alter table public.events          enable row level security;
alter table public.emails          enable row level security;
alter table public.settings        enable row level security;
alter table public.password_links  enable row level security; -- no policies: only the portal's server can use it
alter table public.calendar_connections enable row level security; -- no policies: only the portal's server can use it
alter table public.calendar_sync        enable row level security; -- no policies: only the portal's server can use it

-- The admin can do everything.
create policy admin_all on public.clients         for all to authenticated using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));
create policy admin_all on public.profiles        for all to authenticated using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));
create policy admin_all on public.leads           for all to authenticated using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));
create policy admin_all on public.lead_details    for all to authenticated using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));
create policy admin_all on public.lead_recordings for all to authenticated using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));
create policy admin_all on public.events          for all to authenticated using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));
create policy admin_all on public.emails          for all to authenticated using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));
create policy admin_all on public.settings        for all to authenticated using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));

-- Everyone else can only read, and only this. Their changes go through the functions below.
create policy own_company on public.clients  for select to authenticated using (id = (select private.my_client()));
create policy own_profile on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy client_leads on public.leads   for select to authenticated
  using ((select private.has_role('client')) and client_id = (select private.my_client()) and published_at is not null);
create policy paid_details on public.lead_details       for select to authenticated using (private.is_open_to_me(lead_id));
create policy paid_recording on public.lead_recordings  for select to authenticated using (private.is_open_to_me(lead_id));
create policy payment_text on public.settings           for select to authenticated using (key = 'payment_text' and (select private.has_role('client')));

-- Start from nothing, then allow only what is needed. Visitors who are not logged in get nothing at all.
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on public.clients, public.profiles, public.leads, public.lead_details,
  public.lead_recordings, public.events, public.emails, public.settings to authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
revoke all on public.calendar_connections, public.calendar_sync from public, anon, authenticated;
grant all on public.calendar_connections, public.calendar_sync to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- ---------------------------------------------------------------- what reps and clients can do

-- A rep's own leads, without the price or anything the client added.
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

-- A rep submits a lead for the client they call for. A client adds their own lead, which is open right away.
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

-- "Pay and unlock". It records the request and never opens the lead. True the first time.
create function public.request_unlock(p_lead uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('client') then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.leads set unlock_requested_at = now()
  where id = p_lead and client_id = private.my_client() and source = 'rep'
    and published_at is not null and unlocked_at is null and unlock_requested_at is null;
  if not found then return false; end if;
  insert into public.events (lead_id, user_id, text) values (p_lead, auth.uid(), 'Asked to unlock');
  return true;
end $$;

-- The admin can move any lead. A client can move the leads that are open to them.
create function public.set_stage(p_lead uuid, p_stage text, p_label text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not (private.has_role('admin') or private.is_open_to_me(p_lead)) then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.leads set stage = p_stage where id = p_lead and stage <> p_stage;
  if not found then return false; end if;
  insert into public.events (lead_id, user_id, text) values (p_lead, auth.uid(), 'Moved to ' || left(p_label, 40));
  return true;
end $$;

create function public.save_job(p_lead uuid, p_adjuster_at timestamp, p_install_at date, p_job_value_cents bigint, p_notes text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_open_to_me(p_lead) then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.leads set adjuster_at = p_adjuster_at, install_at = p_install_at, job_value_cents = p_job_value_cents, client_notes = coalesce(p_notes, '')
  where id = p_lead;
end $$;

-- ---------------------------------------------------------------- what the admin can do

create function public.add_client(p_user uuid, p_company text, p_name text, p_email text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare new_id bigint;
begin
  perform private.require_admin();
  insert into public.clients (company) values (p_company) returning id into new_id;
  insert into public.profiles (id, role, name, email, client_id) values (p_user, 'client', p_name, p_email, new_id);
  return new_id;
end $$;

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

-- Sends a lead to its client. p_checked is the bleeped file the admin listened to, so a newer one cannot slip out unheard.
create function public.send_lead(p_lead uuid, p_price_cents integer, p_checked text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.leads set price_cents = p_price_cents, published_at = now()
  where id = p_lead and source = 'rep' and published_at is null and audio_status = 'review' and censored_path = p_checked;
  if not found then return false; end if;
  insert into public.events (lead_id, user_id, text)
  select p_lead, auth.uid(), 'Sent to ' || c.company from public.leads l join public.clients c on c.id = l.client_id where l.id = p_lead;
  return true;
end $$;

-- The only way a lead opens. "Mark as paid" uses it now, and Stripe will use it later.
create function public.unlock_lead(p_lead uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.leads set unlocked_at = now() where id = p_lead and source = 'rep' and published_at is not null and unlocked_at is null;
  if not found then return false; end if;
  insert into public.events (lead_id, user_id, text) values (p_lead, auth.uid(), 'Payment received, details unlocked');
  return true;
end $$;

create function public.lock_lead(p_lead uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.leads set unlocked_at = null where id = p_lead and unlocked_at is not null;
  if not found then return false; end if;
  insert into public.events (lead_id, user_id, text) values (p_lead, auth.uid(), 'Locked again');
  return true;
end $$;

-- New functions can be called by everyone unless that is taken away first.
do $$
declare f regprocedure;
begin
  foreach f in array array[
    'public.rep_leads()', 'public.add_lead(text,text,text,text,text,text,text,text,timestamp,text,text)', 'public.request_unlock(uuid)',
    'public.set_stage(uuid,text,text)', 'public.save_job(uuid,timestamp,date,bigint,text)', 'public.add_client(uuid,text,text,text)',
    'public.edit_lead(uuid,text,text,text,text,text,text,text,text,timestamp,text,text)', 'public.edit_rep_lead(uuid,text,text,text,text,text,text,text,text,timestamp,text,text)', 'public.send_lead(uuid,integer,text)',
    'public.unlock_lead(uuid)', 'public.lock_lead(uuid)']::regprocedure[]
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

-- ---------------------------------------------------------------- recordings

-- A private folder with no access rules, so no login can open a file directly.
-- The portal's server checks the lead first, then plays the bleeped or the uncut file.
insert into storage.buckets (id, name, public) values ('recordings', 'recordings', false);

commit;

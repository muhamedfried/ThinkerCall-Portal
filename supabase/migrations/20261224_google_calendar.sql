begin;

create table if not exists public.calendar_connections (
  client_id            bigint primary key references public.clients (id) on delete cascade,
  google_email         text not null,
  refresh_token_cipher text not null,
  refresh_token_iv     text not null,
  refresh_token_tag    text not null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table if not exists public.calendar_sync (
  lead_id         uuid primary key references public.leads (id) on delete cascade,
  client_id       bigint not null references public.clients (id) on delete cascade,
  google_event_id text not null,
  status          text not null check (status in ('pending', 'synced', 'failed')),
  error           text,
  synced_at       timestamptz,
  updated_at      timestamptz not null default now(),
  unique (client_id, google_event_id)
);
create index if not exists calendar_sync_client_status on public.calendar_sync (client_id, status);

alter table public.calendar_connections enable row level security;
alter table public.calendar_sync enable row level security;
revoke all on public.calendar_connections, public.calendar_sync from public, anon, authenticated;
grant all on public.calendar_connections, public.calendar_sync to service_role;

commit;

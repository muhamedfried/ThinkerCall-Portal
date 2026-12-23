begin;

alter table public.leads alter column timezone drop default;
alter table public.leads alter column timezone drop not null;
update public.leads set timezone = null
where timezone = 'CST' and created_at < timestamptz '2026-12-23 02:21:00+00';

commit;

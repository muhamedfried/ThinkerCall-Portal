-- Checks the access rules in your Supabase project, using made-up people. Everything it adds is undone at the end.
-- Run it in the SQL Editor after schema.sql. It ends with "All checks passed", or stops at the rule that failed.
begin;

create temp table t (who text primary key, id uuid default gen_random_uuid()) on commit drop;
insert into t (who) values ('admin'), ('client'), ('rival'), ('rep'), ('other_rep'), ('stranger'), ('fired');
grant select on t to authenticated, anon;
insert into auth.users (id, email) select id, who || '@check.invalid' from t;

create function pg_temp.act_as(name text) returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from t where who = name), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.ok(what text, passed boolean) returns void language plpgsql as $$
begin if passed is not true then raise exception 'CHECK FAILED: %', what; end if; end $$;
-- Runs a command as the current person. True when the database refused it or it changed nothing.
create function pg_temp.blocked(command text) returns boolean language plpgsql as $$
declare n bigint;
begin
  execute command; get diagnostics n = row_count; return n = 0;
exception when insufficient_privilege or check_violation then return true;
end $$;

do $$
declare lone bigint; rival_co bigint; lead uuid; own uuid; n int; col text;
begin
  insert into public.profiles (id, role, name, email) select id, 'admin', 'A', 'admin@check.invalid' from t where who = 'admin';
  perform pg_temp.act_as('admin');
  lone := public.add_client((select id from t where who = 'client'), 'Check Roofing', 'C', 'client@check.invalid');
  rival_co := public.add_client((select id from t where who = 'rival'), 'Rival Roofing', 'R', 'rival@check.invalid');
  insert into public.profiles (id, role, name, email, client_id, active)
    select id, 'rep', who, who || '@check.invalid', lone, who <> 'fired' from t where who in ('rep', 'other_rep', 'fired');

  -- A rep submits a lead. Nobody but that rep and the admin can see it.
  perform pg_temp.act_as('rep');
  lead := public.add_lead('Sarah', 'Whitaker', '(972) 555-0148', '', '1422 Maple Ridge Drive', 'Plano', 'TX', '75074', '2030-01-08 10:30', 'Dog', 'EST');
  perform pg_temp.ok('a rep sees their own lead', (select count(*) = 1 from public.rep_leads()));
  perform pg_temp.ok('a rep cannot read lead tables', (select count(*) = 0 from public.leads) and (select count(*) = 0 from public.lead_details));
  perform pg_temp.ok('the selected timezone is exposed to the rep', (select timezone = 'EST' from public.rep_leads() where id = lead));
  perform pg_temp.ok('a rep can edit their own lead within ten minutes',
    public.edit_rep_lead(lead, 'Sarah', 'Whitaker', '(972) 555-0148', '', '1422 Maple Ridge Drive', 'Plano', 'TX', '75074', '2030-01-08 10:45', 'Dog', 'PST'));
  perform pg_temp.ok('rep edits update the appointment timezone', (select timezone = 'PST' from public.rep_leads() where id = lead));
  perform pg_temp.act_as('other_rep');
  perform pg_temp.ok('another rep sees nothing', (select count(*) = 0 from public.rep_leads()));
  perform pg_temp.ok('another rep cannot edit this lead',
    not public.edit_rep_lead(lead, 'Sarah', 'Whitaker', '(972) 555-0148', '', '1422 Maple Ridge Drive', 'Plano', 'TX', '75074', '2030-01-08 10:45', 'Dog', 'MST'));
  perform pg_temp.act_as('admin');
  update public.leads set created_at = now() - interval '11 minutes' where id = lead;
  perform pg_temp.act_as('rep');
  perform pg_temp.ok('a rep cannot edit after ten minutes',
    not public.edit_rep_lead(lead, 'Sarah', 'Whitaker', '(972) 555-0148', '', '1422 Maple Ridge Drive', 'Plano', 'TX', '75074', '2030-01-08 10:45', 'Dog', 'CST'));
  perform pg_temp.act_as('admin');
  update public.leads set created_at = now() where id = lead;
  perform pg_temp.act_as('client');
  perform pg_temp.ok('a client cannot see an unsent lead', (select count(*) = 0 from public.leads));

  -- The admin cannot send it without a bleeped recording that they listened to.
  perform pg_temp.act_as('admin');
  perform pg_temp.ok('no recording, no sending', not public.send_lead(lead, 15000, 'x'));
  perform pg_temp.ok('no way around that', pg_temp.blocked(format('update public.leads set published_at = now() where id = %L', lead)));
  insert into public.lead_recordings (lead_id, original_path, words) values (lead, 'secret-original', '[{"t":"Whitaker"}]');
  update public.leads set audio_status = 'review', censored_path = 'v2' where id = lead;
  perform pg_temp.ok('an older version cannot be sent', not public.send_lead(lead, 15000, 'v1'));
  perform pg_temp.act_as('rep');
  perform pg_temp.ok('a rep cannot edit after recording review starts',
    not public.edit_rep_lead(lead, 'Sarah', 'Whitaker', '(972) 555-0148', '', '1422 Maple Ridge Drive', 'Plano', 'TX', '75074', '2030-01-08 10:45', 'Dog', 'MST'));
  perform pg_temp.act_as('admin');
  perform pg_temp.ok('the admin sends it', public.send_lead(lead, 15000, 'v2'));
  perform pg_temp.act_as('rep');
  perform pg_temp.ok('a rep cannot edit a published lead',
    not public.edit_rep_lead(lead, 'Sarah', 'Whitaker', '(972) 555-0148', '', '1422 Maple Ridge Drive', 'Plano', 'TX', '75074', '2030-01-08 10:45', 'Dog', 'CST'));

  -- LOCKED: the client sees the lead and none of the private details.
  perform pg_temp.act_as('client');
  perform pg_temp.ok('a client sees the sent lead', (select count(*) = 1 from public.leads));
  perform pg_temp.ok('private details are hidden before payment', (select count(*) = 0 from public.lead_details));
  perform pg_temp.ok('the uncut recording is hidden before payment', (select count(*) = 0 from public.lead_recordings));
  perform pg_temp.ok('nothing private is in what they do see', (select l::text !~* 'whitaker|maple|0148|75074|dog|secret' from public.leads l));
  perform pg_temp.ok('history, emails and other people are hidden', (select count(*) = 0 from public.events) and (select count(*) = 0 from public.emails)
    and (select count(*) = 1 from public.profiles) and (select count(*) = 1 from public.clients));
  perform pg_temp.ok('recordings cannot be listed', (select count(*) = 0 from storage.objects where bucket_id = 'recordings'));

  -- and cannot unlock it themselves.
  perform pg_temp.ok('a client cannot mark it paid', pg_temp.blocked(format('update public.leads set unlocked_at = now() where id = %L', lead)));
  perform pg_temp.ok('a client cannot call unlock_lead', pg_temp.blocked(format('select public.unlock_lead(%L)', lead)));
  perform pg_temp.ok('a client cannot change the price', pg_temp.blocked(format('update public.leads set price_cents = 1 where id = %L', lead)));
  perform pg_temp.ok('a client cannot become the admin', pg_temp.blocked('update public.profiles set role = ''admin'''));
  perform pg_temp.ok('a client cannot switch company', pg_temp.blocked(format('update public.profiles set client_id = %s', rival_co)));
  perform pg_temp.ok('a client cannot move a locked lead', pg_temp.blocked(format('select public.set_stage(%L, ''closed'', ''Closed'')', lead)));
  perform pg_temp.ok('a client cannot edit it', pg_temp.blocked(format('select public.edit_lead(%L,''a'',''b'',''c'','''',''d'',''e'',''f'',''g'',now()::timestamp,'''',''CST'')', lead)));
  perform pg_temp.ok('a client cannot edit a rep lead', pg_temp.blocked(format('select public.edit_rep_lead(%L,''a'',''b'',''c'','''',''d'',''e'',''f'',''g'',now()::timestamp,'''',''CST'')', lead)));
  perform pg_temp.ok('password links are out of reach', pg_temp.blocked('delete from public.password_links'));
  perform pg_temp.ok('asking to unlock works once', public.request_unlock(lead) and not public.request_unlock(lead));
  perform pg_temp.ok('asking does not unlock', (select count(*) = 0 from public.lead_details));

  -- Other people see nothing.
  perform pg_temp.act_as('rival');
  perform pg_temp.ok('another client sees nothing', (select count(*) = 0 from public.leads) and (select count(*) = 0 from public.lead_details));
  perform pg_temp.ok('another client cannot ask to unlock it', not public.request_unlock(lead));
  perform pg_temp.act_as('stranger');
  perform pg_temp.ok('a login without a profile sees nothing', (select count(*) = 0 from public.leads) and (select count(*) = 0 from public.clients));
  perform pg_temp.ok('and cannot make itself one', pg_temp.blocked('insert into public.profiles (id, role, name, email) values (auth.uid(), ''admin'', ''x'', ''x'')'));
  perform pg_temp.act_as('fired');
  perform pg_temp.ok('a login that was turned off can do nothing', pg_temp.blocked('select public.add_lead(''a'',''b'',''c'','''',''d'',''e'',''f'',''g'',now()::timestamp,'''',''CST'')'));
  perform set_config('role', 'anon', true);
  foreach col in array array['clients', 'profiles', 'leads', 'lead_details', 'lead_recordings', 'events', 'emails', 'settings', 'password_links', 'calendar_connections', 'calendar_sync'] loop
    perform pg_temp.ok('visitors cannot read ' || col, pg_temp.blocked(format('select * from public.%I', col)) and not has_table_privilege('anon', 'public.' || col, 'select'));
  end loop;
  perform pg_temp.ok('visitors cannot unlock', pg_temp.blocked(format('select public.unlock_lead(%L)', lead)));

  -- PAID: everything opens for this client only.
  perform pg_temp.act_as('admin');
  perform pg_temp.ok('the admin marks it paid', public.unlock_lead(lead));
  perform pg_temp.act_as('client');
  perform pg_temp.ok('details open after payment', (select last_name = 'Whitaker' from public.lead_details));
  perform pg_temp.ok('the uncut recording opens', (select original_path = 'secret-original' from public.lead_recordings));
  perform pg_temp.ok('the client runs the job', public.set_stage(lead, 'closed', 'Closed'));
  perform public.save_job(lead, null, '2030-02-01', 1450000, 'Bring ladder');
  own := public.add_lead('Nora', 'Own', '1', '', 'A', 'B', 'TX', '1', '2030-01-09 10:00', '', 'CST');
  perform pg_temp.ok('their own lead is open', (select count(*) = 2 from public.lead_details));
  perform pg_temp.act_as('rival');
  perform pg_temp.ok('another client still sees nothing', (select count(*) = 0 from public.lead_details));
  perform pg_temp.act_as('admin');
  perform public.lock_lead(lead);
  perform pg_temp.act_as('client');
  perform pg_temp.ok('locking again hides it', (select count(*) = 1 from public.lead_details));

  perform set_config('role', 'none', true);
  select count(*) into n from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  perform pg_temp.ok('every table is protected', n = 0);
end $$;

rollback;
select 'All checks passed' as result;

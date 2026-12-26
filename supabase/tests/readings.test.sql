-- Readings (docs/DECISIONS.md, "Readings: dates and rereads").
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

create or replace function test.code_of(sql text) returns text language plpgsql as $$
begin
  execute sql;
  return null;
exception when others then
  return sqlstate;
end $$;
grant execute on all functions in schema test to authenticated, anon;

select test.logout();
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000bb001'), ('00000000-0000-0000-0000-0000000bb002');
insert into public.profiles (id, username) values
  ('00000000-0000-0000-0000-0000000bb001', 'readings_rae'), ('00000000-0000-0000-0000-0000000bb002', 'readings_rob');
insert into public.stories (id, kind, title, author_name, language, published_sections, total_sections, status, source) values
  ('bb500000-0000-0000-0000-000000000001', 'book', 'An Invented Book Read Now', 'Someone', 'en', 10, 10, 'completed', 'manual'),
  ('bb500000-0000-0000-0000-000000000002', 'book', 'An Invented Book Read Long Ago', 'Someone', 'en', 10, 10, 'completed', 'manual');

select test.login('00000000-0000-0000-0000-0000000bb001');
insert into public.library_entries (story_id, status) values ('bb500000-0000-0000-0000-000000000001', 'currently_reading');
select test.ok((select count(*) = 0 from public.readings), 'reading is not a reading yet');
update public.library_entries set status = 'finished' where story_id = 'bb500000-0000-0000-0000-000000000001';
select test.ok((select finished_on = current_date and started_on = current_date from public.readings),
  'finishing records a reading, dated today');
update public.library_entries set is_favourite = true where story_id = 'bb500000-0000-0000-0000-000000000001';
select test.ok((select count(*) = 1 from public.readings), 'other changes to a finished entry record nothing');

insert into public.library_entries (story_id, status) values ('bb500000-0000-0000-0000-000000000002', 'finished');
select test.ok((select finished_on is null and started_on is null from public.readings where story_id = 'bb500000-0000-0000-0000-000000000002'),
  'added as Finished: when is unknown');
update public.readings set finished_on = '2019-05-04', started_on = '2019-04-20' where story_id = 'bb500000-0000-0000-0000-000000000002';
select test.ok(test.code_of($$update public.readings set started_on = '2019-06-01' where story_id = 'bb500000-0000-0000-0000-000000000002'$$) = '23514',
  'a reading cannot start after it ends');
select test.ok(test.code_of($$update public.readings set story_id = 'bb500000-0000-0000-0000-000000000001'$$) = '42501',
  'only the dates can change');

-- A reread: back to Reading, then Finished again.
update public.library_entries set status = 'currently_reading' where story_id = 'bb500000-0000-0000-0000-000000000001';
update public.library_entries set status = 'finished' where story_id = 'bb500000-0000-0000-0000-000000000001';
select test.ok((select count(*) = 2 and count(started_on) = 1 from public.readings where story_id = 'bb500000-0000-0000-0000-000000000001'),
  'finishing again counts again; the first start date is not the reread''s');
insert into public.readings (story_id, finished_on) values ('bb500000-0000-0000-0000-000000000002', '2023-01-02');
select test.ok((select count(*) = 4 from public.readings), 'a reread can be added by hand');
select test.ok(test.code_of($$insert into public.readings (story_id) values ('00000000-0000-0000-0000-00000000dead')$$) = '23503',
  'only for a story in your library');

select test.login('00000000-0000-0000-0000-0000000bb002');
select test.ok((select count(*) = 0 from public.readings), 'nobody else sees them');
select test.ok(test.code_of($$insert into public.readings (user_id, story_id) values ('00000000-0000-0000-0000-0000000bb001', 'bb500000-0000-0000-0000-000000000001')$$) = '42501',
  'nor writes them');

select test.login('00000000-0000-0000-0000-0000000bb001');
delete from public.library_entries where story_id = 'bb500000-0000-0000-0000-000000000001';
select test.ok((select count(*) = 2 from public.readings), 'removing a story from the library removes its readings');
select test.logout();

\o
\echo 'READINGS RULES PASSED'

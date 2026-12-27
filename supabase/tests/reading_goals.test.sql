-- Reading goals (docs/DECISIONS.md, "Reading goals").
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
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000be001'), ('00000000-0000-0000-0000-0000000be002');
insert into public.profiles (id, username) values
  ('00000000-0000-0000-0000-0000000be001', 'goal_gia'), ('00000000-0000-0000-0000-0000000be002', 'goal_gus');

select test.login('00000000-0000-0000-0000-0000000be001');
insert into public.reading_goals (year, books) values (2027, 24);
select test.ok((select books = 24 and fics is null from public.reading_goals), 'a goal for books only');
insert into public.reading_goals (year, books, fics) values (2027, 30, 50)
  on conflict (user_id, year) do update set books = excluded.books, fics = excluded.fics;
select test.ok((select books = 30 and fics = 50 from public.reading_goals), 'changed');
select test.ok(test.code_of($$insert into public.reading_goals (year, books) values (2028, 0)$$) = '23514', 'at least one');

select test.login('00000000-0000-0000-0000-0000000be002');
select test.ok((select count(*) = 0 from public.reading_goals), 'nobody else sees them');
select test.ok(test.code_of($$insert into public.reading_goals (user_id, year, books) values ('00000000-0000-0000-0000-0000000be001', 2029, 5)$$) = '42501',
  'nor sets them');
select test.logout();

\o
\echo 'READING GOALS RULES PASSED'

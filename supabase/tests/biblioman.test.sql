-- Biblioman (docs/DECISIONS.md, "Biblioman"): the shared request budget, the cache, and editions.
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
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000bc001');
insert into public.profiles (id, username) values ('00000000-0000-0000-0000-0000000bc001', 'biblioman_bea');

-- A reader adds a Biblioman edition; it must be Bulgarian, with a Biblioman id.
select test.login('00000000-0000-0000-0000-0000000bc001');
insert into public.stories (kind, title, author_name, language, status, source, source_id)
values ('book', 'Измислена книга', 'Някой', 'bg', 'completed', 'biblioman', '24660#bg');
select test.ok(test.code_of($$insert into public.stories (kind, title, author_name, language, status, source, source_id)
  values ('book', 'Invented', 'Someone', 'en', 'completed', 'biblioman', '24661#en')$$) = '23514', 'a Biblioman edition is Bulgarian');
select test.ok(test.code_of($$insert into public.stories (kind, title, author_name, language, status, source, source_id)
  values ('book', 'Измислена', 'Някой', 'bg', 'completed', 'biblioman', 'abc#bg')$$) = '23514', 'with a Biblioman id');

-- Readers never touch the budget or the cache: only the function (service role) does.
select test.ok(test.code_of($$select public.biblioman_take_slot()$$) = '42501', 'a reader cannot take a request slot');
select test.ok(test.code_of($$select * from public.biblioman_cache$$) = '42501', 'nor read the cache');
select test.logout();

grant usage on schema public, test to service_role;
set role service_role;
select test.ok(public.biblioman_take_slot() and public.biblioman_take_slot() and public.biblioman_take_slot(),
  'three requests in 10 seconds');
select test.ok(not public.biblioman_take_slot(), 'not a fourth');
insert into public.biblioman_cache (query, books) values ('измислена', '[]');
select test.ok((select count(*) = 1 from public.biblioman_cache), 'the function keeps answers');
reset role;
update public.biblioman_calls set at = now() - interval '11 seconds';
set role service_role;
select test.ok(public.biblioman_take_slot(), 'ten seconds later, again');
reset role;
revoke usage on schema public, test from service_role;

\o
\echo 'BIBLIOMAN RULES PASSED'

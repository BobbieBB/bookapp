-- Daily budget for reading cover photos (docs/DECISIONS.md, "Book from a cover photo").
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
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000c0e01'), ('00000000-0000-0000-0000-0000000c0e02');
insert into public.profiles (id, username) values
  ('00000000-0000-0000-0000-0000000c0e01', 'cover_reader_a'), ('00000000-0000-0000-0000-0000000c0e02', 'cover_reader_b');
select test.ok((select count(*) = 20 from generate_series(1, 20) where public.cover_read_take('00000000-0000-0000-0000-0000000c0e01') = 'ok'), '20 reads a day');
select test.ok(public.cover_read_take('00000000-0000-0000-0000-0000000c0e01') = 'reader_limit', 'then no more');
select test.ok(public.cover_read_take('00000000-0000-0000-0000-0000000c0e02') = 'ok', 'others still can');
insert into public.cover_reads (user_id, at) select '00000000-0000-0000-0000-0000000c0e02', now() - interval '3 days' from generate_series(1, 5);
select public.cover_read_take('00000000-0000-0000-0000-0000000c0e02');
select test.ok((select count(*) = 0 from public.cover_reads where at < now() - interval '2 days'), 'old rows cleared');
delete from public.cover_reads where user_id = '00000000-0000-0000-0000-0000000c0e01';
insert into public.cover_reads (user_id) select '00000000-0000-0000-0000-0000000c0e02'
  from generate_series(1, 300 - (select count(*) from public.cover_reads where at > now() - interval '1 day'));
select test.ok(public.cover_read_take('00000000-0000-0000-0000-0000000c0e01') = 'app_limit', '300 a day for everyone');
select test.login('00000000-0000-0000-0000-0000000c0e01');
select test.ok(test.code_of($$select public.cover_read_take('00000000-0000-0000-0000-0000000c0e01')$$) = '42501', 'readers can''t take reads themselves');
select test.ok(test.code_of($$select * from public.cover_reads$$) = '42501', 'nor read the table');
select test.logout();
\o
\echo 'COVER READS RULES PASSED'

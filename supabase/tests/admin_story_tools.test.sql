-- Moderator tools for a story (docs/DECISIONS.md, "Moderator: hide or delete a book").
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
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000bd001'), ('00000000-0000-0000-0000-0000000bd002');
insert into public.profiles (id, username) values
  ('00000000-0000-0000-0000-0000000bd001', 'mod_mara'), ('00000000-0000-0000-0000-0000000bd002', 'reader_rio');
update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-0000000bd001';
insert into public.stories (id, kind, title, author_name, language, published_sections, total_sections, status, source, created_by) values
  ('bd500000-0000-0000-0000-000000000001', 'book', 'An Invented Duplicate', 'Someone', 'en', 10, 10, 'completed', 'manual', '00000000-0000-0000-0000-0000000bd001'),
  ('bd500000-0000-0000-0000-000000000002', 'book', 'An Invented Book Others Read', 'Someone', 'en', 10, 10, 'completed', 'manual', '00000000-0000-0000-0000-0000000bd001');
insert into public.library_entries (user_id, story_id, status) values
  ('00000000-0000-0000-0000-0000000bd001', 'bd500000-0000-0000-0000-000000000001', 'currently_reading'),
  ('00000000-0000-0000-0000-0000000bd002', 'bd500000-0000-0000-0000-000000000002', 'currently_reading');

select test.login('00000000-0000-0000-0000-0000000bd002');
select test.ok(test.code_of($$select * from public.admin_story_facts('bd500000-0000-0000-0000-000000000001')$$) = '42501', 'readers get no facts');
select test.ok(test.code_of($$select public.admin_delete_story('bd500000-0000-0000-0000-000000000001')$$) = '42501', 'nor delete');

select test.login('00000000-0000-0000-0000-0000000bd001');
select test.ok((select added_by = 'mod_mara' and added_by_me and readers = 1 and other_readers = 0 and can_delete
  from public.admin_story_facts('bd500000-0000-0000-0000-000000000001')), 'who added it, and that only I read it');
select test.ok((select other_readers = 1 and not can_delete from public.admin_story_facts('bd500000-0000-0000-0000-000000000002')),
  'another reader has it');
select test.ok(test.code_of($$select public.admin_delete_story('bd500000-0000-0000-0000-000000000002')$$) = 'P0001',
  'a story others read is not deleted');
select public.admin_delete_story('bd500000-0000-0000-0000-000000000001');
select test.ok((select count(*) = 0 from public.stories where id = 'bd500000-0000-0000-0000-000000000001'), 'a duplicate only I read is deleted');
update public.stories set is_hidden = true where id = 'bd500000-0000-0000-0000-000000000002';
select test.ok((select is_hidden from public.stories where id = 'bd500000-0000-0000-0000-000000000002'), 'the other one can be hidden');
select test.logout();

\o
\echo 'ADMIN STORY TOOLS RULES PASSED'

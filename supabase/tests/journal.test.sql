-- The reading journal (docs/DECISIONS.md, "Reading journal").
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
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000ba001'), ('00000000-0000-0000-0000-0000000ba002');
insert into public.profiles (id, username) values
  ('00000000-0000-0000-0000-0000000ba001', 'journal_june'), ('00000000-0000-0000-0000-0000000ba002', 'journal_jack');
update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-0000000ba002';
insert into public.stories (id, kind, title, author_name, language, published_sections, total_sections, status, source) values
  ('ba500000-0000-0000-0000-000000000001', 'book', 'A Made-Up Journal Book', 'Someone', 'en', 10, 10, 'completed', 'manual'),
  ('ba500000-0000-0000-0000-000000000002', 'book', 'A Book Not In The Library', 'Someone', 'en', 10, 10, 'completed', 'manual');
insert into public.library_entries (user_id, story_id, status) values
  ('00000000-0000-0000-0000-0000000ba001', 'ba500000-0000-0000-0000-000000000001', 'currently_reading');

select test.login('00000000-0000-0000-0000-0000000ba001');
insert into public.journal_entries (story_id, section, kind, body, page)
values ('ba500000-0000-0000-0000-000000000001', 3, 'quote', 'A made-up line worth keeping.', 'p. 42'),
       ('ba500000-0000-0000-0000-000000000001', null, 'note', 'My thoughts on the whole book.', null);
select test.ok((select count(*) = 2 from public.journal_entries), 'a reader keeps notes and quotes');
select test.ok(test.code_of($$insert into public.journal_entries (story_id, kind, body) values ('ba500000-0000-0000-0000-000000000002', 'note', 'x')$$) = '42501',
  'only for a story in their library');
select test.ok(test.code_of($$insert into public.journal_entries (story_id, kind, body) values ('ba500000-0000-0000-0000-000000000001', 'note', '   ')$$) = '23514',
  'never empty');
update public.journal_entries set body = 'Changed.', user_id = '00000000-0000-0000-0000-0000000ba002' where kind = 'note';
select test.ok((select user_id = '00000000-0000-0000-0000-0000000ba001' from public.journal_entries where body = 'Changed.'),
  'an edit keeps its author');

select test.login('00000000-0000-0000-0000-0000000ba002');
select test.ok((select count(*) = 0 from public.journal_entries), 'nobody else reads them, admins included');
delete from public.journal_entries;
select test.logout();
select test.ok((select count(*) = 2 from public.journal_entries), 'nor deletes them');

\o
\echo 'JOURNAL RULES PASSED'

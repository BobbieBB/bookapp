-- Parts and acts (20261115000400_section_labels.sql; docs/DECISIONS.md, PO testing round, E): only a
-- word for a book's sections; fics and books split by pages keep "chapter". Runs after spoiler_rules.test.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

select test.logout();
insert into public.stories (id, kind, title, author_name, language, has_chapters, total_sections, status, source, section_label)
  values ('5e500000-0000-0000-0000-000000000001', 'book', 'A play', 'x', 'en', true, 4, 'completed', 'manual', 'act');
select test.ok((select section_label = 'act' from public.stories where id = '5e500000-0000-0000-0000-000000000001'), 'a book can be in acts');
insert into public.stories (id, kind, title, author_name, language, has_chapters, total_sections, status, source)
  values ('5e500000-0000-0000-0000-000000000002', 'book', 'A novel', 'x', 'en', true, 10, 'completed', 'manual');
select test.ok((select section_label = 'chapter' from public.stories where id = '5e500000-0000-0000-0000-000000000002'), 'chapters by default');
select test.ok(test.error_of($$insert into public.stories (kind, title, author_name, language, has_chapters, total_sections, status, source, section_label)
  values ('book', 'Odd', 'x', 'en', true, 3, 'completed', 'manual', 'scene')$$) is not null, 'only chapter, part or act');
select test.ok(test.error_of($$insert into public.stories (kind, title, author_name, fandoms, has_chapters, published_sections, total_sections, status, source, source_url, section_label)
  values ('fanfic', 'Fic', 'x', '{F}', true, 3, 3, 'completed', 'ao3', 'https://archiveofourown.org/works/5550001', 'act')$$) is not null, 'fics are in chapters');
select test.ok(test.error_of($$insert into public.stories (kind, title, author_name, language, has_chapters, page_count, status, source, section_label)
  values ('book', 'Paged', 'x', 'en', false, 200, 'completed', 'manual', 'part')$$) is not null, 'a book split by pages keeps the default');

-- A book added without its count, whose contents list parts (20261227010000_book_parts_count.sql).
insert into auth.users (id) values ('5e500000-0000-0000-0000-0000000000c1');
insert into public.profiles (id, username) values ('5e500000-0000-0000-0000-0000000000c1', 'partsreader');
insert into public.stories (id, kind, title, author_name, language, has_chapters, total_sections, status, source) values
  ('5e500000-0000-0000-0000-000000000011', 'book', 'In parts', 'x', 'bg', true, null, 'completed', 'manual'),
  ('5e500000-0000-0000-0000-000000000012', 'book', 'In chapters', 'x', 'bg', true, null, 'completed', 'manual');
insert into public.library_entries (story_id, user_id, status) values
  ('5e500000-0000-0000-0000-000000000011', '5e500000-0000-0000-0000-0000000000c1', 'want_to_read'),
  ('5e500000-0000-0000-0000-000000000012', '5e500000-0000-0000-0000-0000000000c1', 'want_to_read');
select test.login('5e500000-0000-0000-0000-0000000000c1');
select test.ok(test.error_of($$select public.set_book_chapter_count('5e500000-0000-0000-0000-000000000011', 5, 'scene')$$) like 'sections must be%',
  'only chapter, part or act on a book''s page too');
select test.ok(test.error_of($$select public.set_book_chapter_count('5e500000-0000-0000-0000-000000000011', 5, null)$$) like 'sections must be%',
  'and not nothing');
select test.ok(test.error_of($$select public.set_book_chapter_count(p_story => '5e500000-0000-0000-0000-000000000011', p_count => 5, p_label => 'part')$$) is null,
  'a reader sets 5 parts');
select test.ok((select total_sections = 5 and section_label = 'part' from public.stories where id = '5e500000-0000-0000-0000-000000000011'), 'saved as parts');
-- Apps from before it send no word.
select test.ok(test.error_of($$select public.set_book_chapter_count(p_story => '5e500000-0000-0000-0000-000000000012', p_count => 12)$$) is null,
  'without a word it still works');
select test.ok((select total_sections = 12 and section_label = 'chapter' from public.stories where id = '5e500000-0000-0000-0000-000000000012'), 'and means chapters');
select test.logout();
select test.ok(not has_function_privilege('anon', 'public.set_book_chapter_count(uuid, int, text)', 'execute'), 'signed-in readers only');

\o
\echo 'SECTION LABEL RULES PASSED'

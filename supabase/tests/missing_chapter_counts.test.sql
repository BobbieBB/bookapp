-- "I don't know how many chapters" (20261228010000_missing_chapter_counts.sql): who can ask, what admins see, and how a
-- book leaves the list. Runs after spoiler_rules.test.sql (needs its test schema).
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

select test.logout();
insert into auth.users (id) values
  ('c0c00000-0000-0000-0000-0000000000a1'), ('c0c00000-0000-0000-0000-0000000000a2'), ('c0c00000-0000-0000-0000-0000000000a3');
insert into public.profiles (id, username, is_admin) values
  ('c0c00000-0000-0000-0000-0000000000a1', 'mc_asks', false), ('c0c00000-0000-0000-0000-0000000000a2', 'mc_done', false),
  ('c0c00000-0000-0000-0000-0000000000a3', 'mc_admin', true);
insert into public.stories (id, kind, title, author_name, language, has_chapters, total_sections, page_count, status, source, is_hidden) values
  ('c0c00000-0000-0000-0000-000000000001', 'book', 'Unknown Count', 'x', 'bg', true, null, null, 'completed', 'manual', false),
  ('c0c00000-0000-0000-0000-000000000002', 'book', 'Known Count', 'x', 'bg', true, 9, null, 'completed', 'manual', false),
  ('c0c00000-0000-0000-0000-000000000003', 'book', 'By Pages', 'x', 'bg', false, null, 200, 'completed', 'manual', false),
  ('c0c00000-0000-0000-0000-000000000004', 'book', 'Not Mine', 'x', 'bg', true, null, null, 'completed', 'manual', false),
  ('c0c00000-0000-0000-0000-000000000005', 'book', 'Asked Once', 'x', 'bg', true, null, null, 'completed', 'manual', false);
insert into public.library_entries (story_id, user_id, status)
  select ('c0c00000-0000-0000-0000-00000000000' || n)::uuid, 'c0c00000-0000-0000-0000-0000000000a1', 'currently_reading' from unnest(array[1, 2, 3, 5]) n;
insert into public.library_entries (story_id, user_id, status) values
  ('c0c00000-0000-0000-0000-000000000001', 'c0c00000-0000-0000-0000-0000000000a2', 'finished');

select test.login('c0c00000-0000-0000-0000-0000000000a1');
insert into public.missing_chapter_counts (story_id) values ('c0c00000-0000-0000-0000-000000000005');
insert into public.missing_chapter_counts (story_id) values ('c0c00000-0000-0000-0000-000000000001');
insert into public.missing_chapter_counts (story_id) values ('c0c00000-0000-0000-0000-000000000001') on conflict do nothing;
select test.ok((select count(*) from public.missing_chapter_counts) = 2, 'a reader asks about a book, once');
select test.ok(test.error_of($$insert into public.missing_chapter_counts (story_id) values ('c0c00000-0000-0000-0000-000000000002')$$) like '%row-level security%', 'not about a book that has its count');
select test.ok(test.error_of($$insert into public.missing_chapter_counts (story_id) values ('c0c00000-0000-0000-0000-000000000003')$$) like '%row-level security%', 'nor one split by pages');
select test.ok(test.error_of($$insert into public.missing_chapter_counts (story_id) values ('c0c00000-0000-0000-0000-000000000004')$$) like '%row-level security%', 'nor one not in their library');
select test.ok(test.error_of($$insert into public.missing_chapter_counts (story_id, requester_id) values ('c0c00000-0000-0000-0000-000000000001', 'c0c00000-0000-0000-0000-0000000000a2')$$) like '%row-level security%', 'nor for someone else');
select test.ok(test.error_of($$delete from public.missing_chapter_counts$$) like '%permission denied%', 'and it stays');
select test.ok(test.error_of($$select * from public.books_missing_count()$$) = 'admins only', 'only admins see the list');

select test.login('c0c00000-0000-0000-0000-0000000000a2');
select test.ok((select count(*) from public.missing_chapter_counts) = 0, 'nobody sees that another reader asked');
insert into public.missing_chapter_counts (story_id) values ('c0c00000-0000-0000-0000-000000000001');

select test.login('c0c00000-0000-0000-0000-0000000000a3');
select test.ok((select array_agg(title || ' ' || waiting) from public.books_missing_count() where story_id::text like 'c0c0%') = array['Unknown Count 2', 'Asked Once 1'],
  'admins see each book once, the most waited for first');
select test.ok(test.error_of($$select public.set_book_chapter_count('c0c00000-0000-0000-0000-000000000001', 12, 'part')$$) is null,
  'an admin fills in the count of a book not in their library');
select test.ok((select array_agg(title) from public.books_missing_count() where story_id::text like 'c0c0%') = array['Asked Once'], 'and it leaves the list');
select test.ok(test.error_of($$select public.set_book_chapter_count('c0c00000-0000-0000-0000-000000000001', 13)$$) like 'cannot set%', 'a count that is set stays set');
select test.logout();
select test.ok((select total_sections = 12 and section_label = 'part' from public.stories where id = 'c0c00000-0000-0000-0000-000000000001'), 'saved, in parts');
select test.ok((select array_agg(progress_section order by user_id) from public.library_entries where story_id = 'c0c00000-0000-0000-0000-000000000001') = array[0, 12],
  'who finished the book is at its end; who is reading it stays where they were');

-- A reader who does know closes it too; a hidden book isn't listed.
select test.login('c0c00000-0000-0000-0000-0000000000a1');
select public.set_book_chapter_count('c0c00000-0000-0000-0000-000000000005', 7);
select test.logout();
update public.stories set total_sections = null, is_hidden = true where id = 'c0c00000-0000-0000-0000-000000000001';
select test.login('c0c00000-0000-0000-0000-0000000000a3');
select test.ok((select count(*) from public.books_missing_count() where story_id::text like 'c0c0%') = 0, 'set by a reader, or hidden: off the list');
select test.logout();

\o
\echo 'MISSING CHAPTER COUNTS PASSED'

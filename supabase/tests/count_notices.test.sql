-- Chapter-count notices (docs/DECISIONS.md, "Chapter-count notices").
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null
select test.logout();
insert into auth.users (id) values ('00000000-0000-0000-0000-00000c0cc001'), ('00000000-0000-0000-0000-00000c0cc002'), ('00000000-0000-0000-0000-00000c0cc003');
insert into public.profiles (id, username, is_admin) values
  ('00000000-0000-0000-0000-00000c0cc001', 'cn_admin', true),
  ('00000000-0000-0000-0000-00000c0cc002', 'cn_reader', false),
  ('00000000-0000-0000-0000-00000c0cc003', 'cn_other', false);
insert into public.stories (id, kind, title, author_name, language, has_chapters, status, source) values
  ('c0c00000-0000-0000-0000-0000000000c1', 'book', 'An Invented Uncounted Book', 'Someone', 'en', true, 'completed', 'manual');

select test.login('00000000-0000-0000-0000-00000c0cc002');
insert into public.library_entries (story_id, status) values ('c0c00000-0000-0000-0000-0000000000c1', 'currently_reading');
insert into public.missing_chapter_counts (story_id) values ('c0c00000-0000-0000-0000-0000000000c1');
select test.ok((select count(*) = 0 from public.my_notifications_v2() where type::text = 'count_missing'), 'readers aren''t told about missing counts');

select test.login('00000000-0000-0000-0000-00000c0cc003');
insert into public.library_entries (story_id, status) values ('c0c00000-0000-0000-0000-0000000000c1', 'currently_reading');
insert into public.missing_chapter_counts (story_id) values ('c0c00000-0000-0000-0000-0000000000c1');

select test.login('00000000-0000-0000-0000-00000c0cc001');
select test.ok((select count(*) = 1 from public.my_notifications_v2() where type::text = 'count_missing'), 'the admin is told once per book');
select public.set_book_chapter_count('c0c00000-0000-0000-0000-0000000000c1', 30);
select test.ok((select count(*) = 0 from public.my_notifications_v2() where type::text = 'count_missing'), 'and the notice goes once the count is in');
select test.ok((select count(*) = 0 from public.notifications where type::text = 'count_added' and user_id = auth.uid()), 'whoever set it isn''t told');

select test.login('00000000-0000-0000-0000-00000c0cc002');
select test.ok((select count(*) = 1 from public.my_notifications_v2() where type::text = 'count_added'
  and story_id = 'c0c00000-0000-0000-0000-0000000000c1'), 'the reader who asked is told');
select test.login('00000000-0000-0000-0000-00000c0cc003');
select test.ok((select count(*) = 1 from public.my_notifications_v2() where type::text = 'count_added'), 'and the other one too');
select test.logout();
\o
\echo 'COUNT NOTICES PASSED'

-- Other readers on a story's page (docs/DECISIONS.md, "Story page: other readers").
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

select test.logout();
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000b8001'), ('00000000-0000-0000-0000-0000000b8002'), ('00000000-0000-0000-0000-0000000b8003');
insert into public.profiles (id, username) values
  ('00000000-0000-0000-0000-0000000b8001', 'readers_rada'), ('00000000-0000-0000-0000-0000000b8002', 'readers_rumen'),
  ('00000000-0000-0000-0000-0000000b8003', 'readers_raya');
insert into public.stories (id, kind, title, author_name, language, published_sections, total_sections, status, source) values
  ('b8500000-0000-0000-0000-000000000001', 'book', 'A Shared Made-Up Book', 'Someone', 'en', 10, 10, 'completed', 'manual');
insert into public.library_entries (user_id, story_id, status) values
  ('00000000-0000-0000-0000-0000000b8001', 'b8500000-0000-0000-0000-000000000001', 'currently_reading'),
  ('00000000-0000-0000-0000-0000000b8002', 'b8500000-0000-0000-0000-000000000001', 'currently_reading'),
  ('00000000-0000-0000-0000-0000000b8003', 'b8500000-0000-0000-0000-000000000001', 'want_to_read');

select test.login('00000000-0000-0000-0000-0000000b8001');
select test.ok((select (reading, readers) = (1::bigint, 2::bigint) from public.story_readers('b8500000-0000-0000-0000-000000000001')),
  'counts the others, not me: one other reading now, two others in all');

select test.logout();
update public.stories set is_hidden = true where id = 'b8500000-0000-0000-0000-000000000001';
select test.login('00000000-0000-0000-0000-0000000b8001');
select test.ok((select (reading, readers) = (0::bigint, 0::bigint) from public.story_readers('b8500000-0000-0000-0000-000000000001')),
  'a hidden story gives nothing away');
select test.logout();

\o
\echo 'STORY READERS RULES PASSED'

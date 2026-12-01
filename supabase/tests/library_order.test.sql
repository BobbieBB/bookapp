-- Manual library order (docs/DECISIONS.md, "Library: manual order"). Runs after spoiler_rules.test.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

select test.logout();
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000b7001'), ('00000000-0000-0000-0000-0000000b7002');
insert into public.profiles (id, username) values
  ('00000000-0000-0000-0000-0000000b7001', 'order_olga'), ('00000000-0000-0000-0000-0000000b7002', 'order_otto');
insert into public.stories (id, kind, title, author_name, language, published_sections, total_sections, status, source) values
  ('b7500000-0000-0000-0000-000000000001', 'book', 'First made-up book', 'Someone', 'en', 10, 10, 'completed', 'manual'),
  ('b7500000-0000-0000-0000-000000000002', 'book', 'Second made-up book', 'Someone', 'en', 10, 10, 'completed', 'manual'),
  ('b7500000-0000-0000-0000-000000000003', 'book', 'Third made-up book', 'Someone', 'en', 10, 10, 'completed', 'manual');

select test.login('00000000-0000-0000-0000-0000000b7001');
insert into public.library_entries (user_id, story_id, status) values
  ('00000000-0000-0000-0000-0000000b7001', 'b7500000-0000-0000-0000-000000000001', 'want_to_read'),
  ('00000000-0000-0000-0000-0000000b7001', 'b7500000-0000-0000-0000-000000000002', 'want_to_read'),
  ('00000000-0000-0000-0000-0000000b7001', 'b7500000-0000-0000-0000-000000000003', 'want_to_read');
-- Setting updated_at by hand is overridden: the normaliser stamps now().
update public.library_entries set updated_at = '2026-01-01' where user_id = '00000000-0000-0000-0000-0000000b7001';
select test.ok((select bool_and(updated_at > '2026-06-01') from public.library_entries
  where user_id = '00000000-0000-0000-0000-0000000b7001'), 'an ordinary update still stamps updated_at');

-- Freeze a known time to compare against.
create temp table before_order as
  select story_id, updated_at from public.library_entries where user_id = '00000000-0000-0000-0000-0000000b7001';
select public.set_library_order(array['b7500000-0000-0000-0000-000000000003',
  'b7500000-0000-0000-0000-000000000001', 'b7500000-0000-0000-0000-000000000002']::uuid[]);
select test.ok((select array_agg(story_id order by position) from public.library_entries
  where user_id = '00000000-0000-0000-0000-0000000b7001')
  = array['b7500000-0000-0000-0000-000000000003', 'b7500000-0000-0000-0000-000000000001',
          'b7500000-0000-0000-0000-000000000002']::uuid[], 'the order is saved top to bottom');
select test.ok((select bool_and(le.updated_at = b.updated_at) from public.library_entries le
  join before_order b using (story_id) where le.user_id = '00000000-0000-0000-0000-0000000b7001'),
  'moving a book does not count as updating it');

update public.library_entries set status = 'currently_reading'
 where user_id = '00000000-0000-0000-0000-0000000b7001' and story_id = 'b7500000-0000-0000-0000-000000000001';
select test.ok((select le.updated_at > b.updated_at and le.position = 2 from public.library_entries le
  join before_order b using (story_id) where le.user_id = '00000000-0000-0000-0000-0000000b7001'
  and le.story_id = 'b7500000-0000-0000-0000-000000000001'), 'a real change still counts, and keeps the place');

-- Another reader cannot reorder someone else's library.
select test.login('00000000-0000-0000-0000-0000000b7002');
select public.set_library_order(array['b7500000-0000-0000-0000-000000000002']::uuid[]);
select test.logout();
select test.ok((select position = 3 from public.library_entries where user_id = '00000000-0000-0000-0000-0000000b7001'
  and story_id = 'b7500000-0000-0000-0000-000000000002'), 'another reader cannot change my order');

\o
\echo 'LIBRARY ORDER RULES PASSED'

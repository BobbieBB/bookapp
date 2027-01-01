-- Fics locked to logged-in AO3 users (20261231200200_locked_fics.sql): only readers who added one, and moderators, see it.
-- Runs after spoiler_rules.test.sql and fic_without_link.test.sql (needs test.code_of). Invented works only.
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

select test.logout();
insert into auth.users (id) select ('10c00000-0000-0000-0000-0000000000a' || n)::uuid from generate_series(1, 5) n;
insert into public.profiles (id, username, is_admin) values
  ('10c00000-0000-0000-0000-0000000000a1', 'lock_ana', false), ('10c00000-0000-0000-0000-0000000000a2', 'lock_boris', false),
  ('10c00000-0000-0000-0000-0000000000a3', 'lock_stranger', false), ('10c00000-0000-0000-0000-0000000000a4', 'lock_mod', true),
  ('10c00000-0000-0000-0000-0000000000a5', 'lock_leaver', false);

-- Ana adds a locked fic: locked from the first moment, with her mark; the insert can still return its row.
select test.login('10c00000-0000-0000-0000-0000000000a1');
with a as (
  insert into public.stories (id, kind, title, author_name, fandoms, ships, source, source_url, status, has_chapters, published_sections, total_sections, is_locked)
  values ('10c00000-0000-0000-0000-000000000001', 'fanfic', 'Lanterns Under Glass', 'velvet_invented', '{Lockbox Fandom}', '{Ada Lock/Bea Key}', 'ao3',
          'https://archiveofourown.org/works/88110001', 'completed', true, 3, 3, true) returning id)
select id from a;
select test.ok((select count(*) from public.fic_lock_marks where story_id = '10c00000-0000-0000-0000-000000000001') = 1, 'the creator''s mark is recorded with the fic');
insert into public.library_entries (story_id, status) values ('10c00000-0000-0000-0000-000000000001', 'finished');
select public.open_discussion('10c00000-0000-0000-0000-000000000001', 'chapter', 1);
select test.ok(test.code_of($$update public.stories set is_locked = false where id = '10c00000-0000-0000-0000-000000000001'$$) = '42501', 'nobody writes the lock directly');
select test.ok(test.code_of($$update public.stories set lock_override = false where id = '10c00000-0000-0000-0000-000000000001'$$) = '42501', 'nor the moderator''s decision');
select test.ok(test.code_of($$insert into public.stories (kind, title, author_name, source, source_url, status, has_chapters, published_sections, lock_override)
  values ('fanfic', 'Sneaky', 'x', 'ao3', 'https://archiveofourown.org/works/88110009', 'completed', true, 1, false)$$) = '42501', 'nor sends one with a new fic');
select test.ok(test.code_of($$insert into public.stories (kind, title, author_name, language, source, status, has_chapters, total_sections, is_locked)
  values ('book', 'Locked Book', 'x', 'en', 'manual', 'completed', true, 5, true)$$) = '23514', 'books don''t lock');
select test.ok(test.code_of($$insert into public.fic_lock_marks (story_id, user_id) values ('10c00000-0000-0000-0000-000000000001', auth.uid())$$) = '42501', 'marks are made through set_fic_lock');
select test.ok((select count(*) from public.search_stories('lanterns under')) = 1, 'her own search still finds it');

-- A stranger: not by id, title, search, Discover, counts or a library entry.
select test.login('10c00000-0000-0000-0000-0000000000a3');
select test.ok((select count(*) from public.stories where id = '10c00000-0000-0000-0000-000000000001' or title ilike 'lanterns under%') = 0, 'a stranger can''t read it');
select test.ok((select count(*) from public.search_stories('lanterns under')) + (select count(*) from public.search_stories('velvet_invented')) = 0, 'nor find it by title or author');
select test.ok((select count(*) from public.search_fandoms('lockbox')) = 0, 'nor by fandom');
select test.ok((select count(*) from public.search_ships('ada lock')) + (select count(*) from public.fics_with_ship('Ada Lock/Bea Key')) = 0, 'nor by ship');
select test.ok((select count(*) from public.lively_in_fandoms('{Lockbox Fandom}') where id = '10c00000-0000-0000-0000-000000000001') = 0, 'nor in Lively');
select test.ok((select readers from public.story_readers('10c00000-0000-0000-0000-000000000001')) = 0, 'no reader count');
select test.ok((select count(*) from public.story_rooms('10c00000-0000-0000-0000-000000000001')) = 0, 'no rooms');
select test.ok((select max(readers) from public.section_reader_counts('10c00000-0000-0000-0000-000000000001')) = 0, 'no counts by chapter');
select test.ok((select count(*) from public.fic_lock_marks) = 0, 'nor who marked it');
select test.ok(test.code_of($$insert into public.library_entries (story_id, status) values ('10c00000-0000-0000-0000-000000000001', 'want_to_read')$$) = '42501', 'its id is not enough to shelve it');
insert into public.stories (id, kind, title, author_name, language, source, status, has_chapters, total_sections)
  values ('10c00000-0000-0000-0000-000000000002', 'book', 'Plain Book', 'x', 'en', 'manual', 'completed', true, 4);
insert into public.library_entries (story_id, status) values ('10c00000-0000-0000-0000-000000000002', 'want_to_read');
select test.ok(test.code_of($$update public.library_entries set story_id = '10c00000-0000-0000-0000-000000000001' where story_id = '10c00000-0000-0000-0000-000000000002'$$) = '42501', 'nor to swap another entry for it');
select test.ok(test.code_of($$update public.library_entries set status = 'currently_reading' where story_id = '10c00000-0000-0000-0000-000000000002'$$) is null, 'other entries change as before');
select test.ok(test.code_of($$select public.set_fic_lock('10c00000-0000-0000-0000-000000000001', false)$$) = '42501', 'nor can they touch the lock');
select test.ok(test.code_of($$select public.admin_set_fic_lock('10c00000-0000-0000-0000-000000000001', false)$$) = '42501', 'nor decide like a moderator');
select test.ok(test.code_of($$select public.join_locked_fic('https://archiveofourown.org/works/88119999', 'want_to_read')$$) = 'P0002', 'a link nobody added joins nothing');

-- Boris has the link: he joins the same story and rooms.
select test.login('10c00000-0000-0000-0000-0000000000a2');
select test.ok((select id from public.join_locked_fic('https://archiveofourown.org/works/88110001', 'finished')) = '10c00000-0000-0000-0000-000000000001', 'its link joins the same story');
select test.ok((select title from public.stories where id = '10c00000-0000-0000-0000-000000000001') = 'Lanterns Under Glass', 'and opens it');
select test.ok((select readers from public.story_readers('10c00000-0000-0000-0000-000000000001')) = 1, 'he sees the other reader''s count');
select test.ok((select count(*) from public.story_rooms('10c00000-0000-0000-0000-000000000001') where unlocked) = 4, 'and the rooms he has reached');
select test.ok(public.set_fic_lock('10c00000-0000-0000-0000-000000000001', true), 'he marks it too');
select test.ok(public.set_fic_lock('10c00000-0000-0000-0000-000000000001', true), 'twice is once');

-- Each reader undoes only their own mark.
select test.login('10c00000-0000-0000-0000-0000000000a1');
select test.ok(public.set_fic_lock('10c00000-0000-0000-0000-000000000001', false), 'Ana takes hers back: still locked by Boris''s');
select test.login('10c00000-0000-0000-0000-0000000000a2');
select test.ok(not public.set_fic_lock('10c00000-0000-0000-0000-000000000001', false), 'the last mark gone: open');
select test.login('10c00000-0000-0000-0000-0000000000a3');
select test.ok((select count(*) from public.search_fandoms('lockbox')) = 1 and (select count(*) from public.stories where id = '10c00000-0000-0000-0000-000000000001') = 1, 'everyone finds it again');

-- A moderator overrules, both ways, and hands it back.
select test.login('10c00000-0000-0000-0000-0000000000a4');
select test.ok(public.admin_set_fic_lock('10c00000-0000-0000-0000-000000000001', true), 'a moderator locks it with no mark');
select test.ok((select count(*) from public.stories where id = '10c00000-0000-0000-0000-000000000001') = 1, 'and still sees it');
select test.ok(test.code_of($$update public.stories set is_locked = false where id = '10c00000-0000-0000-0000-000000000001'$$) = '42501', 'but not by a direct change');
select test.ok(not public.admin_set_fic_lock('10c00000-0000-0000-0000-000000000001', false), 'or keeps it open');
select test.login('10c00000-0000-0000-0000-0000000000a2');
select test.ok(not public.set_fic_lock('10c00000-0000-0000-0000-000000000001', true), '... whatever readers mark');
select test.login('10c00000-0000-0000-0000-0000000000a4');
select test.ok(public.admin_set_fic_lock('10c00000-0000-0000-0000-000000000001', null), 'back to the readers'' marks: Boris''s counts');

-- Leaving exposes nothing: not taking it off the shelf, not deleting the account.
select test.login('10c00000-0000-0000-0000-0000000000a2');
delete from public.library_entries where story_id = '10c00000-0000-0000-0000-000000000001';
select test.ok((select count(*) from public.stories where id = '10c00000-0000-0000-0000-000000000001') = 0, 'off his shelf, it is closed to him');
select test.login('10c00000-0000-0000-0000-0000000000a5');
insert into public.stories (id, kind, title, author_name, fandoms, source, source_url, status, has_chapters, published_sections, is_locked)
  values ('10c00000-0000-0000-0000-000000000003', 'fanfic', 'Left Behind Lanterns', 'velvet_invented', '{Lockbox Fandom}', 'ao3', 'https://archiveofourown.org/works/88110003', 'ongoing', true, 2, true);
insert into public.library_entries (story_id, status) values ('10c00000-0000-0000-0000-000000000003', 'currently_reading');
select public.delete_my_account(false);
select test.logout();
select test.ok((select is_locked from public.stories where id = '10c00000-0000-0000-0000-000000000001'), 'his mark stays');
select test.ok((select is_locked and created_by is null from public.stories where id = '10c00000-0000-0000-0000-000000000003'), 'an account deleted: still locked');
select public.refresh_fic_lock('10c00000-0000-0000-0000-000000000003');
select test.ok((select s.is_locked and m.user_id is null from public.stories s join public.fic_lock_marks m on m.story_id = s.id where s.id = '10c00000-0000-0000-0000-000000000003'), '... the mark kept without a name');
select test.login('10c00000-0000-0000-0000-0000000000a3');
select test.ok((select count(*) from public.stories where id = '10c00000-0000-0000-0000-000000000003') = 0, 'and nobody sees it');

select test.logout();
\o
\echo 'LOCKED FICS PASSED'

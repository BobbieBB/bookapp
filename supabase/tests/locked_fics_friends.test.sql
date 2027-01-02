-- Locked fics (20261231200200_locked_fics.sql) where friends and reading groups reach them: a friend or group member
-- sees one only after adding it themselves. Runs after read_together.test.sql (needs test.code_of). Invented works only.
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

select test.logout();
insert into auth.users (id) select ('10cf0000-0000-0000-0000-0000000000a' || n)::uuid from generate_series(1, 3) n;
insert into public.profiles (id, username) values
  ('10cf0000-0000-0000-0000-0000000000a1', 'lf_ana'), ('10cf0000-0000-0000-0000-0000000000a2', 'lf_boris'),
  ('10cf0000-0000-0000-0000-0000000000a3', 'lf_cy');
insert into public.friendships (requester_id, addressee_id, accepted_at) values
  ('10cf0000-0000-0000-0000-0000000000a1', '10cf0000-0000-0000-0000-0000000000a2', now());
create temp table lf (k text primary key, v text);
grant all on lf to authenticated;

-- Ana reads a locked fic, has finished another, and reads an open one. She shares her fics with friends.
select test.login('10cf0000-0000-0000-0000-0000000000a1');
insert into public.stories (id, kind, title, author_name, fandoms, source, source_url, status, has_chapters, published_sections, total_sections, is_locked) values
  ('10cf0000-0000-0000-0000-000000000001', 'fanfic', 'Paper Moons Behind Doors', 'quiet_invented', '{Friendbox}', 'ao3', 'https://archiveofourown.org/works/88220001', 'completed', true, 4, 4, true),
  ('10cf0000-0000-0000-0000-000000000002', 'fanfic', 'Second Paper Moon', 'quiet_invented', '{Friendbox}', 'ao3', 'https://archiveofourown.org/works/88220002', 'completed', true, 4, 4, true),
  ('10cf0000-0000-0000-0000-000000000003', 'fanfic', 'Open Paper Moon', 'quiet_invented', '{Friendbox}', 'ao3', 'https://archiveofourown.org/works/88220003', 'completed', true, 4, 4, false);
insert into public.library_entries (story_id, status, progress_section) values
  ('10cf0000-0000-0000-0000-000000000001', 'currently_reading', 2), ('10cf0000-0000-0000-0000-000000000002', 'finished', 4),
  ('10cf0000-0000-0000-0000-000000000003', 'currently_reading', 2);
insert into public.friend_sharing (user_id, fics) values (auth.uid(), true) on conflict (user_id) do update set fics = true;

-- A friend's page.
select test.login('10cf0000-0000-0000-0000-0000000000a2');
insert into lf select 'page', public.friend_profile('10cf0000-0000-0000-0000-0000000000a1')::text;
select test.ok((select v like '%Open Paper Moon%' from lf where k = 'page'), 'a friend sees the open fic');
select test.ok((select v not like '%Behind Doors%' and v not like '%88220001%' from lf where k = 'page'), 'not the locked one being read, nor its link');
select test.ok((select v not like '%Second Paper Moon%' from lf where k = 'page'), 'nor the locked one finished');

-- Groups: a stranger can't start one; Ana can, and invites Boris, who hasn't added the fic.
select test.login('10cf0000-0000-0000-0000-0000000000a3');
select test.ok(test.code_of($$select public.start_reading_group('10cf0000-0000-0000-0000-000000000001')$$) = 'P0002', 'no group for a locked fic you don''t see');
select test.login('10cf0000-0000-0000-0000-0000000000a1');
insert into lf select 'group', public.start_reading_group('10cf0000-0000-0000-0000-000000000001')::text;
insert into lf select 'token', public.group_invite_token((select v::uuid from lf where k = 'group'));
select public.invite_to_group((select v::uuid from lf where k = 'group'), '10cf0000-0000-0000-0000-0000000000a2');
select test.ok((select (public.group_info((select v::uuid from lf where k = 'group'))->'story'->>'is_locked')::boolean), 'her group''s page knows the fic is locked');
select test.ok((select jsonb_array_length(public.group_info((select v::uuid from lf where k = 'group'))->'invited') = 1), 'she isn''t told that Boris doesn''t have it');
select test.logout();
insert into public.push_tokens (user_id, token, language, platform) values ('10cf0000-0000-0000-0000-0000000000a2', 'ExponentPushToken[lf-boris]', 'en', 'android');
insert into lf select 'push', public.group_invite_push_messages((select id from public.notifications where user_id = '10cf0000-0000-0000-0000-0000000000a2' and type::text = 'group_invite'))::text;
select test.ok((select v = '[]' from lf where k = 'push'), 'no push names the fic');

select test.login('10cf0000-0000-0000-0000-0000000000a2');
select test.ok((select count(*) from public.my_notifications_v2()) = 0, 'no notice names it');
select test.ok((select count(*) from public.my_reading_groups()) = 0, 'nor the list of his groups');
select test.ok(test.code_of($$select public.group_info((select v::uuid from lf where k = 'group'))$$) = 'P0002', 'nor the group''s page');
select test.ok(test.code_of($$select public.group_info((select v::uuid from lf where k = 'group'), (select v from lf where k = 'token'))$$) = 'P0002', 'nor its link');
select test.ok(test.code_of($$select public.answer_group_invite((select v::uuid from lf where k = 'group'), true)$$) = 'P0002', 'accepting doesn''t put it on his shelf');
select test.ok(test.code_of($$select public.join_group_by_token((select v from lf where k = 'token'))$$) = 'P0002', 'nor does the link');
select test.ok((select count(*) from public.library_entries where story_id = '10cf0000-0000-0000-0000-000000000001') = 0, 'so it stays off it');
select test.ok((select count(*) from public.stories where id = '10cf0000-0000-0000-0000-000000000001') = 0, 'and closed');
select test.ok((select count(*) from public.story_rooms('10cf0000-0000-0000-0000-000000000001')) = 0, 'rooms and their counts too');

-- He adds it with its AO3 link: now the invite is there and works.
select public.join_locked_fic('https://archiveofourown.org/works/88220001', 'currently_reading');
select test.ok((select count(*) from public.my_notifications_v2() where type::text = 'group_invite') = 1, 'once he adds the fic, the invite shows');
select test.ok((select public.friend_profile('10cf0000-0000-0000-0000-0000000000a1')::text like '%Behind Doors%'), 'and the fic on Ana''s page');
select test.logout();
insert into lf select 'push after', public.group_invite_push_messages((select id from public.notifications where user_id = '10cf0000-0000-0000-0000-0000000000a2' and type::text = 'group_invite'))::text;
select test.ok((select v like '%Behind Doors%' from lf where k = 'push after'), 'a reader who has the fic does get the push');
select test.login('10cf0000-0000-0000-0000-0000000000a2');
select public.answer_group_invite((select v::uuid from lf where k = 'group'), true);
select test.ok((select count(*) from public.group_rooms((select v::uuid from lf where k = 'group'))) = 5, 'he joins and sees the rooms');

-- Off his shelf, the group is closed to him again; he can still leave it.
delete from public.library_entries where story_id = '10cf0000-0000-0000-0000-000000000001';
select test.ok((select count(*) from public.group_rooms((select v::uuid from lf where k = 'group'))) = 0, 'off his shelf: no rooms');
select test.ok((select count(*) from public.my_reading_groups()) = 0, 'no title in his groups');
select test.ok(test.code_of($$select public.group_info((select v::uuid from lf where k = 'group'))$$) = 'P0002', 'no group page');
select test.ok(test.code_of($$select public.leave_group((select v::uuid from lf where k = 'group'))$$) is null, 'leaving works');

-- A fic locked after a group was started closes the group's link to those who haven't added it.
select test.login('10cf0000-0000-0000-0000-0000000000a1');
insert into lf select 'open group', public.start_reading_group('10cf0000-0000-0000-0000-000000000003')::text;
insert into lf select 'open token', public.group_invite_token((select v::uuid from lf where k = 'open group'));
select test.login('10cf0000-0000-0000-0000-0000000000a3');
select test.ok((select public.group_info((select v::uuid from lf where k = 'open group'), (select v from lf where k = 'open token'))->'story'->>'title' = 'Open Paper Moon'), 'an open fic''s link works as before');
select test.login('10cf0000-0000-0000-0000-0000000000a1');
select public.set_fic_lock('10cf0000-0000-0000-0000-000000000003', true);
select test.login('10cf0000-0000-0000-0000-0000000000a3');
select test.ok(test.code_of($$select public.group_info((select v::uuid from lf where k = 'open group'), (select v from lf where k = 'open token'))$$) = 'P0002', 'locked since: the link shows nothing');

select test.logout();
\o
\echo 'LOCKED FICS WITH FRIENDS AND GROUPS PASSED'

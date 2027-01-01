-- Read together (docs/DECISIONS.md, "Read together").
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
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000ea01'), ('00000000-0000-0000-0000-00000000ea02'),
  ('00000000-0000-0000-0000-00000000ea03');
insert into public.profiles (id, username) values
  ('00000000-0000-0000-0000-00000000ea01', 'rt_ana'), ('00000000-0000-0000-0000-00000000ea02', 'rt_bo'),
  ('00000000-0000-0000-0000-00000000ea03', 'rt_cy');
insert into public.stories (id, kind, title, author_name, language, published_sections, total_sections, status, source) values
  ('ea500000-0000-0000-0000-000000000001', 'book', 'An Invented Shared Book', 'Someone', 'en', 10, 10, 'completed', 'manual');
-- Ana and Bo are friends; Cy isn't.
insert into public.friendships (requester_id, addressee_id, accepted_at) values
  ('00000000-0000-0000-0000-00000000ea01', '00000000-0000-0000-0000-00000000ea02', now());
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

select test.login('00000000-0000-0000-0000-00000000ea01');
insert into public.library_entries (story_id, status, progress_section) values ('ea500000-0000-0000-0000-000000000001', 'currently_reading', 5);
insert into ids values ('group', public.start_reading_group('ea500000-0000-0000-0000-000000000001'));
select public.invite_to_group((select v from ids where k = 'group'), '00000000-0000-0000-0000-00000000ea02');
select test.ok(test.code_of($$select public.invite_to_group((select v from ids where k = 'group'), '00000000-0000-0000-0000-00000000ea03')$$) = '42501',
  'only friends are invited');
select test.ok((select jsonb_array_length(public.group_info((select v from ids where k = 'group'))->'invited') = 1), 'the invite shows to members');
insert into ids values ('ch3', (public.open_discussion('ea500000-0000-0000-0000-000000000001', 'chapter', 3)).id);
insert into ids values ('ch5', (public.open_discussion('ea500000-0000-0000-0000-000000000001', 'chapter', 5)).id);

select test.login('00000000-0000-0000-0000-00000000ea02');
select test.ok((select count(*) = 1 from public.my_notifications_v2() where type::text = 'group_invite'), 'Bo is told');
select test.ok((select relation = 'invited' from public.my_reading_groups('ea500000-0000-0000-0000-000000000001')), 'and sees the invite on the story');
select public.answer_group_invite((select v from ids where k = 'group'), true);
select test.ok((select public.group_info((select v from ids where k = 'group'))->>'relation' = 'member'), 'Bo joined');
select test.ok((select status = 'currently_reading' from public.library_entries where story_id = 'ea500000-0000-0000-0000-000000000001'), 'the story is in his library');
select test.ok((select count(*) = 0 from public.my_notifications_v2() where type::text = 'group_invite'), 'the invite notice goes once answered');
update public.library_entries set progress_section = 3 where story_id = 'ea500000-0000-0000-0000-000000000001';

select test.login('00000000-0000-0000-0000-00000000ea03');
insert into public.library_entries (story_id, status, progress_section) values ('ea500000-0000-0000-0000-000000000001', 'currently_reading', 5);
select test.ok(test.code_of($$select public.group_info((select v from ids where k = 'group'))$$) = 'P0002', 'outsiders see no group');

-- Ana writes in the group and in public.
select test.login('00000000-0000-0000-0000-00000000ea01');
insert into public.comments (discussion_id, body, group_id) values ((select v from ids where k = 'ch3'), 'group chapter 3 @rt_cy', (select v from ids where k = 'group'));
insert into public.comments (discussion_id, body, group_id) values ((select v from ids where k = 'ch5'), 'group chapter 5', (select v from ids where k = 'group'));
insert into public.comments (discussion_id, body) values ((select v from ids where k = 'ch3'), 'public chapter 3');
insert into ids values ('gc', (select id from public.comments where body like 'group chapter 3%'));
select test.ok(test.code_of($$insert into public.comments (discussion_id, body, parent_id) values ((select v from ids where k = 'ch3'), 'escape', (select v from ids where k = 'gc'))$$) = '22023',
  'a reply stays in its group');

select test.login('00000000-0000-0000-0000-00000000ea02');
select test.ok((select count(*) = 2 from public.comments where discussion_id = (select v from ids where k = 'ch3')), 'Bo reads the group and public comments of chapter 3');
select test.ok((select count(*) = 1 from public.my_notifications_v2() where type::text = 'group_comment'), 'told about chapter 3 only (he is on 3)');
select test.ok((select group_id = (select v from ids where k = 'group') from public.my_notifications_v2() where type::text = 'group_comment'), 'with the group, to open its room');
select test.ok((select comments = 1 from public.group_rooms((select v from ids where k = 'group')) where section_number = 3), 'group room counts the group');
select test.ok((select comments = 1 from public.story_rooms('ea500000-0000-0000-0000-000000000001') where section_number = 3), 'public room counts the public');
insert into public.comments (discussion_id, body, group_id, parent_id) values ((select v from ids where k = 'ch3'), 'reply in group', (select v from ids where k = 'group'), (select v from ids where k = 'gc'));

select test.login('00000000-0000-0000-0000-00000000ea01');
select test.ok((select count(*) = 1 from public.my_notifications_v2() where type::text = 'reply'), 'a reply notifies once');
select test.ok((select count(*) = 0 from public.my_notifications_v2() where type::text = 'group_comment'), 'not twice');

select test.login('00000000-0000-0000-0000-00000000ea03');
select test.ok((select count(*) = 1 from public.comments where discussion_id = (select v from ids where k = 'ch3')), 'Cy reads only the public comment');
select test.ok((select count(*) = 0 from public.notifications), 'a mention in a group doesn''t reach outsiders');
select test.ok(test.code_of($$insert into public.comments (discussion_id, body, group_id) values ((select v from ids where k = 'ch3'), 'sneak', (select v from ids where k = 'group'))$$) = '42501',
  'nor can Cy write there');
select test.ok((select comments = 1 from public.story_rooms('ea500000-0000-0000-0000-000000000001') where section_number = 3), 'and the public count leaves the group out');
select test.ok(test.code_of($$select * from public.group_rooms((select v from ids where k = 'group'))$$) is null
  and (select count(*) = 0 from public.group_rooms((select v from ids where k = 'group'))), 'no group rooms for outsiders');

-- The group chat: every member, whatever chapter; no public chat; outsiders see nothing.
select test.login('00000000-0000-0000-0000-00000000ea02');
insert into ids values ('club', (public.open_discussion('ea500000-0000-0000-0000-000000000001', 'club')).id);
insert into public.comments (discussion_id, body, group_id) values ((select v from ids where k = 'club'), 'Thursday?', (select v from ids where k = 'group'));
select test.ok(test.code_of($$insert into public.comments (discussion_id, body) values ((select v from ids where k = 'club'), 'public chat')$$) = '22023',
  'no public group chat');
select test.ok(public.group_chat_count((select v from ids where k = 'group')) = 1, 'the chat counts its comments');
select test.login('00000000-0000-0000-0000-00000000ea01');
select test.ok((select count(*) = 1 from public.comments where discussion_id = (select v from ids where k = 'club')), 'Ana reads it');
select test.ok((select count(*) = 1 from public.my_notifications_v2() where type::text = 'group_comment' and room_kind::text = 'club'), 'and is told');
select test.login('00000000-0000-0000-0000-00000000ea03');
select test.ok((select count(*) = 0 from public.comments where discussion_id = (select v from ids where k = 'club')), 'outsiders don''t');
select test.ok(public.group_chat_count((select v from ids where k = 'group')) = 0, 'nor the count');

-- The link.
select test.login('00000000-0000-0000-0000-00000000ea01');
insert into ids values ('token', null);
update ids set v = null where k = 'token';
create temp table tok as select public.group_invite_token((select v from ids where k = 'group')) as t;
grant select on tok to authenticated;
select test.login('00000000-0000-0000-0000-00000000ea03');
select test.ok((select public.group_info(public.group_id_for_token((select t from tok)), (select t from tok))->>'relation' = 'link'), 'the link shows the group');
select test.ok(public.join_group_by_token((select t from tok)) = (select v from ids where k = 'group'), 'and joins it');
select test.ok((select count(*) = 3 from public.comments where discussion_id = (select v from ids where k = 'ch3')), 'now Cy reads the group too');

-- Leaving; the last one out takes the group with them.
select public.leave_group((select v from ids where k = 'group'));
select test.login('00000000-0000-0000-0000-00000000ea02');
select public.leave_group((select v from ids where k = 'group'));
select test.login('00000000-0000-0000-0000-00000000ea01');
select public.leave_group((select v from ids where k = 'group'));
select test.logout();
select test.ok((select count(*) = 0 from public.reading_groups where id = (select v from ids where k = 'group')), 'the group is gone');
select test.ok((select count(*) = 1 from public.comments where discussion_id = (select v from ids where k = 'ch3')), 'with its comments; the public one stays');
\o
\echo 'READ TOGETHER RULES PASSED'

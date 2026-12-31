-- Friends (docs/DECISIONS.md, "Friends").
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
  ('00000000-0000-0000-0000-0000000fe001'), ('00000000-0000-0000-0000-0000000fe002'),
  ('00000000-0000-0000-0000-0000000fe003'), ('00000000-0000-0000-0000-0000000fe004');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-0000000fe001', 'friend_fia', 'Fia Reads'),
  ('00000000-0000-0000-0000-0000000fe002', 'friend_fox', null),
  ('00000000-0000-0000-0000-0000000fe003', 'friend_fen', null),
  ('00000000-0000-0000-0000-0000000fe004', 'friend_fay', null);
insert into public.stories (id, kind, title, author_name, language, published_sections, total_sections, status, source, is_hidden) values
  ('fe500000-0000-0000-0000-000000000001', 'book', 'An Invented Book', 'Someone', 'en', 40, 40, 'completed', 'manual', false),
  ('fe500000-0000-0000-0000-000000000002', 'fanfic', 'An Invented Fic', 'someone_else', 'en', 12, null, 'ongoing', 'manual', false),
  ('fe500000-0000-0000-0000-000000000003', 'book', 'An Invented Finished Book', 'Someone', 'en', 10, 10, 'completed', 'manual', false),
  ('fe500000-0000-0000-0000-000000000004', 'book', 'An Invented Hidden Book', 'Someone', 'en', 10, 10, 'completed', 'manual', true);

-- Fia's shelf.
select test.login('00000000-0000-0000-0000-0000000fe001');
insert into public.library_entries (story_id, status, progress_section) values
  ('fe500000-0000-0000-0000-000000000001', 'currently_reading', 12),
  ('fe500000-0000-0000-0000-000000000002', 'currently_reading', 3),
  ('fe500000-0000-0000-0000-000000000004', 'currently_reading', 1);
insert into public.library_entries (story_id, status) values ('fe500000-0000-0000-0000-000000000003', 'currently_reading');
update public.library_entries set status = 'finished' where story_id = 'fe500000-0000-0000-0000-000000000003';
insert into public.ratings (story_id, rating) values ('fe500000-0000-0000-0000-000000000003', 4.5);
insert into public.reading_goals (year, books, fics) values (extract(year from now())::int, 20, 30);

-- Fox finds Fia and asks.
select test.login('00000000-0000-0000-0000-0000000fe002');
select test.ok((select count(*) = 0 from public.search_readers('f')), 'one letter finds nobody');
select test.ok((select relation = 'none' from public.search_readers('friend_fi')), 'found by username');
select test.ok((select username = 'friend_fia' from public.search_readers('reads')), 'found by name');
select test.ok((select count(*) = 0 from public.search_readers('friend_fox')), 'never yourself');
select test.ok(test.code_of($$select public.friend_profile('00000000-0000-0000-0000-0000000fe001')$$) = '42501',
  'no friend page before being friends');
select test.ok(public.send_friend_request('00000000-0000-0000-0000-0000000fe001') = 'sent', 'asked');
select test.ok(public.send_friend_request('00000000-0000-0000-0000-0000000fe001') = 'sent', 'asking twice changes nothing');
select test.ok(test.code_of($$insert into public.friendships (requester_id, addressee_id, accepted_at)
  values ('00000000-0000-0000-0000-0000000fe002', '00000000-0000-0000-0000-0000000fe003', now())$$) = '42501',
  'no friendship without the functions');
select test.ok(test.code_of($$select public.send_friend_request('00000000-0000-0000-0000-0000000fe002')$$) = '22023', 'not yourself');
select test.ok(test.code_of($$select public.friend_profile('00000000-0000-0000-0000-0000000fe001')$$) = '42501',
  'a request is not a friendship');

select test.login('00000000-0000-0000-0000-0000000fe003');
select test.ok((select count(*) = 0 from public.friendships), 'others don''t see the request');
select test.ok(test.code_of($$select public.answer_friend_request('00000000-0000-0000-0000-0000000fe002', true)$$) is null
  and (select count(*) = 0 from public.friendships), 'nor can they accept it');

select test.login('00000000-0000-0000-0000-0000000fe001');
select test.ok((select relation = 'received' and username = 'friend_fox' from public.my_friends()), 'Fia sees the request');
select public.answer_friend_request('00000000-0000-0000-0000-0000000fe002', true);
select test.ok((select relation = 'friends' from public.my_friends()), 'accepted');

-- What Fox sees: books by default, no fics, nothing hidden.
select test.login('00000000-0000-0000-0000-0000000fe002');
select test.ok((select relation = 'friends' from public.my_friends()), 'friends both ways');
select test.ok((select jsonb_array_length(public.friend_profile('00000000-0000-0000-0000-0000000fe001')->'reading') = 1), 'one book being read');
select test.ok((select (public.friend_profile('00000000-0000-0000-0000-0000000fe001')->'reading'->0->>'progress_section')::int = 12), 'and how far');
select test.ok((select (public.friend_profile('00000000-0000-0000-0000-0000000fe001')->'finished'->0->>'rating')::numeric = 4.5), 'finished, with the rating');
select test.ok((select (public.friend_profile('00000000-0000-0000-0000-0000000fe001')->'goals'->>'books_goal')::int = 20
  and (public.friend_profile('00000000-0000-0000-0000-0000000fe001')->'goals'->>'books_done')::int = 1
  and public.friend_profile('00000000-0000-0000-0000-0000000fe001')->'goals'->>'fics_goal' is null), 'book goal only');
select test.ok((select count(*) = 0 from public.library_entries where user_id = '00000000-0000-0000-0000-0000000fe001'),
  'the library itself stays private');

-- Fia shares fics, then hides books and goals.
select test.login('00000000-0000-0000-0000-0000000fe001');
select test.ok((select books and not fics and goals from public.my_friend_sharing()), 'the defaults');
insert into public.friend_sharing (fics) values (true);
select test.login('00000000-0000-0000-0000-0000000fe002');
select test.ok((select jsonb_array_length(public.friend_profile('00000000-0000-0000-0000-0000000fe001')->'reading') = 2), 'now the fic too');
select test.ok((select (public.friend_profile('00000000-0000-0000-0000-0000000fe001')->'goals'->>'fics_goal')::int = 30), 'and the fic goal');
select test.login('00000000-0000-0000-0000-0000000fe001');
update public.friend_sharing set books = false, fics = false, goals = false;
select test.login('00000000-0000-0000-0000-0000000fe002');
select test.ok((select jsonb_array_length(public.friend_profile('00000000-0000-0000-0000-0000000fe001')->'reading') = 0
  and jsonb_array_length(public.friend_profile('00000000-0000-0000-0000-0000000fe001')->'finished') = 0
  and public.friend_profile('00000000-0000-0000-0000-0000000fe001')->'goals' = 'null'::jsonb), 'nothing shared, nothing seen');
update public.friend_sharing set books = true where user_id = '00000000-0000-0000-0000-0000000fe001';
select test.login('00000000-0000-0000-0000-0000000fe001');
select test.ok((select not books from public.friend_sharing), 'nor can a friend change it');

-- Invite links.
select test.login('00000000-0000-0000-0000-0000000fe003');
select test.ok(char_length(public.my_invite_token()) = 16, 'a link');
select test.ok(public.my_invite_token() = public.my_invite_token(), 'the same link each time');
create temp table tok as select public.my_invite_token() as t;
grant select on tok to authenticated;
select test.login('00000000-0000-0000-0000-0000000fe004');
select test.ok((select username = 'friend_fen' and relation = 'none' and not own from public.invite_info((select t from tok))), 'who invited me');
select test.ok((select count(*) = 0 from public.invite_info('aaaaaaaaaaaaaaaa')), 'an unknown link names nobody');
select test.ok(public.accept_invite((select t from tok)) = '00000000-0000-0000-0000-0000000fe003', 'accepted');
select test.ok(public.friend_relation('00000000-0000-0000-0000-0000000fe003') = 'friends', 'friends at once');
select test.login('00000000-0000-0000-0000-0000000fe003');
select test.ok(public.reset_invite_token() <> (select t from tok), 'a new link');
select test.login('00000000-0000-0000-0000-0000000fe002');
select test.ok(test.code_of($$select public.accept_invite((select t from tok))$$) = 'P0002', 'the old link stops working');

-- Unfriend; blocking ends it and stops new requests.
select test.login('00000000-0000-0000-0000-0000000fe004');
select public.remove_friend('00000000-0000-0000-0000-0000000fe003');
select test.ok(public.friend_relation('00000000-0000-0000-0000-0000000fe003') = 'none', 'unfriended');
select test.login('00000000-0000-0000-0000-0000000fe002');
insert into public.blocks (blocked_id) values ('00000000-0000-0000-0000-0000000fe001');
select test.ok(public.friend_relation('00000000-0000-0000-0000-0000000fe001') = 'none', 'blocking ends the friendship');
select test.login('00000000-0000-0000-0000-0000000fe001');
select test.ok(test.code_of($$select public.send_friend_request('00000000-0000-0000-0000-0000000fe002')$$) = 'P0002', 'no requests after a block');
select test.ok((select count(*) = 0 from public.search_readers('friend_fox')), 'nor found in search');

-- A request taken back; only the asker can take back an open one.
select public.send_friend_request('00000000-0000-0000-0000-0000000fe004');
select test.login('00000000-0000-0000-0000-0000000fe004');
select test.ok(public.send_friend_request('00000000-0000-0000-0000-0000000fe001') = 'friends', 'asking back accepts');
select public.remove_friend('00000000-0000-0000-0000-0000000fe001');
select test.logout();

\o
\echo 'FRIENDS RULES PASSED'

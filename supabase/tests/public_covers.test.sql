-- Covers for everyone, set by an admin (docs/DECISIONS.md, "Covers for everyone").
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
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000b9001'), ('00000000-0000-0000-0000-0000000b9002');
insert into public.profiles (id, username) values
  ('00000000-0000-0000-0000-0000000b9001', 'covers_admin_ada'), ('00000000-0000-0000-0000-0000000b9002', 'covers_reader_rob');
update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-0000000b9001';
insert into public.stories (id, kind, title, author_name, language, published_sections, total_sections, status, source) values
  ('b9500000-0000-0000-0000-000000000001', 'book', 'A Made-Up Hand-Added Book', 'Someone', 'bg', 10, 10, 'completed', 'manual'),
  ('b9500000-0000-0000-0000-000000000002', 'fanfic', 'A Made-Up Fic', 'someone', 'en', 3, 3, 'completed', 'manual');

select test.login('00000000-0000-0000-0000-0000000b9002');
select test.ok(test.code_of($$select public.set_public_cover('b9500000-0000-0000-0000-000000000001', 'b9500000-0000-0000-0000-000000000001-x1.jpg')$$) = '42501',
  'a reader cannot set a cover for everyone');

select test.login('00000000-0000-0000-0000-0000000b9001');
select public.set_public_cover('b9500000-0000-0000-0000-000000000001', 'b9500000-0000-0000-0000-000000000001-x1.jpg');
select test.ok((select cover_url = 'livami-cover:b9500000-0000-0000-0000-000000000001-x1.jpg' from public.stories
  where id = 'b9500000-0000-0000-0000-000000000001'), 'an admin sets it');
select test.ok(test.code_of($$select public.set_public_cover('b9500000-0000-0000-0000-000000000001', 'b9500000-0000-0000-0000-000000000002-x1.jpg')$$) = '23514',
  'the file must be named after the book');
select test.ok(test.code_of($$select public.set_public_cover('b9500000-0000-0000-0000-000000000002', 'b9500000-0000-0000-0000-000000000002-x1.jpg')$$) = '22023',
  'never for a fic');
select public.set_public_cover('b9500000-0000-0000-0000-000000000001', null);
select test.ok((select cover_url is null from public.stories where id = 'b9500000-0000-0000-0000-000000000001'), 'and can take it away');
select test.logout();

\o
\echo 'PUBLIC COVERS RULES PASSED'

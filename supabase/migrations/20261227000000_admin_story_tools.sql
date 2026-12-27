-- Moderator tools for a story (PO, 27 Dec 2026: "a button to delete books; I may have added the same book twice").
-- On the story page an admin sees who added it, how many read it and what was written about it, and can:
--   - hide it (reversible: stories.is_hidden, which admins could already change), for a story others read;
--   - delete it for good, only while nobody else has it in their library and nothing was written about it
--     (comments, reviews). A duplicate others already read is hidden, not deleted: deleting would take their
--     progress, journal and readings with it.

create or replace function public.admin_story_facts(p_story uuid)
returns table (
  added_by       text,
  added_by_me    boolean,
  added_at       timestamptz,
  readers        int,
  other_readers  int,
  comments       int,
  reviews        int,
  can_delete     boolean
)
language plpgsql stable security definer set search_path = public as $$
declare
  s record;
  n_readers int;
  n_others int;
  n_comments int;
  n_reviews int;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select st.id, st.created_by, st.created_at into s from public.stories st where st.id = p_story;
  if s.id is null then
    raise exception 'no such story' using errcode = 'P0002';
  end if;
  select count(*), count(*) filter (where le.user_id <> auth.uid()) into n_readers, n_others
    from public.library_entries le where le.story_id = p_story;
  select count(*) into n_comments
    from public.comments c join public.discussions d on d.id = c.discussion_id
   where d.story_id = p_story and c.deleted_at is null;
  select count(*) into n_reviews from public.reviews r where r.story_id = p_story;
  return query select
    (select p.username from public.profiles p where p.id = s.created_by),
    s.created_by = auth.uid(),
    s.created_at,
    n_readers, n_others, n_comments, n_reviews,
    n_others = 0 and n_comments = 0 and n_reviews = 0;
end $$;

create or replace function public.admin_delete_story(p_story uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  f record;
begin
  select * into f from public.admin_story_facts(p_story);
  if not f.can_delete then
    raise exception 'others read this story or wrote about it: hide it instead' using errcode = 'P0001';
  end if;
  delete from public.stories where id = p_story;
end $$;

revoke execute on function public.admin_story_facts(uuid) from public, anon;
revoke execute on function public.admin_delete_story(uuid) from public, anon;
grant execute on function public.admin_story_facts(uuid) to authenticated;
grant execute on function public.admin_delete_story(uuid) to authenticated;

-- A book added without its chapter count can turn out to be in parts (PO, 27 Dec 2026: "5 parts", from Biblioman's
-- table of contents), so the reader who sets the count on its page can now say what is counted. The rules are those of
-- 20261020000000_book_chapter_count.sql; without p_label (apps from before this) it means chapters, as it did.
-- Dropped first: a second function with the same first arguments would make the old call ambiguous.
drop function public.set_book_chapter_count(uuid, int);

create function public.set_book_chapter_count(p_story uuid, p_count int, p_label text default 'chapter')
returns public.stories
language plpgsql security definer set search_path = public
as $$
declare
  s public.stories;
begin
  if not public.is_active_user() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_count is null or p_count < 1 or p_count > 5000 then
    raise exception 'chapters must be between 1 and 5000';
  end if;
  if p_label is null or p_label not in ('chapter', 'part', 'act') then
    raise exception 'sections must be chapters, parts or acts';
  end if;
  update public.stories
     set total_sections = p_count, section_label = p_label, updated_at = now()
   where id = p_story
     and kind = 'book' and has_chapters and not is_hidden
     and total_sections is null and published_sections is null
     and exists (select 1 from public.library_entries le where le.story_id = p_story and le.user_id = auth.uid())
  returning * into s;
  if s.id is null then
    raise exception 'cannot set the chapter count for this story';
  end if;
  return s;
end $$;

revoke execute on function public.set_book_chapter_count(uuid, int, text) from public, anon;
grant execute on function public.set_book_chapter_count(uuid, int, text) to authenticated;

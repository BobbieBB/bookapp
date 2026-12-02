-- How many other readers a story has (tester request via the PO, 2 Dec 2026): on a story's page, "3 others are
-- reading it now", so a reader knows whether they're alone and whether a discussion can start. Counts only, never who:
-- the same numbers Discover already shows before a book is added. The caller is not counted.
create or replace function public.story_readers(p_story_id uuid)
returns table (reading bigint, readers bigint)
language sql stable security definer set search_path = public as $$
  select
    count(*) filter (where le.status = 'currently_reading'),
    count(*)
  from public.library_entries le
  join public.stories s on s.id = le.story_id
  where le.story_id = p_story_id
    and le.user_id is distinct from auth.uid()
    -- A hidden story gives nothing away (its page is open only to its creator and admins anyway).
    and not s.is_hidden
$$;

revoke execute on function public.story_readers(uuid) from public, anon;
grant execute on function public.story_readers(uuid) to authenticated;

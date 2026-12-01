-- Manual order of the library (PO, 1 Dec 2026): a reader can arrange their books and fics by hand.
-- `position` is the reader's own order; null = never arranged, shown on top (newest first) so a
-- newly added book is easy to find. Books and fics are arranged separately but share one column:
-- the app sends one kind's list at a time and positions only need to be ordered within it.

alter table public.library_entries add column position integer;

-- Moving a book in the list must not count as "updated": the default order (Recent) and
-- the home screen use updated_at. library_entry_normalise always stamps now(); this trigger fires
-- after it (triggers run in name order) and puts the old time back when only the position moved.
create or replace function public.library_entry_keep_time_on_reorder()
returns trigger language plpgsql set search_path = public as $$
begin
  if (to_jsonb(new) - 'position' - 'updated_at') = (to_jsonb(old) - 'position' - 'updated_at') then
    new.updated_at := old.updated_at;
  end if;
  return new;
end $$;

create trigger library_entry_reorder_keep_time
  before update on public.library_entries
  for each row execute function public.library_entry_keep_time_on_reorder();

-- Saves the reader's order: p_story_ids from top to bottom. Security invoker, so RLS limits it to
-- the caller's own entries; ids that aren't in their library are ignored.
create or replace function public.set_library_order(p_story_ids uuid[])
returns void language sql security invoker set search_path = public as $$
  update public.library_entries le
     set position = o.n
    from unnest(p_story_ids) with ordinality as o(story_id, n)
   where le.user_id = auth.uid()
     and le.story_id = o.story_id
     and le.position is distinct from o.n;
$$;

revoke all on function public.set_library_order(uuid[]) from public, anon;
grant execute on function public.set_library_order(uuid[]) to authenticated;

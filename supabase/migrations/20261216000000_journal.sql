-- The reading journal (PO, 16 Dec 2026): a reader's own notes and quotes, each tied to a chapter (or to the whole
-- story), kept while reading. Private: only their author reads or changes them, admins included (moderators see
-- shared content only, and these are never shared yet). Sharing a quote with readers who reached its chapter is a
-- later step: it needs reporting and moderation like comments.

create type public.journal_kind as enum ('note', 'quote');

create table public.journal_entries (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  story_id   uuid not null references public.stories (id) on delete cascade,
  -- The chapter (or part, act) it belongs to; null = the story as a whole.
  section    int check (section is null or section >= 1),
  kind       public.journal_kind not null,
  body       text not null check (char_length(btrim(body)) between 1 and 2000),
  -- Where a quote is, as the reader writes it ("p. 214", "42%"); optional.
  page       text check (page is null or char_length(page) between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index journal_entries_mine on public.journal_entries (user_id, story_id, section);

create or replace function public.journal_entry_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.user_id := old.user_id;
  new.story_id := old.story_id;
  new.created_at := old.created_at;
  return new;
end $$;

create trigger journal_entry_touch
  before update on public.journal_entries
  for each row execute function public.journal_entry_touch();

alter table public.journal_entries enable row level security;

-- Only the author, and only about a story in their own library.
create policy journal_own_read on public.journal_entries for select to authenticated
  using (user_id = auth.uid());
create policy journal_own_write on public.journal_entries for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.library_entries le where le.user_id = auth.uid() and le.story_id = journal_entries.story_id)
  );
create policy journal_own_update on public.journal_entries for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy journal_own_delete on public.journal_entries for delete to authenticated
  using (user_id = auth.uid());

grant select, insert, update, delete on public.journal_entries to authenticated;

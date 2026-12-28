-- Fics locked to logged-in AO3 users (issue #115; PO, 22 Nov 2026). Some authors show a work only to people signed in
-- to AO3. Livami never asks AO3, so the reader says so. A locked fic is one shared story with shared rooms, but its
-- title, author and page are only for readers who added it (and moderators).
--
-- Locked = the moderator's decision if there is one, else "at least one reader marked it". A mark outlives its reader's
-- account and library entry, so neither can expose a fic by leaving.

alter table public.stories
  add column is_locked boolean not null default false,
  add column lock_override boolean,  -- a moderator's decision; null = the readers' marks decide
  add constraint only_fics_lock check (kind = 'fanfic' or (not is_locked and lock_override is null));

create table public.fic_lock_marks (
  id         uuid primary key default gen_random_uuid(),
  story_id   uuid not null references public.stories (id) on delete cascade,
  user_id    uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (story_id, user_id)
);
create index fic_lock_marks_user_idx on public.fic_lock_marks (user_id);
alter table public.fic_lock_marks enable row level security;
revoke all on public.fic_lock_marks from anon, authenticated;
grant select on public.fic_lock_marks to authenticated;
create policy fic_lock_marks_own_read on public.fic_lock_marks for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Who sees a locked fic
-- ---------------------------------------------------------------------------

-- The creator is passed in, not looked up: "insert ... returning" checks the read policy before the row can be found.
create function public.sees_locked_fic(p_story uuid, p_creator uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(p_creator = auth.uid(), false)
    or public.is_admin()
    or exists (select 1 from public.library_entries le where le.story_id = p_story and le.user_id = auth.uid())
$$;
revoke execute on function public.sees_locked_fic(uuid, uuid) from public, anon;
grant execute on function public.sees_locked_fic(uuid, uuid) to authenticated;

drop policy stories_read on public.stories;
create policy stories_read on public.stories for select to authenticated
  using (
    created_by = auth.uid() or public.is_admin()
    or (not is_hidden and (not is_locked or public.sees_locked_fic(id, created_by)))
  );

-- Having the entry opens the fic, so the entry itself must not be free to take: story ids are not secret (discussions
-- lists them). A reader who doesn't see the fic yet gets in with its AO3 link (join_locked_fic).
create function public.may_shelve(p_story uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from public.stories s
    where s.id = p_story and s.is_locked and not public.sees_locked_fic(s.id, s.created_by)
  )
$$;
revoke execute on function public.may_shelve(uuid) from public, anon;
grant execute on function public.may_shelve(uuid) to authenticated;

create policy library_locked_insert on public.library_entries as restrictive for insert to authenticated
  with check (public.may_shelve(story_id));
create policy library_locked_update on public.library_entries as restrictive for update to authenticated
  using (true) with check (public.may_shelve(story_id));

-- ---------------------------------------------------------------------------
-- Changing the lock: only through the functions below
-- ---------------------------------------------------------------------------

-- As in 20261015000000_security_fixes.sql, plus the lock columns, which not even a moderator writes directly.
create or replace function public.stories_guard_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated'
     and (new.is_locked, new.lock_override) is distinct from (old.is_locked, old.lock_override) then
    raise exception 'the lock is changed with set_fic_lock or admin_set_fic_lock' using errcode = '42501';
  end if;
  if current_user <> 'authenticated' or public.is_admin() then
    return new;
  end if;
  if new.kind <> old.kind or new.source <> old.source
     or new.source_id is distinct from old.source_id
     or new.source_url is distinct from old.source_url then
    raise exception 'the type and source of a story cannot be changed';
  end if;
  if public.story_has_other_readers(old.id) then
    raise exception 'other readers have this story, so only moderators can edit it';
  end if;
  return new;
end $$;

-- A fic can arrive locked, so it is never visible in between; a moderator's decision can't come with it.
create function public.stories_guard_lock_insert()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' and new.lock_override is not null then
    raise exception 'the lock is changed with set_fic_lock or admin_set_fic_lock' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger stories_guard_lock_insert before insert on public.stories
  for each row execute function public.stories_guard_lock_insert();

create function public.stories_mark_locked()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.fic_lock_marks (story_id, user_id) values (new.id, new.created_by);
  return null;
end $$;
revoke execute on function public.stories_mark_locked() from public, anon, authenticated;
create trigger stories_mark_locked after insert on public.stories
  for each row when (new.is_locked) execute function public.stories_mark_locked();

create function public.refresh_fic_lock(p_story uuid)
returns boolean language sql security definer set search_path = public as $$
  update public.stories s
     set is_locked = coalesce(s.lock_override, exists (select 1 from public.fic_lock_marks m where m.story_id = s.id))
   where s.id = p_story
  returning s.is_locked
$$;
revoke execute on function public.refresh_fic_lock(uuid) from public, anon, authenticated;

-- A reader's own mark, on or off. Returns whether the fic is locked now (another mark, or a moderator, may keep it so).
create function public.set_fic_lock(p_story uuid, p_locked boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_locked is null then
    raise exception 'locked or not?' using errcode = '22023';
  end if;
  -- Locked, so two readers changing their marks at once can't leave the wrong answer.
  perform 1 from public.stories where id = p_story and kind = 'fanfic' and not is_hidden for update;
  if not found or not public.is_active_user() or not exists (
    select 1 from public.library_entries le where le.story_id = p_story and le.user_id = auth.uid()
  ) then
    raise exception 'only a reader who has this fic can mark it' using errcode = '42501';
  end if;
  if p_locked then
    insert into public.fic_lock_marks (story_id, user_id) values (p_story, auth.uid()) on conflict do nothing;
  else
    delete from public.fic_lock_marks where story_id = p_story and user_id = auth.uid();
  end if;
  return public.refresh_fic_lock(p_story);
end $$;
revoke execute on function public.set_fic_lock(uuid, boolean) from public, anon;
grant execute on function public.set_fic_lock(uuid, boolean) to authenticated;

-- A moderator's decision: locked, visible, or null to go back to the readers' marks.
create function public.admin_set_fic_lock(p_story uuid, p_locked boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  update public.stories set lock_override = p_locked where id = p_story and kind = 'fanfic';
  if not found then
    raise exception 'no such fic' using errcode = 'P0002';
  end if;
  return public.refresh_fic_lock(p_story);
end $$;
revoke execute on function public.admin_set_fic_lock(uuid, boolean) from public, anon;
grant execute on function public.admin_set_fic_lock(uuid, boolean) to authenticated;

-- Another reader adds the same locked fic by its AO3 link: they join the story and its rooms.
create function public.join_locked_fic(p_link text, p_status public.library_status)
returns public.stories language plpgsql security definer set search_path = public as $$
declare
  s public.stories;
begin
  if not public.is_active_user() then
    raise exception 'suspended readers cannot add stories' using errcode = '42501';
  end if;
  select * into s from public.stories
   where source_url = p_link and kind = 'fanfic' and is_locked and not is_hidden;
  if s.id is null then
    raise exception 'no such fic' using errcode = 'P0002';
  end if;
  insert into public.library_entries (user_id, story_id, status) values (auth.uid(), s.id, p_status)
  on conflict (user_id, story_id) do nothing;
  return s;
end $$;
revoke execute on function public.join_locked_fic(text, public.library_status) from public, anon;
grant execute on function public.join_locked_fic(text, public.library_status) to authenticated;

-- ---------------------------------------------------------------------------
-- Discover, search and counts
-- ---------------------------------------------------------------------------

-- As in 20261115000300_fic_without_link.sql, without locked fics. Fandom search, Lively, ship search and ship
-- nicknames all read fics through here.
create or replace function public.visible_fics()
returns setof public.stories language sql stable security definer set search_path = public as $$
  select * from public.stories where kind = 'fanfic' and not is_hidden and not is_locked and source_url is not null
$$;
revoke execute on function public.visible_fics() from public, anon, authenticated;

-- As in 20261119000000_review_fixes_search_and_notice.sql; a locked fic only for those who see it anyway.
create or replace function public.search_stories(p_query text)
returns table (id uuid, kind public.story_kind, title text, author_name text, fandoms text[],
               status public.story_status, language text, readers bigint, rank int)
language sql stable security definer set search_path = public as $$
  with q as (select lower(left(trim(coalesce(p_query, '')), 200)) as text),
  hits as (
    select s.id, s.kind, s.title, s.author_name, s.fandoms, s.status, s.language,
      case when lower(s.title) = q.text then 0
           when starts_with(lower(s.title), q.text) then 1
           when strpos(lower(s.title), q.text) > 0 then 2
           else 3 end as closeness
    from public.stories s, q
    where not s.is_hidden
      and char_length(q.text) >= 3
      and (strpos(lower(s.title), q.text) > 0 or strpos(lower(s.author_name), q.text) > 0)
      and (not s.is_locked or public.sees_locked_fic(s.id, s.created_by))
  ), readers as (select * from public.readers_per_story()),
  ranked as (
    select h.id, h.kind, h.title, h.author_name, h.fandoms, h.status, h.language,
      coalesce(r.readers, 0) as readers,
      (row_number() over (order by h.closeness, coalesce(r.readers, 0) desc, h.title, h.id))::int as rank
    from hits h left join readers r on r.story_id = h.id
  )
  select ranked.id, ranked.kind, ranked.title, ranked.author_name, ranked.fandoms, ranked.status,
         ranked.language, ranked.readers, ranked.rank
  from ranked where ranked.rank <= 20 order by ranked.rank
$$;

-- As in 20261202000000_story_readers.sql.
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
    and (not s.is_locked or public.sees_locked_fic(s.id, s.created_by))
$$;

-- As in 20261012000000_init.sql; a locked fic answers a stranger like a story nobody has.
create or replace function public.section_reader_counts(p_story uuid)
returns table (section_number int, readers bigint)
language sql stable security definer set search_path = public
as $$
  with entries as (
    select le.progress_section, le.status
    from public.library_entries le
    join public.stories s on s.id = le.story_id
    where le.story_id = p_story and not s.is_hidden
      and (not s.is_locked or public.sees_locked_fic(s.id, s.created_by))
      and le.status in ('currently_reading', 'finished', 'dnf', 'on_hold')
  ), sections as (
    select generate_series(1, greatest(coalesce((select max(progress_section) from entries), 0), 1)) as n
  )
  select n, (select count(*) from entries e where e.status = 'finished' or e.progress_section >= n)
  from sections
$$;

-- As in 20261115000100_adult_confirmed.sql.
create or replace function public.story_rooms(p_story uuid)
returns table (kind public.discussion_kind, section_number int, unlocked boolean, adult_only boolean, readers bigint, comments bigint)
language sql stable security definer set search_path = public
as $$
  with story as (
    select s.* from public.stories s where s.id = p_story and (not s.is_hidden or public.is_admin())
      and (not s.is_locked or public.sees_locked_fic(s.id, s.created_by))
  ), rooms as (
    select 'chapter'::public.discussion_kind as kind, n as section_number
      from story, generate_series(1, coalesce(public.section_count(story), 0)) as n
    union all
    select 'epilogue'::public.discussion_kind, null::int from story
  ), entries as (
    -- Counted only where can_access_section would let them in: "Finished" opens every chapter
    -- and The Epilogue only once the story is no longer ongoing.
    select le.progress_section, le.status = 'finished' and story.status is distinct from 'ongoing' as done
    from public.library_entries le, story
    where le.story_id = p_story and le.status in ('currently_reading', 'finished', 'dnf', 'on_hold')
  ), access as (
    select r.kind, r.section_number,
      public.user_reached_section(auth.uid(), p_story, r.kind, r.section_number) as unlocked,
      not public.is_admin() and public.user_needs_adult(auth.uid(), p_story) as adult_only
    from rooms r
  )
  select
    a.kind,
    a.section_number,
    a.unlocked,
    a.adult_only,
    case when a.kind = 'epilogue'
      then (select count(*) from entries e where e.done)
      else (select count(*) from entries e where e.done or e.progress_section >= a.section_number)
    end,
    case when a.unlocked and not a.adult_only then (
      select count(*)
      from public.discussions d
      join public.comments c on c.discussion_id = d.id
      where d.story_id = p_story and d.kind = a.kind and d.section_number is not distinct from a.section_number
        and c.deleted_at is null and not c.is_hidden
        and not exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = c.author_id)
    ) end
  from access a
  order by a.kind = 'epilogue', a.section_number
$$;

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

-- As in 20261231100100_read_together.sql.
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
        and c.group_id is null -- a reading group's comments are only for its members
        and not exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = c.author_id)
    ) end
  from access a
  order by a.kind = 'epilogue', a.section_number
$$;

-- ---------------------------------------------------------------------------
-- Friends and reading groups: a locked fic only for those who added it themselves
-- ---------------------------------------------------------------------------

-- As in 20261230000000_friends.sql. A friend who shares their fics doesn't show their locked ones to a reader who
-- hasn't added them; the counts under goals stay whole (a number names no fic).
create or replace function public.friend_profile(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
  sh record;
  yr int := extract(year from now())::int;
  kinds public.story_kind[];
  result jsonb;
begin
  if auth.uid() is null or not public.are_friends(auth.uid(), p_user) then
    raise exception 'friends only' using errcode = '42501';
  end if;
  select * into p from public.profiles where id = p_user;
  select coalesce(s.books, true) as books, coalesce(s.fics, false) as fics, coalesce(s.goals, true) as goals
    into sh
    from (select p_user as uid) u left join public.friend_sharing s on s.user_id = u.uid;
  kinds := array_remove(array[case when sh.books then 'book'::public.story_kind end,
                              case when sh.fics then 'fanfic'::public.story_kind end], null);

  result := jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'display_name', p.display_name,
    'reads_books', p.reads_books,
    'reads_fanfic', p.reads_fanfic,
    'shares', jsonb_build_object('books', sh.books, 'fics', sh.fics, 'goals', sh.goals),
    'reading', coalesce((
      select jsonb_agg(x.e order by x.n) from (
        select row_number() over (order by le.updated_at desc) as n, jsonb_build_object(
          'story_id', s.id, 'status', le.status, 'is_favourite', false,
          'progress_section', le.progress_section, 'progress_page', le.progress_page, 'listened', le.listened, 'updated_at', le.updated_at,
          'story', jsonb_build_object('id', s.id, 'kind', s.kind, 'title', s.title, 'author_name', s.author_name,
            'fandoms', s.fandoms, 'ships', s.ships, 'has_chapters', s.has_chapters, 'section_label', s.section_label,
            'published_sections', s.published_sections, 'total_sections', s.total_sections, 'page_count', s.page_count,
            'status', s.status, 'source_url', s.source_url, 'cover_url', s.cover_url)) as e
          from public.library_entries le join public.stories s on s.id = le.story_id
         where le.user_id = p_user and le.status in ('currently_reading', 'on_hold')
           and s.kind = any (kinds) and not s.is_hidden
           and (not s.is_locked or public.sees_locked_fic(s.id, s.created_by))
         order by n limit 50) x), '[]'::jsonb),
    'finished', coalesce((
      select jsonb_agg(y.f order by y.n) from (
        select row_number() over (order by last_on desc nulls last, coalesce(le.finished_at, le.updated_at) desc) as n,
               jsonb_build_object(
                 'story', jsonb_build_object('id', s.id, 'kind', s.kind, 'title', s.title, 'author_name', s.author_name,
                   'cover_url', s.cover_url),
                 'finished_on', last_on,
                 'rating', case when s.kind = 'book' then (select ra.rating from public.ratings ra where ra.user_id = p_user and ra.story_id = s.id) end) as f
          from public.library_entries le
          join public.stories s on s.id = le.story_id
          cross join lateral (select max(r.finished_on) as last_on from public.readings r
                               where r.user_id = p_user and r.story_id = s.id) lr
         where le.user_id = p_user and le.status = 'finished'
           and s.kind = any (kinds) and not s.is_hidden
           and (not s.is_locked or public.sees_locked_fic(s.id, s.created_by))
         order by n limit 50) y), '[]'::jsonb),
    'goals', case when sh.goals then (
      select jsonb_build_object(
        'year', yr,
        'books_goal', case when sh.books then g.books end,
        'fics_goal', case when sh.fics then g.fics end,
        'books_done', case when sh.books then (
          select count(*) from public.readings r join public.stories s on s.id = r.story_id
           where r.user_id = p_user and s.kind = 'book' and extract(year from r.finished_on) = yr) end,
        'fics_done', case when sh.fics then (
          select count(*) from public.readings r join public.stories s on s.id = r.story_id
           where r.user_id = p_user and s.kind = 'fanfic' and extract(year from r.finished_on) = yr) end)
        from (select 1) one left join public.reading_goals g on g.user_id = p_user and g.year = yr) end
  );
  return result;
end $$;

-- The rest as in 20261231100100_read_together.sql. Joining puts the story on your shelf, and the shelf opens a locked
-- fic, so a group is no way in: until you add the fic with its AO3 link, its groups, invites and links answer as if
-- they didn't exist. The member who invited you isn't told, or they'd learn what is (not) in your library.
create or replace function public.group_rooms(p_group uuid)
returns table (kind public.discussion_kind, section_number int, unlocked boolean, adult_only boolean, readers bigint, comments bigint)
language sql stable security definer set search_path = public
as $$
  with grp as (
    select g.story_id from public.reading_groups g where g.id = p_group and public.is_group_member(p_group, auth.uid())
  ), story as (
    select s.* from public.stories s join grp on grp.story_id = s.id where (not s.is_hidden or public.is_admin())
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
    join public.reading_group_members m on m.group_id = p_group
    where le.story_id = story.id and le.user_id = m.user_id and le.status in ('currently_reading', 'finished', 'dnf', 'on_hold')
  ), access as (
    select r.kind, r.section_number,
      public.user_reached_section(auth.uid(), (select story_id from grp), r.kind, r.section_number) as unlocked,
      not public.is_admin() and public.user_needs_adult(auth.uid(), (select story_id from grp)) as adult_only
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
      where d.story_id = (select story_id from grp) and d.kind = a.kind and d.section_number is not distinct from a.section_number
        and c.deleted_at is null and not c.is_hidden
        and c.group_id = p_group
        and not exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = c.author_id)
    ) end
  from access a
  order by a.kind = 'epilogue', a.section_number
$$;

create or replace function public.start_reading_group(p_story uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  g uuid;
begin
  if not public.is_active_user() then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not exists (select 1 from public.stories s where s.id = p_story and not s.is_hidden
                   and (not s.is_locked or public.sees_locked_fic(s.id, s.created_by))) then
    raise exception 'no such story' using errcode = 'P0002';
  end if;
  if (select count(*) from public.reading_groups where created_by = auth.uid()) >= 30 then
    raise exception 'too many groups' using errcode = '54000';
  end if;
  insert into public.reading_groups (story_id, created_by) values (p_story, auth.uid()) returning id into g;
  insert into public.reading_group_members (group_id, user_id) values (g, auth.uid());
  return g;
end $$;

create or replace function public.join_group_as_me(p_group uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  st uuid;
begin
  select story_id into st from public.reading_groups where id = p_group;
  if not public.may_shelve(st) then
    raise exception 'no such group' using errcode = 'P0002';
  end if;
  insert into public.reading_group_members (group_id, user_id) values (p_group, auth.uid()) on conflict do nothing;
  delete from public.reading_group_invites where group_id = p_group and user_id = auth.uid();
  insert into public.library_entries (user_id, story_id, status) values (auth.uid(), st, 'currently_reading')
    on conflict do nothing;
end $$;

create or replace function public.group_info(p_group uuid, p_token text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  rel text;
  g public.reading_groups;
begin
  select * into g from public.reading_groups where id = p_group;
  if g.id is null or auth.uid() is null or not public.may_shelve(g.story_id) then
    raise exception 'no such group' using errcode = 'P0002';
  end if;
  rel := case
    when public.is_group_member(p_group, auth.uid()) then 'member'
    when exists (select 1 from public.reading_group_invites where group_id = p_group and user_id = auth.uid()) then 'invited'
    when p_token is not null and g.invite_token = lower(p_token) then 'link'
  end;
  if rel is null then
    raise exception 'no such group' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'id', g.id,
    'relation', rel,
    'size', public.group_size(p_group),
    'story', (select jsonb_build_object('id', s.id, 'kind', s.kind, 'title', s.title, 'author_name', s.author_name,
                'cover_url', s.cover_url, 'section_label', s.section_label, 'is_locked', s.is_locked)
                from public.stories s where s.id = g.story_id),
    'invited_by', (select jsonb_build_object('username', p.username, 'display_name', p.display_name)
                     from public.reading_group_invites i join public.profiles p on p.id = i.invited_by
                    where i.group_id = p_group and i.user_id = auth.uid()),
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'display_name', p.display_name) order by m.joined_at)
                  from public.reading_group_members m join public.profiles p on p.id = m.user_id where m.group_id = p_group), '[]'::jsonb),
    'invited', case when rel = 'member' then coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'display_name', p.display_name))
                  from public.reading_group_invites i join public.profiles p on p.id = i.user_id where i.group_id = p_group), '[]'::jsonb)
               else '[]'::jsonb end
  );
end $$;

create or replace function public.my_reading_groups(p_story uuid default null)
returns table (id uuid, story_id uuid, story_title text, relation text, members text[], created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select g.id, g.story_id, s.title,
         case when m.user_id is not null then 'member' else 'invited' end,
         array(select coalesce(nullif(trim(p.display_name), ''), p.username)
                 from public.reading_group_members mm join public.profiles p on p.id = mm.user_id
                where mm.group_id = g.id and mm.user_id <> auth.uid() order by mm.joined_at),
         g.created_at
    from public.reading_groups g
    join public.stories s on s.id = g.story_id and not s.is_hidden
     and (not s.is_locked or public.sees_locked_fic(s.id, s.created_by))
    left join public.reading_group_members m on m.group_id = g.id and m.user_id = auth.uid()
    left join public.reading_group_invites i on i.group_id = g.id and i.user_id = auth.uid()
   where (m.user_id is not null or i.user_id is not null)
     and (p_story is null or g.story_id = p_story)
   order by g.created_at desc
$$;

create or replace function public.my_notifications_v2(p_limit int default 50, p_types public.notification_type[] default null)
returns table (
  id uuid, type public.notification_type, created_at timestamptz, read_at timestamptz,
  actor_username text, story_id uuid, story_title text, story_kind public.story_kind,
  room_kind public.discussion_kind, section_number int, comment_id uuid,
  content_kind text, reason public.report_reason, outcome public.report_status,
  suspension_reason text, group_id uuid
)
language sql stable security definer set search_path = public as $$
  select n.id, n.type, n.created_at, n.read_at, a.username, s.id, s.title, s.kind, d.kind, d.section_number, n.comment_id,
         n.content_kind, n.reason, n.outcome, x.reason, coalesce(n.group_id, c.group_id)
  from public.notifications n
  left join public.discussions d on d.id = n.discussion_id
  left join public.stories s on s.id = coalesce(n.story_id, d.story_id)
  left join public.profiles a on a.id = n.actor_id
  left join public.comments c on c.id = n.comment_id
  left join public.suspensions x on x.id = n.suspension_id
  where n.user_id = auth.uid()
    and (p_types is null or n.type = any (p_types))
    and (
      n.type::text in ('content_hidden', 'report_resolved', 'account_suspended', 'account_restored')
      or (n.type::text = 'story_completed' and s.id is not null and not s.is_hidden and s.status = 'completed'
          and (not s.is_locked or public.sees_locked_fic(s.id, s.created_by)))
      or (n.type::text = 'group_invite' and s.id is not null and not s.is_hidden
          and (not s.is_locked or public.sees_locked_fic(s.id, s.created_by))
          and exists (select 1 from public.reading_group_invites i where i.group_id = n.group_id and i.user_id = auth.uid())
          and not exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = n.actor_id))
      or (
        d.id is not null
        and not exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = n.actor_id)
        -- nothing about a comment that was deleted or hidden by moderators
        and (n.comment_id is null or (c.deleted_at is null and not c.is_hidden))
        and (c.group_id is null or public.is_group_member(c.group_id, auth.uid()))
        and public.can_access_section(d.story_id, d.kind, d.section_number)
      )
    )
  order by n.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;

-- Runs for the invited reader, who isn't the one signed in.
create or replace function public.group_invite_push_messages(p_notification uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'to', t.token,
      'title', 'Livami',
      'body', format(case when t.language = 'bg' then '%s те кани да четете заедно %s' else '%s invites you to read %s together' end,
                     coalesce(a.username, '…'), s.title),
      'sound', 'default',
      'data', jsonb_build_object('url', '/group/' || n.group_id)
    )), '[]'::jsonb)
  from public.notifications n
  join public.stories s on s.id = n.story_id and not s.is_hidden
    and (not s.is_locked or s.created_by = n.user_id
         or exists (select 1 from public.library_entries le where le.story_id = s.id and le.user_id = n.user_id))
  left join public.profiles a on a.id = n.actor_id
  join public.push_tokens t on t.user_id = n.user_id
  where n.id = p_notification and n.type::text = 'group_invite'
$$;

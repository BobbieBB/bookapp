-- Read together (PO, 30 Dec 2026). docs/DECISIONS.md, "Read together".
--
-- A reading group is up to 10 readers of one story (one edition) with their own chapter discussions. Its comments live
-- in the story's usual rooms but carry the group's id: only members read or write them, and the same spoiler wall
-- applies (a chapter's group comments open when you reach that chapter, like the public ones). Public room counts,
-- "N new comments" hints and notifications leave other groups' comments out.
--
-- Joining: a member invites a friend (they accept or decline), or shares the group's link (opening it and tapping
-- Join is the yes). Accepting adds the story to your library if it isn't there. When the last member leaves, the group
-- and its comments are deleted.
-- Notifications: group_invite (to the invited friend, with a push) and group_comment (to the other members who can
-- open that chapter, pushed and bundled like replies).

create table public.reading_groups (
  id           uuid primary key default gen_random_uuid(),
  story_id     uuid not null references public.stories (id) on delete cascade,
  created_by   uuid references public.profiles (id) on delete set null,
  invite_token text unique check (invite_token ~ '^[a-z0-9]{16}$'),
  created_at   timestamptz not null default now()
);
create index reading_groups_story on public.reading_groups (story_id);

create table public.reading_group_members (
  group_id  uuid not null references public.reading_groups (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index reading_group_members_user on public.reading_group_members (user_id);

create table public.reading_group_invites (
  group_id   uuid not null references public.reading_groups (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index reading_group_invites_user on public.reading_group_invites (user_id);

alter table public.reading_groups enable row level security;
alter table public.reading_group_members enable row level security;
alter table public.reading_group_invites enable row level security;
revoke all on public.reading_groups, public.reading_group_members, public.reading_group_invites from anon, authenticated;
-- Read through the functions below; nothing is written directly.

create or replace function public.is_group_member(p_group uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.reading_group_members where group_id = p_group and user_id = p_user)
$$;

-- For row policies, which run as the reader: only "am I in this group?".
create or replace function public.is_my_group(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_group_member(p_group, auth.uid())
$$;

-- When the last member leaves (or deletes their account), the group goes, with its comments.
create or replace function public.reading_group_members_after_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.reading_group_members where group_id = old.group_id) then
    delete from public.reading_groups where id = old.group_id;
  end if;
  return null;
end $$;
create trigger reading_group_members_after_delete after delete on public.reading_group_members
  for each row execute function public.reading_group_members_after_delete();

-- ---------------------------------------------------------------------------
-- Comments of a group
-- ---------------------------------------------------------------------------
alter table public.comments add column group_id uuid references public.reading_groups (id) on delete cascade;
create index comments_group on public.comments (group_id, discussion_id) where group_id is not null;

-- A group comment belongs to that group's story, a reply stays in its thread's group, and the group never changes.
create or replace function public.comments_group_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  parent_group uuid;
begin
  if tg_op = 'UPDATE' then
    new.group_id := old.group_id;
    return new;
  end if;
  if new.parent_id is not null then
    select group_id into parent_group from public.comments where id = new.parent_id;
    if parent_group is distinct from new.group_id then
      raise exception 'a reply stays in its thread' using errcode = '22023';
    end if;
  end if;
  if new.group_id is not null and not exists (
    select 1 from public.reading_groups g join public.discussions d on d.story_id = g.story_id
     where g.id = new.group_id and d.id = new.discussion_id
  ) then
    raise exception 'not this group''s story' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger comments_group_guard before insert or update on public.comments
  for each row execute function public.comments_group_guard();

drop policy comments_read on public.comments;
create policy comments_read on public.comments for select to authenticated
  using (
    public.can_access_discussion(discussion_id)
    and (group_id is null or public.is_admin() or public.is_my_group(group_id))
    and (author_id = auth.uid() or public.is_admin() or (
      not is_hidden
      and not exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = comments.author_id)
    ))
  );
drop policy comments_insert on public.comments;
create policy comments_insert on public.comments for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.is_active_user()
    and public.can_access_discussion(discussion_id)
    and (group_id is null or public.is_my_group(group_id))
    and (parent_id is null or not public.is_blocked_between(public.comment_author_of(parent_id), auth.uid()))
  );

-- Replies to a group comment notify only a reader still in the group.
create or replace function public.comments_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  parent_author uuid;
begin
  -- writing in a discussion follows it
  insert into public.discussion_follows (user_id, discussion_id)
  values (new.author_id, new.discussion_id)
  on conflict (user_id, discussion_id) do update set last_read_at = now();

  if new.parent_id is not null then
    select author_id into parent_author from public.comments where id = new.parent_id;
    if parent_author is not null
       and parent_author <> new.author_id
       and not public.is_blocked_between(parent_author, new.author_id)
       and (new.group_id is null or public.is_group_member(new.group_id, parent_author))
       and not exists (
         select 1 from public.discussion_follows f
         where f.user_id = parent_author and f.discussion_id = new.discussion_id and f.muted
       ) then
      insert into public.notifications (user_id, type, actor_id, discussion_id, comment_id)
      values (parent_author, 'reply', new.author_id, new.discussion_id, new.id);
    end if;
  end if;
  return new;
end $$;

-- @mentions in a group comment reach only its members.
create or replace function public.comments_notify_mentions()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  d public.discussions;
  parent_author uuid;
begin
  select * into d from public.discussions where id = new.discussion_id;
  if new.parent_id is not null then
    select author_id into parent_author from public.comments where id = new.parent_id;
  end if;

  insert into public.notifications (user_id, type, actor_id, discussion_id, comment_id)
  select p.id, 'mention', new.author_id, new.discussion_id, new.id
  from (
    select distinct lower(m[1]) as name
    from regexp_matches(new.body, '@([A-Za-z0-9_]{3,30})', 'g') as m
    limit 10
  ) mentioned
  join public.profiles p on lower(p.username) = mentioned.name
  where p.id <> new.author_id
    and p.id is distinct from parent_author
    and not public.is_blocked_between(p.id, new.author_id)
    and (new.group_id is null or public.is_group_member(new.group_id, p.id))
    and not exists (
      select 1 from public.discussion_follows f where f.user_id = p.id and f.discussion_id = new.discussion_id and f.muted
    )
    and public.user_can_access_section(p.id, d.story_id, d.kind, d.section_number);
  return new;
end $$;

-- A new group comment tells the other members who can open that chapter (not those already told by a reply or a
-- mention, nor anyone who muted the room or blocked the writer).
create or replace function public.comments_notify_group()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  d public.discussions;
begin
  if new.group_id is null then
    return new;
  end if;
  select * into d from public.discussions where id = new.discussion_id;
  insert into public.notifications (user_id, type, actor_id, discussion_id, comment_id)
  select m.user_id, 'group_comment', new.author_id, new.discussion_id, new.id
    from public.reading_group_members m
   where m.group_id = new.group_id
     and m.user_id <> new.author_id
     and not public.is_blocked_between(m.user_id, new.author_id)
     and not exists (select 1 from public.notifications n where n.comment_id = new.id and n.user_id = m.user_id)
     and not exists (select 1 from public.discussion_follows f
                      where f.user_id = m.user_id and f.discussion_id = new.discussion_id and f.muted)
     and public.user_can_access_section(m.user_id, d.story_id, d.kind, d.section_number);
  return new;
end $$;
-- After the reply and mention triggers (names sort after them), so nobody is told twice.
create trigger comments_tell_group after insert on public.comments
  for each row execute function public.comments_notify_group();

-- "N new comments" on Home: public comments and your own groups' only.
create or replace function public.continue_reading_hints()
returns table (story_id uuid, section_number int, new_comments bigint)
language sql stable security definer set search_path = public as $$
  select le.story_id, le.progress_section, count(c.id)
  from public.library_entries le
  join public.stories s on s.id = le.story_id and not s.is_hidden
  left join public.discussions d on d.story_id = le.story_id and d.kind = 'chapter' and d.section_number = le.progress_section
  left join public.discussion_follows f on f.discussion_id = d.id and f.user_id = le.user_id
  left join public.comments c on c.discussion_id = d.id
    and c.created_at > coalesce(f.last_read_at, '-infinity'::timestamptz)
    and c.author_id is distinct from le.user_id and c.deleted_at is null and not c.is_hidden
    and (c.group_id is null or public.is_group_member(c.group_id, le.user_id))
    and not exists (select 1 from public.blocks b where b.blocker_id = le.user_id and b.blocked_id = c.author_id)
  where le.user_id = auth.uid() and le.status = 'currently_reading' and le.progress_section >= 1
  group by le.story_id, le.progress_section
$$;

create or replace function public.story_rooms(p_story uuid)
returns table (kind public.discussion_kind, section_number int, unlocked boolean, adult_only boolean, readers bigint, comments bigint)
language sql stable security definer set search_path = public
as $$
  with story as (
    select s.* from public.stories s where s.id = p_story and (not s.is_hidden or public.is_admin())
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

-- A reading group's rooms: the same list, with the group's readers and the group's comments.
create or replace function public.group_rooms(p_group uuid)
returns table (kind public.discussion_kind, section_number int, unlocked boolean, adult_only boolean, readers bigint, comments bigint)
language sql stable security definer set search_path = public
as $$
  with grp as (
    select g.story_id from public.reading_groups g where g.id = p_group and public.is_group_member(p_group, auth.uid())
  ), story as (
    select s.* from public.stories s join grp on grp.story_id = s.id where not s.is_hidden or public.is_admin()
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
revoke execute on function public.group_rooms(uuid) from public, anon;
grant execute on function public.group_rooms(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Groups: start, invite, answer, join by link, leave
-- ---------------------------------------------------------------------------
create or replace function public.group_size(p_group uuid)
returns int language sql stable security definer set search_path = public as $$
  select ((select count(*) from public.reading_group_members where group_id = p_group)
        + (select count(*) from public.reading_group_invites where group_id = p_group))::int
$$;

-- Start a group for a story you can see; you are its first member. At most 30 groups you started still exist.
create or replace function public.start_reading_group(p_story uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  g uuid;
begin
  if not public.is_active_user() then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not exists (select 1 from public.stories where id = p_story and not is_hidden) then
    raise exception 'no such story' using errcode = 'P0002';
  end if;
  if (select count(*) from public.reading_groups where created_by = auth.uid()) >= 30 then
    raise exception 'too many groups' using errcode = '54000';
  end if;
  insert into public.reading_groups (story_id, created_by) values (p_story, auth.uid()) returning id into g;
  insert into public.reading_group_members (group_id, user_id) values (g, auth.uid());
  return g;
end $$;

-- Invite a friend. Members only; at most 10 readers counting open invites.
create or replace function public.invite_to_group(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  st uuid;
begin
  if not public.is_active_user() or not public.is_group_member(p_group, auth.uid()) then
    raise exception 'members only' using errcode = '42501';
  end if;
  if not public.are_friends(auth.uid(), p_user) then
    raise exception 'friends only' using errcode = '42501';
  end if;
  if public.is_group_member(p_group, p_user) or exists (select 1 from public.reading_group_invites where group_id = p_group and user_id = p_user) then
    return;
  end if;
  if public.group_size(p_group) >= 10 then
    raise exception 'the group is full' using errcode = '54000';
  end if;
  select story_id into st from public.reading_groups where id = p_group;
  insert into public.reading_group_invites (group_id, user_id, invited_by) values (p_group, p_user, auth.uid());
  insert into public.notifications (user_id, type, actor_id, story_id, group_id)
  values (p_user, 'group_invite', auth.uid(), st, p_group);
end $$;

-- Joining puts the story in your library (currently reading) if it isn't there yet.
create or replace function public.join_group_as_me(p_group uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  st uuid;
begin
  select story_id into st from public.reading_groups where id = p_group;
  insert into public.reading_group_members (group_id, user_id) values (p_group, auth.uid()) on conflict do nothing;
  delete from public.reading_group_invites where group_id = p_group and user_id = auth.uid();
  insert into public.library_entries (user_id, story_id, status) values (auth.uid(), st, 'currently_reading')
    on conflict do nothing;
end $$;
revoke execute on function public.join_group_as_me(uuid) from public, anon, authenticated;

create or replace function public.answer_group_invite(p_group uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_active_user() then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not exists (select 1 from public.reading_group_invites where group_id = p_group and user_id = auth.uid()) then
    raise exception 'no such invite' using errcode = 'P0002';
  end if;
  if p_accept then
    perform public.join_group_as_me(p_group);
  else
    delete from public.reading_group_invites where group_id = p_group and user_id = auth.uid();
  end if;
end $$;

-- The group's link, made the first time a member asks for it.
create or replace function public.group_invite_token(p_group uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  tok text;
begin
  if not public.is_group_member(p_group, auth.uid()) then
    raise exception 'members only' using errcode = '42501';
  end if;
  select invite_token into tok from public.reading_groups where id = p_group;
  if tok is null then
    tok := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
    update public.reading_groups set invite_token = tok where id = p_group;
  end if;
  return tok;
end $$;

create or replace function public.group_id_for_token(p_token text)
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.reading_groups where invite_token = lower(p_token) and auth.uid() is not null
$$;

-- Join through the link: anyone signed in, if the group has room and nobody in it blocked you (or you them).
create or replace function public.join_group_by_token(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  g uuid;
begin
  if not public.is_active_user() then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select id into g from public.reading_groups where invite_token = lower(p_token);
  if g is null then
    raise exception 'no such group' using errcode = 'P0002';
  end if;
  if public.is_group_member(g, auth.uid()) then
    return g;
  end if;
  if exists (select 1 from public.reading_group_members m where m.group_id = g and public.is_blocked_between(m.user_id, auth.uid())) then
    raise exception 'no such group' using errcode = 'P0002';
  end if;
  if public.group_size(g) - (select count(*) from public.reading_group_invites where group_id = g and user_id = auth.uid()) >= 10 then
    raise exception 'the group is full' using errcode = '54000';
  end if;
  perform public.join_group_as_me(g);
  return g;
end $$;

create or replace function public.leave_group(p_group uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.reading_group_members where group_id = p_group and user_id = auth.uid();
end $$;

-- A group's page: the story, the members, open invites, and how I relate to it ('member', 'invited' or, through a
-- link, 'link'). Nothing for anyone else.
create or replace function public.group_info(p_group uuid, p_token text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  rel text;
  g public.reading_groups;
begin
  select * into g from public.reading_groups where id = p_group;
  if g.id is null or auth.uid() is null then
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
                'cover_url', s.cover_url, 'section_label', s.section_label)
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

-- My groups and open invites for one story (the story page), or for all stories (p_story null).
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
    left join public.reading_group_members m on m.group_id = g.id and m.user_id = auth.uid()
    left join public.reading_group_invites i on i.group_id = g.id and i.user_id = auth.uid()
   where (m.user_id is not null or i.user_id is not null)
     and (p_story is null or g.story_id = p_story)
   order by g.created_at desc
$$;

-- ---------------------------------------------------------------------------
-- Notifications: the two kinds, listed and pushed
-- ---------------------------------------------------------------------------
alter table public.notifications add column group_id uuid references public.reading_groups (id) on delete cascade;
alter table public.notifications
  drop constraint notifications_place,
  add constraint notifications_place check (
    discussion_id is not null or content_kind is not null or suspension_id is not null
    or (type::text = 'story_completed' and story_id is not null)
    or (type::text = 'group_invite' and group_id is not null)
  ),
  drop constraint notifications_moderation_shape,
  add constraint notifications_moderation_shape check (
    case
      when type::text = 'content_hidden' then content_kind in ('comment', 'review') and reason is not null and outcome is null and actor_id is null and suspension_id is null
      when type::text = 'report_resolved' then content_kind is not null and outcome is not null and actor_id is null and suspension_id is null
      when type::text in ('account_suspended', 'account_restored') then suspension_id is not null and discussion_id is null and story_id is null
        and content_kind is null and reason is null and outcome is null and actor_id is null and comment_id is null
      when type::text = 'story_completed' then story_id is not null and discussion_id is null and content_kind is null
        and reason is null and outcome is null and actor_id is null and comment_id is null and suspension_id is null
      when type::text = 'group_invite' then group_id is not null and story_id is not null and discussion_id is null
        and content_kind is null and comment_id is null and suspension_id is null
      else content_kind is null and discussion_id is not null and suspension_id is null
    end
  );
create index notifications_group_idx on public.notifications (group_id) where group_id is not null;

-- As in 20261119000000, plus: group invites while still open, a group comment's group (to open the group's room),
-- and nothing about another group's comment.
drop function public.my_notifications_v2(int, public.notification_type[]);
create function public.my_notifications_v2(p_limit int default 50, p_types public.notification_type[] default null)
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
      or (n.type::text = 'story_completed' and s.id is not null and not s.is_hidden and s.status = 'completed')
      or (n.type::text = 'group_invite' and s.id is not null and not s.is_hidden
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
revoke execute on function public.my_notifications_v2(int, public.notification_type[]) from public, anon;
grant execute on function public.my_notifications_v2(int, public.notification_type[]) to authenticated;

-- Pushes: group comments like replies (bundled per room), opening the group's room; an invite buzzes at once.
create or replace function public.push_messages(p_notification uuid, p_count int default 1)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'to', t.token,
      'title', 'Livami',
      'body', format(
        case
          when p_count > 1 and n.type::text = 'reply' and t.language = 'bg' then '%s нови отговора в %s · %s'
          when p_count > 1 and n.type::text = 'reply' then '%s new replies in %s · %s'
          when p_count > 1 and n.type::text = 'group_comment' and t.language = 'bg' then '%s нови коментара в групата ви · %s · %s'
          when p_count > 1 and n.type::text = 'group_comment' then '%s new comments in your reading group · %s · %s'
          when p_count > 1 and t.language = 'bg' then '%s нови споменавания в %s · %s'
          when p_count > 1 then '%s new mentions in %s · %s'
          when n.type::text = 'reply' and t.language = 'bg' then '%s ти отговори в %s · %s'
          when n.type::text = 'reply' then '%s replied to you in %s · %s'
          when n.type::text = 'group_comment' and t.language = 'bg' then '%s писа в групата ви · %s · %s'
          when n.type::text = 'group_comment' then '%s wrote in your reading group · %s · %s'
          when t.language = 'bg' then '%s те спомена в %s · %s'
          else '%s mentioned you in %s · %s'
        end,
        case when p_count > 1 then p_count::text else coalesce(a.username, '…') end, s.title,
        case
          when d.kind = 'epilogue' and t.language = 'bg' then 'Епилогът'
          when d.kind = 'epilogue' then 'The Epilogue'
          when t.language = 'bg' then 'Глава ' || d.section_number
          else 'Chapter ' || d.section_number
        end),
      'sound', 'default',
      'data', jsonb_build_object('url', '/room/' || s.id || '/' || coalesce(d.section_number::text, 'epilogue')
                                        || case when c.group_id is not null then '?group=' || c.group_id else '' end)
    )), '[]'::jsonb)
  from public.notifications n
  join public.discussions d on d.id = n.discussion_id
  join public.stories s on s.id = d.story_id and not s.is_hidden
  left join public.profiles a on a.id = n.actor_id
  left join public.comments c on c.id = n.comment_id
  join public.push_tokens t on t.user_id = n.user_id
  where n.id = p_notification and n.type::text in ('reply', 'mention', 'group_comment')
    -- only rooms the reader can open now (they may have moved their progress back since)
    and public.user_can_access_section(n.user_id, d.story_id, d.kind, d.section_number)
    and (c.group_id is null or public.is_group_member(c.group_id, n.user_id))
$$;
revoke execute on function public.push_messages(uuid, int) from public, anon, authenticated;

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
  left join public.profiles a on a.id = n.actor_id
  join public.push_tokens t on t.user_id = n.user_id
  where n.id = p_notification and n.type::text = 'group_invite'
$$;
revoke execute on function public.group_invite_push_messages(uuid) from public, anon, authenticated;

create or replace function public.notifications_send_push()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  settings public.push_settings;
begin
  select * into settings from public.push_settings;
  if not coalesce(settings.enabled, false) or to_regproc('net.http_post') is null then
    return new;
  end if;
  if new.type::text = 'group_invite' then
    update public.notifications set pushed_at = now() where id = new.id;
    begin
      perform public.send_push_messages(settings.url, public.group_invite_push_messages(new.id));
    exception when others then
      raise warning 'push for notification % not sent: %', new.id, sqlerrm;
    end;
    return new;
  end if;
  if new.type::text not in ('reply', 'mention', 'group_comment') then
    return new;
  end if;
  -- One at a time per reader, room and kind, so two replies posted together can't both buzz at once.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || new.discussion_id::text || new.type, 0));
  if exists (select 1 from public.notifications n
             where n.user_id = new.user_id and n.discussion_id = new.discussion_id and n.type = new.type and n.id <> new.id
               and (n.pushed_at > now() - interval '10 minutes' or n.pushed_at is null)) then
    return new; -- a recent push, or replies still waiting: this one waits with them
  end if;
  update public.notifications set pushed_at = now() where id = new.id;
  -- A failure to send must never lose the comment.
  begin
    perform public.send_push_messages(settings.url, public.push_messages(new.id));
  exception when others then
    raise warning 'push for notification % not sent: %', new.id, sqlerrm;
  end;
  return new;
end $$;

create or replace function public.send_held_pushes()
returns void language plpgsql security definer set search_path = public as $$
declare
  settings public.push_settings;
  g record;
begin
  select * into settings from public.push_settings;
  update public.notifications set pushed_at = created_at
  where pushed_at is null and type::text in ('reply', 'mention', 'group_comment') and created_at < now() - interval '30 minutes';
  if not coalesce(settings.enabled, false) or to_regproc('net.http_post') is null then
    return;
  end if;
  for g in
    select n.user_id, n.discussion_id, n.type, count(*)::int as held,
           (array_agg(n.id order by n.created_at desc, n.id))[1] as latest
    from public.notifications n
    where n.pushed_at is null and n.type::text in ('reply', 'mention', 'group_comment')
      and not exists (select 1 from public.notifications p
                      where p.user_id = n.user_id and p.discussion_id = n.discussion_id and p.type = n.type
                        and p.pushed_at > now() - interval '10 minutes')
    group by n.user_id, n.discussion_id, n.type
  loop
    update public.notifications set pushed_at = now()
    where user_id = g.user_id and discussion_id = g.discussion_id and type = g.type and pushed_at is null;
    begin
      perform public.send_push_messages(settings.url, public.push_messages(g.latest, g.held));
    exception when others then
      raise warning 'bundled push for notification % not sent: %', g.latest, sqlerrm;
    end;
  end loop;
end $$;
revoke execute on function public.send_held_pushes() from public, anon, authenticated;

revoke execute on function public.is_group_member(uuid, uuid), public.group_size(uuid),
  public.start_reading_group(uuid), public.invite_to_group(uuid, uuid), public.answer_group_invite(uuid, boolean),
  public.group_invite_token(uuid), public.group_id_for_token(text), public.join_group_by_token(text),
  public.leave_group(uuid), public.group_info(uuid, text), public.my_reading_groups(uuid) from public, anon;
grant execute on function public.start_reading_group(uuid), public.invite_to_group(uuid, uuid),
  public.answer_group_invite(uuid, boolean), public.group_invite_token(uuid), public.group_id_for_token(text),
  public.join_group_by_token(text), public.leave_group(uuid), public.group_info(uuid, text),
  public.my_reading_groups(uuid) to authenticated;
revoke execute on function public.is_my_group(uuid) from public, anon;
grant execute on function public.is_my_group(uuid) to authenticated;
revoke execute on function public.comments_group_guard(), public.comments_notify_group(),
  public.reading_group_members_after_delete() from public, anon, authenticated;

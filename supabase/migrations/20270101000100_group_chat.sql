-- A reading group's chat (PO, 1 Jan 2027). docs/DECISIONS.md, "Group chat".
--
-- Beside its chapter rooms, a group gets one room for everyday talk ("who's where", "Thursday?", "that cover!"),
-- open to all its members whatever chapter they're on; the app reminds them the plot belongs in the chapters. It is a
-- discussion of kind 'club' for the story, one per story, whose comments all carry a group's id: only that group's
-- members read or write them, and a 'club' comment without a group is refused, so there is no public chat.

alter table public.discussions drop constraint section_matches_kind,
  add constraint section_matches_kind check (
    (kind = 'chapter' and section_number >= 1) or (kind in ('epilogue', 'club') and section_number is null)
  );
create unique index discussions_club_uniq on public.discussions (story_id) where kind = 'club';

create or replace function public.user_reached_section(p_user uuid, p_story uuid, p_kind public.discussion_kind, p_section int)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.library_entries le
    join public.stories s on s.id = le.story_id
    where le.user_id = p_user
      and le.story_id = p_story
      and not s.is_hidden
      and (
        -- A reading group's chat: any reader with the story in their library; only the group's members can read or
        -- write its comments (row policies), and nothing about the plot belongs there.
        p_kind::text = 'club'
        -- The Epilogue: the whole story is Finished, and the story itself is complete
        or (p_kind = 'epilogue' and le.status = 'finished' and s.status is distinct from 'ongoing')
        -- Chapter N: the reader fully finished chapter N. "Finished" opens every chapter only
        -- for completed stories; on a WIP fic, a new chapter stays locked until it is read.
        or (p_kind = 'chapter' and (
              le.progress_section >= p_section
              or (le.status = 'finished' and s.status is distinct from 'ongoing')
           ))
      )
  )
$$;

create or replace function public.open_discussion(p_story uuid, p_kind public.discussion_kind, p_section int default null)
returns public.discussions
language plpgsql security definer set search_path = public
as $$
declare
  d public.discussions;
  n int;
begin
  if not public.can_access_section(p_story, p_kind, p_section) then
    raise exception 'locked: finish this chapter to join the discussion' using errcode = '42501';
  end if;

  if p_kind = 'chapter' then
    select public.section_count(s) into n from public.stories s where s.id = p_story;
    if p_section is null or p_section < 1 or p_section > coalesce(n, 5000) then
      raise exception 'this story has no chapter %', p_section;
    end if;
  end if;

  if p_kind::text = 'club' then
    select * into d from public.discussions where story_id = p_story and kind::text = 'club';
  elsif p_kind = 'epilogue' then
    select * into d from public.discussions where story_id = p_story and kind = 'epilogue';
  else
    select * into d from public.discussions where story_id = p_story and kind = 'chapter' and section_number = p_section;
  end if;

  if d.id is null then
    if not (public.is_active_user() or public.is_admin()) then
      raise exception 'a suspended reader cannot open a new discussion' using errcode = '42501';
    end if;
    insert into public.discussions (story_id, kind, section_number)
    values (p_story, p_kind, case when p_kind = 'chapter' then p_section end)
    on conflict do nothing
    returning * into d;
    if d.id is null then  -- created concurrently
      return public.open_discussion(p_story, p_kind, p_section);
    end if;
  end if;
  return d;
end $$;

-- A 'club' comment always belongs to a group (added to the guard from 20261231100100).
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
  if new.group_id is null and exists (select 1 from public.discussions where id = new.discussion_id and kind::text = 'club') then
    raise exception 'a group chat is for a group' using errcode = '22023';
  end if;
  if new.group_id is not null and not exists (
    select 1 from public.reading_groups g join public.discussions d on d.story_id = g.story_id
     where g.id = new.group_id and d.id = new.discussion_id
  ) then
    raise exception 'not this group''s story' using errcode = '22023';
  end if;
  return new;
end $$;

-- How many comments the group's chat has, for its row on the group's page. Members only.
create or replace function public.group_chat_count(p_group uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select count(c.id)
    from public.reading_groups g
    join public.discussions d on d.story_id = g.story_id and d.kind::text = 'club'
    join public.comments c on c.discussion_id = d.id and c.group_id = g.id and c.deleted_at is null and not c.is_hidden
   where g.id = p_group and public.is_group_member(p_group, auth.uid())
     and not exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = c.author_id)
$$;
revoke execute on function public.group_chat_count(uuid) from public, anon;
grant execute on function public.group_chat_count(uuid) to authenticated;

-- Pushes name the chat ("the group chat") instead of a chapter, and open it.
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
          when d.kind::text = 'club' and t.language = 'bg' then 'Чатът на групата'
          when d.kind::text = 'club' then 'The group chat'
          when d.kind = 'epilogue' and t.language = 'bg' then 'Епилогът'
          when d.kind = 'epilogue' then 'The Epilogue'
          when t.language = 'bg' then 'Глава ' || d.section_number
          else 'Chapter ' || d.section_number
        end),
      'sound', 'default',
      'data', jsonb_build_object('url', '/room/' || s.id || '/'
                                        || case when d.kind::text = 'club' then 'club'
                                                else coalesce(d.section_number::text, 'epilogue') end
                                        || case when c.group_id is not null then '?group=' || c.group_id else '' end)
    )), '[]'::jsonb)
  from public.notifications n
  join public.discussions d on d.id = n.discussion_id
  join public.stories s on s.id = d.story_id and not s.is_hidden
  left join public.profiles a on a.id = n.actor_id
  left join public.comments c on c.id = n.comment_id
  join public.push_tokens t on t.user_id = n.user_id
  where n.id = p_notification and n.type::text in ('reply', 'mention', 'group_comment')
    and public.user_can_access_section(n.user_id, d.story_id, d.kind, d.section_number)
    and (c.group_id is null or public.is_group_member(c.group_id, n.user_id))
$$;
revoke execute on function public.push_messages(uuid, int) from public, anon, authenticated;

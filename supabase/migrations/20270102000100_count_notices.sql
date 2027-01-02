-- Chapter-count notices (PO, 2 Jan 2027). docs/DECISIONS.md, "Chapter-count notices".
--
-- When a reader says they don't know how many chapters a book has (missing_chapter_counts, 20261231200100), the
-- admins are told at once (count_missing: a notification and a push, "A book needs its chapter count: <title>",
-- opening Moderation), never who asked. When the count is set, everyone who asked is told (count_added: "The
-- chapter count for <title> is in", opening the book), except whoever set it. The daily digest e-mail stays.

alter table public.notifications
  drop constraint notifications_place,
  add constraint notifications_place check (
    discussion_id is not null or content_kind is not null or suspension_id is not null
    or (type::text in ('story_completed', 'count_missing', 'count_added') and story_id is not null)
    or (type::text = 'group_invite' and group_id is not null)
  ),
  drop constraint notifications_moderation_shape,
  add constraint notifications_moderation_shape check (
    case
      when type::text = 'content_hidden' then content_kind in ('comment', 'review') and reason is not null and outcome is null and actor_id is null and suspension_id is null
      when type::text = 'report_resolved' then content_kind is not null and outcome is not null and actor_id is null and suspension_id is null
      when type::text in ('account_suspended', 'account_restored') then suspension_id is not null and discussion_id is null and story_id is null
        and content_kind is null and reason is null and outcome is null and actor_id is null and comment_id is null
      when type::text in ('story_completed', 'count_missing', 'count_added') then story_id is not null and discussion_id is null and content_kind is null
        and reason is null and outcome is null and actor_id is null and comment_id is null and suspension_id is null
      when type::text = 'group_invite' then group_id is not null and story_id is not null and discussion_id is null
        and content_kind is null and comment_id is null and suspension_id is null
      else content_kind is null and discussion_id is not null and suspension_id is null
    end
  );

-- A reader asked: each admin (not the reader, if they're an admin) is told, once while the book waits.
create or replace function public.missing_count_tell_admins()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, type, story_id)
  select p.id, 'count_missing', new.story_id
    from public.profiles p
   where p.is_admin and not p.is_suspended and p.id <> new.requester_id
     and not exists (select 1 from public.notifications n
                      where n.user_id = p.id and n.type::text = 'count_missing' and n.story_id = new.story_id and n.read_at is null);
  return new;
end $$;
create trigger missing_count_tell_admins after insert on public.missing_chapter_counts
  for each row execute function public.missing_count_tell_admins();

-- The count is in: everyone who asked and still has the book is told (not whoever set it).
create or replace function public.count_set_tell_askers()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.total_sections is null and new.total_sections is not null and new.kind = 'book' then
    insert into public.notifications (user_id, type, story_id)
    select m.requester_id, 'count_added', new.id
      from public.missing_chapter_counts m
      join public.library_entries le on le.story_id = m.story_id and le.user_id = m.requester_id
     where m.story_id = new.id and m.requester_id is distinct from auth.uid();
  end if;
  return new;
end $$;
create trigger count_set_tell_askers after update of total_sections on public.stories
  for each row execute function public.count_set_tell_askers();

-- Their pushes: at once, one per notice.
create or replace function public.count_push_messages(p_notification uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'to', t.token,
      'title', 'Livami',
      'body', format(case
                when n.type::text = 'count_missing' and t.language = 'bg' then 'Книга без брой глави: %s'
                when n.type::text = 'count_missing' then 'A book needs its chapter count: %s'
                when t.language = 'bg' then 'Броят глави за %s е добавен. Обсъжданията са отворени 🎉'
                else 'The chapter count for %s is in. Its discussions are open 🎉'
              end, s.title),
      'sound', 'default',
      'data', jsonb_build_object('url', case when n.type::text = 'count_missing' then '/moderation' else '/story/' || s.id end)
    )), '[]'::jsonb)
  from public.notifications n
  join public.stories s on s.id = n.story_id and not s.is_hidden
  join public.push_tokens t on t.user_id = n.user_id
  where n.id = p_notification and n.type::text in ('count_missing', 'count_added')
$$;
revoke execute on function public.count_push_messages(uuid) from public, anon, authenticated;

create or replace function public.notifications_send_push()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  settings public.push_settings;
begin
  select * into settings from public.push_settings;
  if not coalesce(settings.enabled, false) or to_regproc('net.http_post') is null then
    return new;
  end if;
  if new.type::text in ('count_missing', 'count_added') then
    update public.notifications set pushed_at = now() where id = new.id;
    begin
      perform public.send_push_messages(settings.url, public.count_push_messages(new.id));
    exception when others then
      raise warning 'push for notification % not sent: %', new.id, sqlerrm;
    end;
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

-- As in 20261231100100_read_together.sql, plus the two chapter-count notices.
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
      or (n.type::text = 'story_completed' and s.id is not null and not s.is_hidden and s.status = 'completed')
      -- an admin: a book waiting for its count, while it still waits
      or (n.type::text = 'count_missing' and public.is_admin() and s.id is not null and not s.is_hidden and s.total_sections is null)
      -- a reader who asked: the count is in
      or (n.type::text = 'count_added' and s.id is not null and not s.is_hidden)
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
revoke execute on function public.missing_count_tell_admins(), public.count_set_tell_askers() from public, anon, authenticated;

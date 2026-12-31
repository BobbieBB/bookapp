-- Friends (PO, 29 Dec 2026: "friends like in Goodreads"). docs/DECISIONS.md, "Friends".
--
-- A friendship is mutual: one reader asks, the other accepts. Readers find each other by username or through an
-- invite link (livami.app/f/<token>); opening someone's invite link and accepting it makes you friends at once,
-- because sending the link was the inviter's yes.
--
-- What a friend sees is the reader's choice (friend_sharing), and nothing at all without being friends:
--   books (on by default):  what you're reading and how far, what you finished, your book ratings;
--   fics (off by default):  the same for fanfiction (fic ratings stay private to the rater, as always);
--   goals (on by default):  this year's reading goals and how far you got (fics counted only if fics are shared).
-- The library stays private (docs/DECISIONS.md, "Library: private by default"): friends read it only through
-- friend_profile(), which applies these choices. Blocking someone ends the friendship and stops new requests.

create table public.friendships (
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  accepted_at  timestamptz,           -- null while the request waits for an answer
  created_at   timestamptz not null default now(),
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);

-- One row per pair, whoever asked.
create unique index friendships_pair on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_addressee on public.friendships (addressee_id);

alter table public.friendships enable row level security;
create policy friendships_mine on public.friendships for select to authenticated
  using (auth.uid() in (requester_id, addressee_id));
grant select on public.friendships to authenticated;
-- Every change goes through the functions below.

create table public.friend_sharing (
  user_id uuid primary key references public.profiles (id) on delete cascade default auth.uid(),
  books   boolean not null default true,
  fics    boolean not null default false,
  goals   boolean not null default true
);

alter table public.friend_sharing enable row level security;
create policy friend_sharing_own on public.friend_sharing for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.friend_sharing to authenticated;

create table public.friend_invites (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  token      text not null unique check (token ~ '^[a-z0-9]{16}$'),
  created_at timestamptz not null default now()
);

alter table public.friend_invites enable row level security;
create policy friend_invites_own on public.friend_invites for select to authenticated using (user_id = auth.uid());
grant select on public.friend_invites to authenticated;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.friendships
     where least(requester_id, addressee_id) = least(a, b)
       and greatest(requester_id, addressee_id) = greatest(a, b)
       and accepted_at is not null
  )
$$;

-- 'friends', 'sent' (I asked), 'received' (they asked) or 'none'.
create or replace function public.friend_relation(p_other uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when f.accepted_at is not null then 'friends'
                when f.requester_id = auth.uid() then 'sent'
                else 'received' end
      from public.friendships f
     where least(f.requester_id, f.addressee_id) = least(auth.uid(), p_other)
       and greatest(f.requester_id, f.addressee_id) = greatest(auth.uid(), p_other)
  ), 'none')
$$;

-- Blocking ends any friendship or request between the two.
create or replace function public.blocks_end_friendship()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.friendships
   where least(requester_id, addressee_id) = least(new.blocker_id, new.blocked_id)
     and greatest(requester_id, addressee_id) = greatest(new.blocker_id, new.blocked_id);
  return new;
end $$;
create trigger blocks_end_friendship after insert on public.blocks
  for each row execute function public.blocks_end_friendship();

-- Readers by username or name, for "Add a friend". At least 2 characters, at most 20 results, never yourself,
-- suspended readers or anyone blocked either way.
create or replace function public.search_readers(p_query text)
returns table (id uuid, username text, display_name text, relation text)
language plpgsql stable security definer set search_path = public as $$
declare
  q text := lower(trim(coalesce(p_query, '')));
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if char_length(q) < 2 then
    return;
  end if;
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
    select p.id, p.username, p.display_name, public.friend_relation(p.id)
      from public.profiles p
     where p.id <> auth.uid()
       and not p.is_suspended
       and not public.is_blocked_between(auth.uid(), p.id)
       and (lower(p.username) like q || '%' or lower(coalesce(p.display_name, '')) like '%' || q || '%')
     order by (lower(p.username) = q) desc, (lower(p.username) like q || '%') desc, p.username
     limit 20;
end $$;

-- Ask someone to be friends. If they already asked you, this accepts. Returns the relation afterwards.
create or replace function public.send_friend_request(p_user uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  rel text;
begin
  if not public.is_active_user() then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if p_user is null or p_user = auth.uid() then
    raise exception 'not yourself' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_user and not is_suspended)
     or public.is_blocked_between(auth.uid(), p_user) then
    raise exception 'no such reader' using errcode = 'P0002';
  end if;
  rel := public.friend_relation(p_user);
  if rel = 'received' then
    update public.friendships set accepted_at = now()
     where requester_id = p_user and addressee_id = auth.uid();
    return 'friends';
  elsif rel <> 'none' then
    return rel;
  end if;
  if (select count(*) from public.friendships where requester_id = auth.uid() and accepted_at is null) >= 50 then
    raise exception 'too many open requests' using errcode = '54000';
  end if;
  insert into public.friendships (requester_id, addressee_id) values (auth.uid(), p_user);
  return 'sent';
end $$;

-- Accept or decline a request someone sent you.
create or replace function public.answer_friend_request(p_user uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_active_user() then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if p_accept then
    update public.friendships set accepted_at = now()
     where requester_id = p_user and addressee_id = auth.uid() and accepted_at is null;
  else
    delete from public.friendships
     where requester_id = p_user and addressee_id = auth.uid() and accepted_at is null;
  end if;
end $$;

-- Unfriend, or take back a request you sent.
create or replace function public.remove_friend(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  delete from public.friendships
   where least(requester_id, addressee_id) = least(auth.uid(), p_user)
     and greatest(requester_id, addressee_id) = greatest(auth.uid(), p_user)
     and (accepted_at is not null or requester_id = auth.uid());
end $$;

-- Friends and open requests, newest first.
create or replace function public.my_friends()
returns table (id uuid, username text, display_name text, relation text, since timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.display_name,
         case when f.accepted_at is not null then 'friends'
              when f.requester_id = auth.uid() then 'sent' else 'received' end,
         coalesce(f.accepted_at, f.created_at)
    from public.friendships f
    join public.profiles p on p.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
   where auth.uid() in (f.requester_id, f.addressee_id)
   order by coalesce(f.accepted_at, f.created_at) desc
$$;

-- What I share with friends; the defaults until I change them.
create or replace function public.my_friend_sharing()
returns table (books boolean, fics boolean, goals boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(s.books, true), coalesce(s.fics, false), coalesce(s.goals, true)
    from (select auth.uid() as uid) me
    left join public.friend_sharing s on s.user_id = me.uid
   where me.uid is not null
$$;

-- My invite link's token, made the first time it is asked for.
create or replace function public.my_invite_token()
returns text language plpgsql security definer set search_path = public as $$
declare
  tok text;
begin
  if not public.is_active_user() then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select token into tok from public.friend_invites where user_id = auth.uid();
  if tok is null then
    tok := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
    insert into public.friend_invites (user_id, token) values (auth.uid(), tok)
      on conflict (user_id) do update set token = excluded.token;
  end if;
  return tok;
end $$;

-- A new link; the old one stops working.
create or replace function public.reset_invite_token()
returns text language plpgsql security definer set search_path = public as $$
begin
  delete from public.friend_invites where user_id = auth.uid();
  return public.my_invite_token();
end $$;

-- Who sent this invite link, for the screen that opens it. Nothing for an unknown link, your own, or a blocked reader.
create or replace function public.invite_info(p_token text)
returns table (id uuid, username text, display_name text, relation text, own boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.display_name, public.friend_relation(p.id), p.id = auth.uid()
    from public.friend_invites i
    join public.profiles p on p.id = i.user_id
   where auth.uid() is not null
     and i.token = lower(p_token)
     and not p.is_suspended
     and not public.is_blocked_between(auth.uid(), p.id)
$$;

-- Accept an invite link: friends at once (sending the link was the inviter's yes).
create or replace function public.accept_invite(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  inviter uuid;
begin
  if not public.is_active_user() then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select i.user_id into inviter
    from public.friend_invites i join public.profiles p on p.id = i.user_id
   where i.token = lower(p_token) and not p.is_suspended;
  if inviter is null or inviter = auth.uid() or public.is_blocked_between(auth.uid(), inviter) then
    raise exception 'no such invite' using errcode = 'P0002';
  end if;
  if public.friend_relation(inviter) = 'none' then
    insert into public.friendships (requester_id, addressee_id, accepted_at) values (inviter, auth.uid(), now());
  else
    update public.friendships set accepted_at = coalesce(accepted_at, now())
     where least(requester_id, addressee_id) = least(auth.uid(), inviter)
       and greatest(requester_id, addressee_id) = greatest(auth.uid(), inviter);
  end if;
  return inviter;
end $$;

-- A friend's page: what they chose to share, and only to friends. Hidden stories never appear.
-- reading: currently reading or on hold, with progress; finished: the last 50 readings with a date or finished
-- entries, newest first, with the book rating; goals: this year's goals and finished counts.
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

revoke execute on function public.are_friends(uuid, uuid), public.friend_relation(uuid), public.search_readers(text),
  public.send_friend_request(uuid), public.answer_friend_request(uuid, boolean), public.remove_friend(uuid),
  public.my_friends(), public.my_friend_sharing(), public.my_invite_token(), public.reset_invite_token(),
  public.invite_info(text), public.accept_invite(text), public.friend_profile(uuid) from public, anon;
grant execute on function public.friend_relation(uuid), public.search_readers(text),
  public.send_friend_request(uuid), public.answer_friend_request(uuid, boolean), public.remove_friend(uuid),
  public.my_friends(), public.my_friend_sharing(), public.my_invite_token(), public.reset_invite_token(),
  public.invite_info(text), public.accept_invite(text), public.friend_profile(uuid) to authenticated;
revoke execute on function public.blocks_end_friendship() from public, anon, authenticated;

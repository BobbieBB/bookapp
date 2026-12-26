-- Biblioman as a source for Bulgarian editions (PO, 20 Dec 2026). Biblioman (biblioman.chitanka.info) gave us
-- permission on 9 Dec and asked, on 20 Dec, that we: keep to 3 requests per 10 seconds, keep covers on our side so we
-- don't load their server, and credit "Данни: Библиоман" with a link to the edition (docs/DECISIONS.md, "Biblioman").
--
-- The app asks our biblioman Edge Function, never Biblioman itself. The function shares one budget of requests
-- (biblioman_take_slot) and keeps answers for a week (biblioman_cache), so readers searching the same thing cost
-- Biblioman one request. A Biblioman edition is stored like a Google one: source 'biblioman', source_id
-- '<Biblioman book id>#bg'. Its cover is copied once into the public-covers bucket by the function.
-- The new enum value is compared as text below, so this file is safe in one transaction.
alter type public.story_source add value if not exists 'biblioman';

alter table public.stories
  add constraint biblioman_edition_id check (
    source::text <> 'biblioman' or source_id is null or (language = 'bg' and source_id ~ '^[0-9]{1,10}#bg$')
  );

-- One shared budget for every request to Biblioman, whichever reader asked: at most 3 in any 10 seconds.
create table public.biblioman_calls (at timestamptz not null default now());
create index biblioman_calls_at on public.biblioman_calls (at);
alter table public.biblioman_calls enable row level security;

create or replace function public.biblioman_take_slot()
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('biblioman_take_slot'));
  delete from public.biblioman_calls where at < now() - interval '1 minute';
  if (select count(*) from public.biblioman_calls where at > now() - interval '10 seconds') >= 3 then
    return false;
  end if;
  insert into public.biblioman_calls default values;
  return true;
end $$;

-- What Biblioman answered for a search, kept for a week. Only the function (service role) reads or writes it.
create table public.biblioman_cache (
  query      text primary key check (char_length(query) between 1 and 200),
  books      jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table public.biblioman_cache enable row level security;

revoke all on public.biblioman_calls, public.biblioman_cache from public, anon, authenticated;
revoke execute on function public.biblioman_take_slot() from public, anon, authenticated;
grant select, insert, update, delete on public.biblioman_calls, public.biblioman_cache to service_role;
grant execute on function public.biblioman_take_slot() to service_role;

-- The weekly numbers count a book found by search, from any source, as "search".
create or replace function public.admin_numbers(p_weeks int default 8)
returns table (
  week date, active int, signed_up int, returned_week1 int, discussion_readers int,
  added_search int, added_manual int, added_ao3 int, added_bg int, added_en int, added_unknown int
)
language plpgsql stable security definer set search_path = public
as $$
declare
  this_week constant timestamp := date_trunc('week', now() at time zone 'UTC');
begin
  if not public.is_admin() then
    raise exception 'only admins can see the numbers' using errcode = '42501';
  end if;
  if p_weeks is null or p_weeks < 1 or p_weeks > 104 then
    raise exception 'p_weeks must be between 1 and 104' using errcode = '22023';
  end if;

  return query
  with weeks as (
    select generate_series(this_week - (p_weeks - 1) * interval '1 week', this_week, interval '1 week') as starts
  ),
  events as (
    select e.user_id, e.name, e.props, e.created_at, date_trunc('week', e.created_at at time zone 'UTC') as starts
    from public.analytics_events e
    where e.created_at >= (this_week - (p_weeks - 1) * interval '1 week') at time zone 'UTC'
  ),
  sign_ups as (
    select e.user_id, min(e.created_at) as at
    from public.analytics_events e
    where e.name = 'sign_up' and e.created_at >= (this_week - (p_weeks - 1) * interval '1 week') at time zone 'UTC'
    group by e.user_id
  ),
  cohorts as (
    select date_trunc('week', s.at at time zone 'UTC') as starts,
           count(*)::int as signed_up,
           count(*) filter (where exists (
             select 1 from public.analytics_events r
             where r.user_id = s.user_id and r.created_at >= s.at + interval '7 days' and r.created_at < s.at + interval '14 days'
           ))::int as returned
    from sign_ups s
    group by 1
  )
  select w.starts::date,
         (select count(distinct e.user_id) from events e where e.starts = w.starts)::int,
         coalesce(c.signed_up, 0),
         case when w.starts + interval '21 days' <= now() at time zone 'UTC' then coalesce(c.returned, 0) end,
         (select count(distinct e.user_id) from events e
           where e.starts = w.starts and e.name in ('room_opened', 'comment_posted', 'reaction_added'))::int,
         a.search, a.manual, a.ao3, a.bg, a.en, a.unknown
  from weeks w
  left join cohorts c on c.starts = w.starts
  cross join lateral (
    select count(*) filter (where e.props ->> 'source' in ('open_library', 'google_books', 'biblioman'))::int as search,
           count(*) filter (where e.props ->> 'source' = 'manual')::int as manual,
           count(*) filter (where e.props ->> 'source' = 'ao3')::int as ao3,
           count(*) filter (where e.props ->> 'language' = 'bg')::int as bg,
           count(*) filter (where e.props ->> 'language' = 'en')::int as en,
           count(*) filter (where (e.props ->> 'language') is distinct from 'bg' and (e.props ->> 'language') is distinct from 'en')::int as unknown
    from events e
    where e.starts = w.starts and e.name = 'story_added'
  ) a
  order by w.starts;
end $$;
revoke execute on function public.admin_numbers(int) from public, anon;
grant execute on function public.admin_numbers(int) to authenticated;

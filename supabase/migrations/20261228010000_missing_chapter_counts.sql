-- A reader who doesn't know how many chapters a book has can say so (PO and Yoan, 27 Dec 2026): the book is added
-- without a count, a row here records it, and an admin fills the count in by hand (Profile > Moderation). It replaces
-- the paid internet search proposed in issue #163.
--
-- There is no status: a book is waiting as long as it has no count, so whoever sets it (the team, or a reader who
-- does know) takes it off the list.
create table public.missing_chapter_counts (
  story_id     uuid not null references public.stories (id) on delete cascade,
  requester_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  created_at   timestamptz not null default now(),
  primary key (story_id, requester_id)
);
create index missing_chapter_counts_requester_idx on public.missing_chapter_counts (requester_id, created_at);

alter table public.missing_chapter_counts enable row level security;
revoke all on public.missing_chapter_counts from anon, authenticated;
grant select, insert on public.missing_chapter_counts to authenticated;

-- The subquery runs under the stories and library read policies: a hidden book does not count.
create policy missing_chapter_counts_insert on public.missing_chapter_counts for insert to authenticated
  with check (
    requester_id = auth.uid()
    and public.is_active_user()
    and exists (
      select 1
      from public.stories s
      join public.library_entries le on le.story_id = s.id and le.user_id = auth.uid()
      where s.id = missing_chapter_counts.story_id
        and s.kind = 'book' and s.has_chapters and s.total_sections is null
    )
  );
create policy missing_chapter_counts_read on public.missing_chapter_counts for select to authenticated
  using (requester_id = auth.uid());

create constraint trigger missing_chapter_counts_rate after insert on public.missing_chapter_counts
  for each row execute function public.limit_rate('requester_id', '20', '1 day');

-- The list for admins: one row a book, the ones most readers wait for first. Never who asked.
create function public.books_missing_count()
returns table (
  story_id uuid, title text, author_name text, language text, source text, source_id text,
  publication_year int, page_count int, waiting int, asked_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
  select s.id, s.title::text, s.author_name::text, s.language::text, s.source::text, s.source_id::text,
         s.publication_year::int, s.page_count::int, count(*)::int, min(x.created_at)
    from public.missing_chapter_counts x
    join public.stories s on s.id = x.story_id
   where s.total_sections is null and not s.is_hidden
   group by s.id
   order by count(*) desc, min(x.created_at), s.id;
end $$;
revoke execute on function public.books_missing_count() from public, anon;
grant execute on function public.books_missing_count() to authenticated;

-- As in 20261227010000_book_parts_count.sql, and now:
--   - an admin sets the count of a book that isn't in their own library;
--   - readers who already finished the book are at its end, as when a moderator accepts a new count.
create or replace function public.set_book_chapter_count(p_story uuid, p_count int, p_label text default 'chapter')
returns public.stories
language plpgsql security definer set search_path = public
as $$
declare
  s public.stories;
begin
  if not public.is_active_user() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_count is null or p_count < 1 or p_count > 5000 then
    raise exception 'chapters must be between 1 and 5000';
  end if;
  if p_label is null or p_label not in ('chapter', 'part', 'act') then
    raise exception 'sections must be chapters, parts or acts';
  end if;
  update public.stories
     set total_sections = p_count, section_label = p_label, updated_at = now()
   where id = p_story
     and kind = 'book' and has_chapters and not is_hidden
     and total_sections is null and published_sections is null
     and (public.is_admin()
          or exists (select 1 from public.library_entries le where le.story_id = p_story and le.user_id = auth.uid()))
  returning * into s;
  if s.id is null then
    raise exception 'cannot set the chapter count for this story';
  end if;
  update public.library_entries set progress_section = p_count
   where story_id = p_story and status = 'finished' and progress_section <> p_count;
  return s;
end $$;

-- The daily digest (20261115000200_feedback_reply.sql), unchanged but for the books without a count.
create or replace function public.moderation_digest()
returns void language plpgsql security definer set search_path = public as $$
declare
  settings public.moderation_email_settings;
  since timestamptz;
  upto timestamptz := now();
  feedback_lines text[];
  count_lines text[];
  missing_lines text[];
  sent boolean := false;
begin
  select * into settings from public.moderation_email_settings for update;
  if not coalesce(settings.enabled, false) then
    return;
  end if;
  since := coalesce(settings.digest_sent_through, upto - interval '24 hours');

  select array_agg('- ' || f.kind || ': ' || left(public.moderation_email_clean(f.body), 160)
                   || case when char_length(public.moderation_email_clean(f.body)) > 160 then '…' else '' end
                   -- Only when the reader ticked "I'd like a reply by e-mail": their account's address.
                   || case when f.wants_reply and u.email is not null
                        then E'\n  Reply to: ' || public.moderation_email_clean(u.email) else '' end
                   order by f.created_at)
    into feedback_lines
  from public.feedback f
  left join auth.users u on u.id = f.user_id
  where f.status = 'open' and f.created_at > since and f.created_at <= upto;

  select array_agg('- ' || public.moderation_email_clean(s.title) || ': ' || x.proposed || ' chapters (now '
                   || coalesce(s.total_sections::text, 'not set') || ')' order by x.created_at)
    into count_lines
  from public.chapter_count_requests x
  join public.stories s on s.id = x.story_id
  where x.status = 'open' and x.created_at > since and x.created_at <= upto;

  -- Books asked about since the last digest that still have no count; one line a book, never who asked.
  select array_agg('- ' || public.moderation_email_clean(m.title) || ', ' || public.moderation_email_clean(m.author_name) order by m.asked_at)
    into missing_lines
  from (
    select s.title, s.author_name, min(x.created_at) as asked_at
      from public.missing_chapter_counts x
      join public.stories s on s.id = x.story_id
     where s.total_sections is null and not s.is_hidden and x.created_at > since and x.created_at <= upto
     group by s.id
  ) m;

  if feedback_lines is not null or count_lines is not null or missing_lines is not null then
    sent := public.send_moderation_email(
      '[Livami] Moderation digest: ' || coalesce(cardinality(feedback_lines), 0) || ' feedback, '
        || coalesce(cardinality(count_lines), 0) || ' chapter-count requests'
        || case when missing_lines is not null then ', ' || cardinality(missing_lines) || ' books without a chapter count' else '' end,
      concat_ws(E'\n',
        'New since the last digest.',
        case when feedback_lines is not null then E'\nFeedback (' || cardinality(feedback_lines) || '):' end,
        array_to_string(feedback_lines, E'\n'),
        case when count_lines is not null then E'\nChapter-count requests (' || cardinality(count_lines) || '):' end,
        array_to_string(count_lines, E'\n'),
        case when missing_lines is not null then E'\nBooks without a chapter count (' || cardinality(missing_lines) || '):' end,
        array_to_string(missing_lines, E'\n'),
        E'\nOpen Moderation in the app.'),
      'digest');
  end if;
  if sent or (feedback_lines is null and count_lines is null and missing_lines is null) then
    update public.moderation_email_settings set digest_sent_through = upto;
  end if;
end $$;
revoke execute on function public.moderation_digest() from public, anon, authenticated, service_role;

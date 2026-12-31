-- Add a book from a photo of its cover (PO, 30 Dec 2026). docs/DECISIONS.md, "Book from a cover photo".
-- The read-cover function asks Claude (Anthropic) to read the title and author; each read costs money, so readers get
-- 20 a day and the whole app 300 a day. Only the function (service_role) touches this table: who read a cover and
-- when, nothing about the image (which is never stored here).

create table public.cover_reads (
  id      bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at      timestamptz not null default now()
);
create index cover_reads_user_at on public.cover_reads (user_id, at);
create index cover_reads_at on public.cover_reads (at);

alter table public.cover_reads enable row level security;
-- No policies: readers can't see or write it.
revoke all on public.cover_reads from anon, authenticated;

-- Takes one read for the reader if both budgets allow it. 'ok', 'reader_limit' or 'app_limit'.
-- Rows older than two days are cleared on the way.
create or replace function public.cover_read_take(p_user uuid)
returns text language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('cover_reads'));
  delete from public.cover_reads where at < now() - interval '2 days';
  if (select count(*) from public.cover_reads where user_id = p_user and at > now() - interval '1 day') >= 20 then
    return 'reader_limit';
  end if;
  if (select count(*) from public.cover_reads where at > now() - interval '1 day') >= 300 then
    return 'app_limit';
  end if;
  insert into public.cover_reads (user_id) values (p_user);
  return 'ok';
end $$;

revoke execute on function public.cover_read_take(uuid) from public, anon, authenticated;
grant execute on function public.cover_read_take(uuid) to service_role;

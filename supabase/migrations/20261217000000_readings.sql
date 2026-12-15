-- Readings (PO, 16 Dec 2026): each time a reader finishes a story, with when they started and finished it, so a
-- reread counts again and the year-in-reading summary knows what was read when. Private, like the library.
--
-- A reading is recorded when an entry in the library becomes Finished. Its date is today only when we see the
-- reader finish: a story added straight as Finished (the Add screen, a Goodreads import) was read some time before,
-- so its date is left unknown for the reader (or the import's "Date Read") to fill in.

create table public.readings (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid(),
  story_id    uuid not null references public.stories (id) on delete cascade,
  started_on  date,
  finished_on date,
  created_at  timestamptz not null default now(),
  -- Only for a story in your library, and gone with it.
  foreign key (user_id, story_id) references public.library_entries (user_id, story_id) on delete cascade,
  check (started_on is null or finished_on is null or started_on <= finished_on),
  check (started_on is null or started_on >= date '1900-01-01')
);

create index readings_mine on public.readings (user_id, finished_on);
create index readings_story on public.readings (user_id, story_id);

alter table public.readings enable row level security;

create policy readings_own_read on public.readings for select to authenticated using (user_id = auth.uid());
create policy readings_own_insert on public.readings for insert to authenticated with check (user_id = auth.uid());
create policy readings_own_update on public.readings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy readings_own_delete on public.readings for delete to authenticated using (user_id = auth.uid());

grant select, insert, delete on public.readings to authenticated;
grant update (started_on, finished_on) on public.readings to authenticated;

create or replace function public.library_entry_record_reading()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  first_time boolean;
begin
  if new.status <> 'finished' or (tg_op = 'UPDATE' and old.status = 'finished') then
    return new;
  end if;
  first_time := not exists (select 1 from public.readings r where r.user_id = new.user_id and r.story_id = new.story_id);
  insert into public.readings (user_id, story_id, started_on, finished_on)
  values (
    new.user_id,
    new.story_id,
    -- started_at is the first time they started: it says nothing about when a reread began.
    case when tg_op = 'UPDATE' and first_time and new.started_at::date <= current_date then new.started_at::date end,
    case when tg_op = 'UPDATE' then current_date end
  );
  return new;
end $$;

create trigger library_entry_record_reading
  after insert or update of status on public.library_entries
  for each row execute function public.library_entry_record_reading();

-- What is finished already. An entry that never passed through Reading here (no started_at) was added as Finished:
-- its date is unknown, not the day it was added.
insert into public.readings (user_id, story_id, started_on, finished_on, created_at)
select le.user_id, le.story_id,
       case when le.started_at is not null then least(le.started_at, le.finished_at)::date end,
       case when le.started_at is not null then le.finished_at::date end,
       coalesce(le.finished_at, now())
from public.library_entries le
where le.status = 'finished';

-- Reading goals (PO, 27 Dec 2026), optional: how many books and how many fics a reader wants to finish in a year.
-- Either can be left empty. The year in reading shows how far they got. Private, like the readings they count.

create table public.reading_goals (
  user_id    uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  year       int not null check (year between 2000 and 2100),
  books      int check (books between 1 and 1000),
  fics       int check (fics between 1 and 5000),
  updated_at timestamptz not null default now(),
  primary key (user_id, year)
);

alter table public.reading_goals enable row level security;

create policy reading_goals_own on public.reading_goals for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.reading_goals to authenticated;

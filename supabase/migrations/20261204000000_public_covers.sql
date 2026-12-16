-- Covers for everyone, set by an admin (PO, 4 Dec 2026): a published book added by hand has no cover, and a
-- reader's own cover stays private (docs/DECISIONS.md, "Custom covers"). An admin can now give a book a cover that
-- every reader sees. Books only: a fic's art is someone else's work (fanart), as before.
--
-- Files live in the public bucket "public-covers", one per book, named "<story id>-<suffix>.<jpg|png|webp>"; only
-- admins can add or remove them. stories.cover_url then holds "livami-cover:<file name>", which the app turns into
-- the bucket's public link (the link's host differs between the live project and local tests, so it isn't stored).

alter table public.stories
  drop constraint cover_from_book_sources,
  add constraint cover_from_book_sources check (
    cover_url is null
    or cover_url ~ '^https://covers\.openlibrary\.org/'
    or cover_url ~ '^https://books\.google\.com/books/(publisher/)?content\?'
    or (kind = 'book' and cover_url ~ ('^livami-cover:' || id::text || '-[a-z0-9]{1,20}\.(jpg|png|webp)$'))
  );

do $do$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('public-covers', 'public-covers', true, 5 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

    execute $p$
      create policy public_covers_admin_insert on storage.objects for insert to authenticated
        with check (
          bucket_id = 'public-covers'
          and public.is_admin()
          and array_length(storage.foldername(name), 1) is null
          and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[a-z0-9]{1,20}\.(jpg|png|webp)$'
        )
    $p$;
    execute $p$
      create policy public_covers_admin_delete on storage.objects for delete to authenticated
        using (bucket_id = 'public-covers' and public.is_admin())
    $p$;
  end if;
end $do$;

-- Puts a cover file in place for everyone (p_file: its name in "public-covers"), or with null takes it away (the
-- book goes back to its typographic cover). Admins only, books only.
create or replace function public.set_public_cover(p_story uuid, p_file text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'only admins can set a cover for everyone' using errcode = '42501';
  end if;
  if not exists (select 1 from public.stories where id = p_story and kind = 'book') then
    raise exception 'covers for everyone are for books only' using errcode = '22023';
  end if;
  update public.stories
     set cover_url = case when p_file is null then null else 'livami-cover:' || p_file end
   where id = p_story;
end $$;

revoke execute on function public.set_public_cover(uuid, text) from public, anon;
grant execute on function public.set_public_cover(uuid, text) to authenticated;

-- Flipbook Platform schema — run once in Supabase SQL Editor (see SETUP-BN.md)
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  title text not null,
  author text default '',
  page_count int not null check (page_count > 0),
  visibility text not null default 'private' check (visibility in ('public','private')),
  cover_path text,
  created_at timestamptz not null default now()
);
alter table public.books enable row level security;

-- Table privileges (RLS policies below still decide which rows each role sees).
-- New Supabase projects do not grant these automatically for SQL-created tables.
grant select on public.books to anon;
grant select, insert, update, delete on public.books to authenticated;

drop policy if exists "public books readable" on public.books;
create policy "public books readable" on public.books
  for select using (visibility = 'public' or auth.uid() = owner);
drop policy if exists "owner inserts" on public.books;
create policy "owner inserts" on public.books
  for insert with check (auth.uid() = owner);
drop policy if exists "owner updates" on public.books;
create policy "owner updates" on public.books
  for update using (auth.uid() = owner) with check (auth.uid() = owner);
drop policy if exists "owner deletes" on public.books;
create policy "owner deletes" on public.books
  for delete using (auth.uid() = owner);

-- Private storage bucket for rendered page images: {owner}/{book_id}/page-001.webp
insert into storage.buckets (id, name, public)
values ('book-pages', 'book-pages', false)
on conflict (id) do nothing;

-- A page image is readable when its book is public, or by the owner.
-- Path layout {owner}/{book_id}/... lets policies check ownership by folder.
drop policy if exists "page images readable" on storage.objects;
create policy "page images readable" on storage.objects
  for select using (
    bucket_id = 'book-pages' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.books b
        where b.id::text = (storage.foldername(name))[2]
          and b.visibility = 'public'
      )
    )
  );
drop policy if exists "owner uploads pages" on storage.objects;
create policy "owner uploads pages" on storage.objects
  for insert with check (
    bucket_id = 'book-pages'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
drop policy if exists "owner deletes pages" on storage.objects;
create policy "owner deletes pages" on storage.objects
  for delete using (
    bucket_id = 'book-pages'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

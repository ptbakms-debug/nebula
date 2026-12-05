-- Jalankan seluruh file ini di Supabase: SQL Editor -> New query -> Run.

-- 1. Data aplikasi: satu baris per pengguna
create table if not exists public.user_data (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_data enable row level security;

drop policy if exists "user_data_select_own" on public.user_data;
drop policy if exists "user_data_insert_own" on public.user_data;
drop policy if exists "user_data_update_own" on public.user_data;
drop policy if exists "user_data_delete_own" on public.user_data;

create policy "user_data_select_own" on public.user_data
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "user_data_insert_own" on public.user_data
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "user_data_update_own" on public.user_data
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "user_data_delete_own" on public.user_data
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Hak akses API (wajib jika opsi "Grant API access to new tables automatically" dimatikan saat membuat project)
grant select, insert, update, delete on public.user_data to authenticated;
revoke all on public.user_data from anon;   -- pengunjung tanpa login: tanpa akses sama sekali

-- Batas ukuran data per pengguna (5 MB) agar satu akun tidak bisa memenuhi database
alter table public.user_data drop constraint if exists user_data_size;
alter table public.user_data add constraint user_data_size check (octet_length(data::text) <= 5000000);

-- Versi ini tidak memakai frasa sandi lagi: hapus aturan lama yang mewajibkan data terenkripsi.
alter table public.user_data drop constraint if exists user_data_encrypted;

-- 2. Kuota harian Fokus AI (tidak bisa diakses langsung, hanya lewat fungsi di bawah)
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null default current_date,
  count   int  not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;  -- tanpa policy = ditolak untuk semua
revoke all on public.ai_usage from anon, authenticated;  -- hanya fungsi di bawah yang boleh menyentuhnya

create or replace function public.use_ai_quota(max_per_day int default 20)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare c int;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  insert into public.ai_usage (user_id, day, count)
  values (auth.uid(), current_date, 1)
  on conflict (user_id, day) do update set count = public.ai_usage.count + 1
  returning count into c;
  if c > max_per_day then
    return -1;   -- kuota habis
  end if;
  return c;
end;
$$;

revoke all on function public.use_ai_quota(int) from public, anon;
grant execute on function public.use_ai_quota(int) to authenticated;

-- 3. Hapus akun sendiri (data ikut terhapus lewat on delete cascade)
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- 4. Ruang Curhat: satu cerita = satu baris
create table if not exists public.journal_entries (
  user_id    uuid not null references auth.users(id) on delete cascade,
  id         text not null check (id ~ '^[a-z0-9]{6,40}$'),
  data       jsonb not null,
  upd        bigint not null,
  deleted    boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint journal_size check (octet_length(data::text) <= 800000)
);
alter table public.journal_entries enable row level security;
drop policy if exists "journal_select_own" on public.journal_entries;
drop policy if exists "journal_insert_own" on public.journal_entries;
drop policy if exists "journal_update_own" on public.journal_entries;
drop policy if exists "journal_delete_own" on public.journal_entries;
create policy "journal_select_own" on public.journal_entries
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "journal_insert_own" on public.journal_entries
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "journal_update_own" on public.journal_entries
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "journal_delete_own" on public.journal_entries
  for delete to authenticated using ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.journal_entries to authenticated;
revoke all on public.journal_entries from anon;

-- Perangkat yang membawa versi lebih lama tidak boleh menimpa versi yang lebih baru.
create or replace function public.journal_keep_newest()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.upd < old.upd then
    return null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists journal_keep_newest on public.journal_entries;
create trigger journal_keep_newest before update on public.journal_entries
  for each row execute function public.journal_keep_newest();

-- 5. Foto dan rekaman suara: bucket privat, tiap akun hanya bisa menyentuh foldernya sendiri
insert into storage.buckets (id, name, public, file_size_limit)
values ('curhat-media', 'curhat-media', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = 10485760;

drop policy if exists "curhat_media_select_own" on storage.objects;
drop policy if exists "curhat_media_insert_own" on storage.objects;
drop policy if exists "curhat_media_update_own" on storage.objects;
drop policy if exists "curhat_media_delete_own" on storage.objects;
create policy "curhat_media_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'curhat-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "curhat_media_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'curhat-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "curhat_media_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'curhat-media' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'curhat-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "curhat_media_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'curhat-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

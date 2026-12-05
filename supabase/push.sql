-- Notifikasi di HP (Web Push). Jalankan SETELAH schema.sql. Aman dijalankan ulang.
-- Setelah menjalankan file ini, daftarkan rahasia server SEKALI. Perintahnya dibuatkan oleh tools/buat-kunci.html.

-- Hash rahasia server. Tidak bisa diakses dari API.
create table if not exists public.push_server (
  id          boolean primary key default true check (id),
  secret_hash text not null
);
alter table public.push_server enable row level security;
revoke all on public.push_server from anon, authenticated;

-- Satu baris per perangkat. Alamat dibatasi ke layanan push resmi agar server tidak bisa disuruh memanggil alamat sembarang.
create table if not exists public.push_subs (
  endpoint   text primary key check (
               length(endpoint) <= 1000 and
               endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|google\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'),
  user_id    uuid not null references auth.users(id) on delete cascade,
  p256dh     text not null check (length(p256dh) between 20 and 200),
  auth       text not null check (length(auth) between 8 and 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user on public.push_subs (user_id);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon, authenticated;
grant select, delete on public.push_subs to authenticated;
drop policy if exists "push_subs_select_own" on public.push_subs;
drop policy if exists "push_subs_delete_own" on public.push_subs;
create policy "push_subs_select_own" on public.push_subs for select to authenticated using ((select auth.uid()) = user_id);
create policy "push_subs_delete_own" on public.push_subs for delete to authenticated using ((select auth.uid()) = user_id);

-- Jam pengingat per akun, dalam zona waktu pengguna. null = dimatikan.
create table if not exists public.push_prefs (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  tz           text not null default 'Asia/Jakarta',
  morning_at   time,
  evening_at   time,
  last_morning date,
  last_evening date
);
alter table public.push_prefs enable row level security;
revoke all on public.push_prefs from anon, authenticated;
grant select on public.push_prefs to authenticated;
drop policy if exists "push_prefs_select_own" on public.push_prefs;
create policy "push_prefs_select_own" on public.push_prefs for select to authenticated using ((select auth.uid()) = user_id);

-- ===== Fungsi untuk pengguna yang login =====
create or replace function public.push_register(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.push_subs (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
  -- paling banyak 10 perangkat per akun
  delete from public.push_subs where user_id = auth.uid() and endpoint not in (
    select s.endpoint from public.push_subs s where s.user_id = auth.uid()
    order by (s.endpoint = p_endpoint) desc, s.created_at desc limit 10);
end $$;

create or replace function public.push_set_prefs(p_tz text, p_morning text, p_evening text)
returns void language plpgsql security definer set search_path = public as $$
declare m time; e time; z text; lnow timestamp; cur public.push_prefs; lm date; le date;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select name into z from pg_timezone_names where name = p_tz;
  if z is null then raise exception 'bad_timezone'; end if;
  if coalesce(p_morning,'') !~ '^$|^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(p_evening,'') !~ '^$|^([01][0-9]|2[0-3]):[0-5][0-9]$'
    then raise exception 'bad_time'; end if;
  m := nullif(p_morning,'')::time; e := nullif(p_evening,'')::time;
  lnow := now() at time zone z;
  select * into cur from public.push_prefs where user_id = auth.uid();
  -- Jam yang baru dipasang mulai berlaku pada jadwal berikutnya, bukan langsung mengirim yang sudah lewat.
  lm := case when cur.morning_at is not distinct from m then cur.last_morning
             when lnow::time >= m then lnow::date else lnow::date - 1 end;
  le := case when cur.evening_at is not distinct from e then cur.last_evening
             when lnow::time >= e then lnow::date else lnow::date - 1 end;
  insert into public.push_prefs (user_id, tz, morning_at, evening_at, last_morning, last_evening)
  values (auth.uid(), z, m, e, lm, le)
  on conflict (user_id) do update set tz = excluded.tz, morning_at = excluded.morning_at, evening_at = excluded.evening_at,
    last_morning = excluded.last_morning, last_evening = excluded.last_evening;
end $$;

-- ===== Fungsi untuk pengirim terjadwal (dijaga rahasia server) =====
create or replace function public.push_check_secret(p_secret text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_secret is null or length(p_secret) < 32 or not exists (
       select 1 from public.push_server where secret_hash = encode(sha256(convert_to(p_secret,'UTF8')),'hex'))
  then raise exception 'forbidden'; end if;
end $$;

-- Ambil pengingat yang jatuh tempo. Ditandai saat diambil, jadi tiap jadwal paling banyak dikirim sekali.
-- Jadwal yang terlambat lebih dari 2 jam dilewati.
create or replace function public.push_claim(p_secret text)
returns table (kind text, due_today int, overdue int, endpoint text, p256dh text, auth text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare p public.push_prefs; lnow timestamp; k text; t time; d date; n_due int; n_late int; doc jsonb;
begin
  perform public.push_check_secret(p_secret);
  for p in
    select pr.* from public.push_prefs pr
    where exists (select 1 from public.push_subs s where s.user_id = pr.user_id)
    for update skip locked
  loop
    lnow := now() at time zone p.tz;
    foreach k in array array['morning','evening'] loop
      t := case k when 'morning' then p.morning_at else p.evening_at end;
      continue when t is null;
      d := case when lnow::time >= t then lnow::date else lnow::date - 1 end;
      continue when lnow - (d + t) >= interval '2 hours';
      continue when (case k when 'morning' then p.last_morning else p.last_evening end) >= d;
      n_due := 0; n_late := 0;
      if k = 'morning' then
        update public.push_prefs set last_morning = d where user_id = p.user_id;
        select u.data into doc from public.user_data u where u.user_id = p.user_id;
        if jsonb_typeof(doc->'checks') = 'array' and coalesce(doc->>'demo','false') <> 'true' then
          select count(*) filter (where c->>'date' = d::text), count(*) filter (where c->>'date' < d::text)
            into n_due, n_late
            from jsonb_array_elements(doc->'checks') c
           where c->>'date' ~ '^\d{4}-\d{2}-\d{2}$' and coalesce(c->>'done','false') <> 'true'
             and btrim(coalesce(c->>'title','')) <> '';
        end if;
        continue when n_due + n_late = 0;
      else
        update public.push_prefs set last_evening = d where user_id = p.user_id;
        -- Sudah bercerita hari itu? Obrolan yang dibuka tapi kosong tidak dihitung.
        continue when exists (
          select 1 from public.journal_entries j
          where j.user_id = p.user_id and not j.deleted and j.data->>'date' = d::text
            and not (coalesce(j.data->>'kind','') = 'chat'
                     and coalesce(j.data->'chat','[]'::jsonb) = '[]'::jsonb
                     and coalesce(j.data->'media','[]'::jsonb) = '[]'::jsonb
                     and coalesce(j.data->>'text','') = ''
                     and coalesce(j.data->>'mood','0') = '0'));
      end if;
      return query select k, n_due, n_late, s.endpoint, s.p256dh, s.auth from public.push_subs s where s.user_id = p.user_id;
    end loop;
  end loop;
end $$;

-- Hapus alamat yang sudah tidak berlaku (layanan push membalas 404 atau 410).
create or replace function public.push_drop(p_secret text, p_endpoint text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.push_check_secret(p_secret);
  delete from public.push_subs where endpoint = p_endpoint;
end $$;

revoke all on function public.push_register(text,text,text) from public, anon;
revoke all on function public.push_set_prefs(text,text,text) from public, anon;
grant execute on function public.push_register(text,text,text) to authenticated;
grant execute on function public.push_set_prefs(text,text,text) to authenticated;
revoke all on function public.push_check_secret(text) from public, anon, authenticated;
revoke all on function public.push_claim(text) from public, authenticated;
revoke all on function public.push_drop(text,text) from public, authenticated;
-- Pengirim memakai peran anon + rahasia server (tanpa kunci service_role).
grant execute on function public.push_claim(text) to anon;
grant execute on function public.push_drop(text,text) to anon;

# NEBULA

Struktur:
- `public/index.html`  aplikasi
- `public/vault.js`  hanya untuk membuka data lama yang terkunci frasa sandi, dan menggabung versi data
- `public/curhat.js`, `public/curhat.css`  Ruang Curhat
- `public/journal.js`  penyimpanan cerita (IndexedDB + Supabase)
- `public/zip.js`  cadangan dan pemulihan ZIP
- `public/supabase.min.js`  supabase-js 2.45.4, disimpan lokal
- `public/config.js`  URL/anon key Supabase, identitas pengelola, kunci CAPTCHA (opsional)
- `public/privacy.html`, `public/terms.html`, `public/legal.js`  kebijakan privasi dan ketentuan (draf)
- `supabase/schema.sql`  tabel, RLS, kuota AI, hapus akun. Aman dijalankan ulang.
- `netlify/functions/breakdown.mjs`  Fokus AI (Google Gemini)
- `supabase/whatsapp.sql`, `netlify/functions/wa-webhook.mjs`, `netlify/functions/wa-send.mjs`, `netlify/lib/wa.mjs`  Pengingat WhatsApp (opsional, prototipe)
- `netlify.toml`  build dan header keamanan (CSP)

## Antarmuka (redesign)
- Tiga area: sidebar (Inbox, Today, Upcoming, Projects, Filters, Lainnya), daftar tugas, dan panel Asisten yang bisa dibuka/ditutup. Di layar sempit sidebar menjadi laci dan tombol + mengambang muncul.
- Project = target jangka pendek/panjang yang lama (data lama tetap terbaca). Tugas lama (checklist) menjadi tugas di Inbox/Today/Upcoming. Field tambahan tugas (prioritas `pri`, waktu `time`, project `proj`, catatan `note`) opsional dan kompatibel mundur.
- Teks cepat: token di akhir judul (`besok`, `hari ini`, `lusa`, `minggu depan`, `jam 10.00`, `p1`..`p3`) diurai jadi tanggal, waktu, prioritas. Pintasan: `q` untuk tambah tugas.
- Saran Asisten (prioritas, berpotensi tertunda, jadwal, evaluasi) dihitung di browser dengan aturan sederhana; data tugas tidak dikirim. Hanya teks di kolom Percakapan (Fokus AI) dikirim ke Gemini.
- Nama bagian ada di konstanta `L` di `index.html` bila ingin diterjemahkan.
- Form tambah tugas ringkas: satu kolom judul plus tiga chip (tanggal, prioritas, project). Token di teks mengisi chip secara langsung, dan pilihan manual di chip menang atas token. Di setiap baris tugas, ikon `#` memindahkan tugas ke project (untuk merapikan Inbox).
- Saran refleksi harian (kartu di halaman Refleksi dan bagian "Refleksi hari ini" di panel Asisten; naik ke atas setelah pukul 17.00 bila belum ditulis) dihitung di browser dari tugas hari ini, tenggat 3 hari ke depan, check-in 3 hari terakhir, dan keuangan bulan ini. Tombol "Tulis" menyisipkan kalimat awal ke kolom catatan. Tidak ada data yang dikirim ke AI online.
- **Diskusi dengan AI (opt-in):** fungsi baru `netlify/functions/assistant.mjs` (butuh variabel yang sama dengan `breakdown`: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GEMINI_API_KEY`, dan SQL `use_ai_quota`; kuota harian `AI_DAILY_LIMIT` dipakai bersama, jadi naikkan bila pengguna sering berdiskusi). Pengguna memilih apa yang boleh dibaca: hanya teks yang diketik (default), + tugas, atau + tugas dan catatan refleksi, ditambah centang opsional "laporan keuangan dan project", dengan pratinjau "Lihat yang dikirim". Tombol "Minta saran AI" di Refleksi mengirim tugas dan catatan untuk satu permintaan dan menyimpan sarannya per hari bersama refleksi. Bila fungsi `assistant` belum terpasang (404), chat jatuh ke `breakdown`; bila AI mati, pertanyaan dijawab dengan aturan lokal. **Pakai paket Gemini berbayar (aktifkan Cloud Billing) bila data pengguna sungguhan akan dikirim:** pada kuota gratis, Google dapat memakai masukan untuk pengembangan produk dan peninjau manusia dapat membacanya (syarat Gemini API). `privacy.html` sudah diperbarui; tinjau ulang sebelum peluncuran.
- Bila pemecahan AI gagal, mode sederhana menampilkan kode penyebab: `server_not_configured` (GEMINI_API_KEY/SUPABASE_URL/SUPABASE_ANON_KEY belum diisi di Netlify), `quota_unavailable` (SQL `use_ai_quota` belum dijalankan), `ai_unavailable` (Gemini menolak: cek `GEMINI_MODEL` dan Netlify Logs), `unauthorized` (sesi habis), `kuota_harian`, `timeout_15_detik`, `jaringan`, `http_<kode>`.
- Font memakai font sistem; permintaan ke Google Fonts dihapus (CSP ikut diperketat).

## Versi 8: Curhat, tanpa frasa sandi, kategori Jajan, ubah transaksi
**Urutan pasang (penting).**
1. Di situs LAMA: menu Data -> Ekspor data (.json). Ini jaring pengaman bila migrasi bermasalah.
2. Jalankan seluruh `supabase/schema.sql` di Supabase SQL Editor. Ini menghapus aturan wajib terenkripsi, membuat tabel `journal_entries`, dan bucket privat `curhat-media`.
3. Commit ke GitHub dan tunggu deploy Netlify. (Setelah langkah 2, situs lama masih bisa menyimpan, jadi tidak ada jeda berbahaya.)
4. Buka situs, masuk. Bila data lama terkunci, masukkan frasa sandi atau kode pemulihan SEKALI. Perangkat yang dulu mencentang "Ingat" membukanya otomatis.
5. Tutup atau muat ulang tab versi lama di semua perangkat, supaya tidak menulis data terenkripsi lagi.

**Untuk pemakaian pribadi (disarankan kuat).**
- Setelah akunmu jadi: Supabase -> Authentication -> Sign In / Providers -> matikan "Allow new users to sign up". Tanpa ini orang lain bisa mendaftar, memakai kuota AI-mu, dan datanya bisa kamu baca.
- Aktifkan verifikasi dua langkah di akun Supabase, GitHub, Netlify, dan Google. Data tidak lagi terenkripsi ujung ke ujung.
- Naikkan `AI_DAILY_LIMIT` (mis. 100): tiap balasan ngobrol memakai satu kuota.

**Batas yang perlu diketahui.**
- Paket gratis Supabase (cek ulang di supabase.com/pricing): database 500 MB, file 1 GB, tanpa cadangan otomatis, dan project yang lama tidak aktif bisa dijeda.
- Rekaman suara kira-kira 0,25 MB per menit, foto diperkecil ke maksimal 1920 px. File asli tidak disimpan.
- Satu rekaman maksimal 10 menit; satu cerita maksimal 12 foto.
- Data tugas/keuangan masih satu dokumen (maks sekitar 4,5 MB, dan localStorage browser sekitar 5 MB). Setelah beberapa tahun pemakaian padat, ini perlu dipecah per baris.
- Dua perangkat mengubah cerita yang sama saat offline: perubahan paling baru menang, yang lain hilang.
- Kapsul waktu hanya disembunyikan di tampilan, bukan dikunci secara kriptografis.
- Deteksi krisis di Curhat hanya mencocokkan kata kunci: bisa terlewat dan bisa salah tangkap.
- Transaksi atau tugas yang dihapus saat offline bisa muncul lagi setelah digabung.

**Tes.** SQL dijalankan di Postgres lokal dengan skema `auth`/`storage` tiruan; fungsi `assistant` dengan Gemini tiruan; UI di Chromium dengan Supabase tiruan. BELUM diuji terhadap Supabase, Netlify, Gemini asli, atau Safari/iPhone.

## Notifikasi di HP (tampil di layar kunci)
Dua pengingat opsional dengan jam yang bisa diatur: pagi (tugas jatuh tempo atau terlambat) dan malam (ajakan curhat bila hari itu belum bercerita). Pengirim berjalan tiap 15 menit.

File: `public/push.js`, `public/sw.js`, `public/manifest.webmanifest`, `supabase/push.sql`, `netlify/functions/push.mjs`, `netlify/functions/push-send.mjs`, `netlify/lib/push.mjs`, `tools/buat-kunci.html`, `package.json`, `package-lock.json`.

**Pasang (setelah langkah Versi 8 selesai).**
1. Supabase SQL Editor: jalankan `supabase/push.sql`.
2. Di komputer, buka `tools/buat-kunci.html` (klik dua kali) dan tekan "Buat kunci" sekali. Biarkan terbuka sampai langkah 4.
3. Netlify -> Environment variables: isi `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `PUSH_SERVER_SECRET`, `VAPID_SUBJECT` (`mailto:emailmu`). `SUPABASE_URL` dan `SUPABASE_ANON_KEY` memakai yang sudah ada.
4. Supabase SQL Editor: jalankan perintah `insert into public.push_server ...` yang ditampilkan halaman kunci.
5. Unggah ke GitHub, termasuk `package.json` dan `package-lock.json` di folder paling atas (jangan unggah `node_modules`). Netlify memasang dependensi `web-push` saat build. Deploy dengan seret-dan-lepas tidak memasang dependensi.
6. Mengubah variabel setelah deploy? Deploy ulang.
7. Di HP: Data -> Notifikasi di HP -> Aktifkan -> Kirim notifikasi tes -> kunci layar.

**iPhone (iOS 16.4+):** buka di Safari -> Bagikan -> Tambah ke Layar Utama -> buka dari ikon itu, masuk, lalu aktifkan. Pastikan cerita sudah tersinkron sebelum pindah ke ikon, karena penyimpanannya bisa terpisah dari Safari.

**Bila tidak muncul.** Netlify -> Functions: `push-send` harus bertanda Scheduled; lihat log-nya (`gagal klaim` biasanya karena `push.sql` belum dijalankan atau rahasia tidak cocok). Di HP, izinkan notifikasi di layar terkunci dan longgarkan penghemat baterai untuk browser.

**Batas.**
- Server menilai dari data yang sudah tersinkron. Cerita atau tugas yang masih tertahan di perangkat offline tidak terlihat.
- Tiap jadwal paling banyak dikirim sekali; bila pengiriman gagal, tidak diulang. Jadwal yang terlambat lebih dari 2 jam dilewati.
- Bukan alarm: waktu bisa meleset.
- Pemakaian Scheduled Functions dihitung dalam kuota Netlify (sekitar 2.900 kali jalan per bulan). Cek paketmu.
- Belum diuji di HP sungguhan, Netlify, maupun layanan push Google/Apple.

## Supabase
- Authentication -> Sign In / Providers: aktifkan Email dan Google. Nyalakan "Confirm email".
- Authentication -> URL Configuration: Site URL dan Redirect URLs berisi alamat situs (dengan `/` dan `/**`). Hapus `http://localhost:3000/**` sebelum peluncuran.
- Authentication -> Attack Protection: aktifkan CAPTCHA (Turnstile) dengan Secret Key, lalu isi `CAPTCHA_SITE_KEY` di `config.js`. Isi keduanya bersamaan, kalau tidak pendaftaran gagal.
- Authentication -> SMTP: pasang SMTP sendiri sebelum banyak pengguna (email bawaan sangat dibatasi).
- Setelah schema dijalankan: Database -> Advisors (Security) tidak boleh menampilkan peringatan RLS.

## Google (login SSO)
OAuth client (Web): Authorized JavaScript origins = alamat situs; Authorized redirect URI = `https://<project>.supabase.co/auth/v1/callback`. Consent screen: nama aplikasi "NEBULA", lalu Publish app sebelum peluncuran.

## Netlify
Environment variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GEMINI_API_KEY` (Secret), `SECRETS_SCAN_OMIT_KEYS=SUPABASE_URL,SUPABASE_ANON_KEY`; opsional `AI_DAILY_LIMIT` (20), `GEMINI_MODEL`.

## Pengingat WhatsApp (opsional, prototipe)
Mati selama `WA_NUMBER` di `config.js` kosong. Isi pesan hanya "ada N tugas jatuh tempo hari ini/besok" (tanpa judul).

**Cara kerja.** Browser yang menghitung jumlah tugas per tanggal lalu mengunggah hanya waktu, jumlah, dan jenis (`wa_sync`). Fungsi terjadwal `wa-send` (tiap 15 menit) mengirim yang jatuh tempo. Konsekuensi: jadwal hanya diperbarui saat pengguna membuka NEBULA, jadi tugas yang ditambah atau diselesaikan di perangkat lain belum tentu tercermin sampai aplikasi dibuka lagi.

**Memasang (urutan penting).**
1. Jalankan `supabase/schema.sql`, lalu `supabase/whatsapp.sql`.
2. Buat teks acak minimal 32 karakter (rahasia server), lalu jalankan sekali di SQL Editor (ganti teksnya):
   `insert into public.wa_server (secret_hash) values (encode(sha256(convert_to('TEKS-ACAK-ANDA','UTF8')),'hex')) on conflict (id) do update set secret_hash = excluded.secret_hash;`
3. Meta for Developers: buat app (tipe Business), tambahkan produk WhatsApp. Pakai nomor uji yang disediakan Meta dulu. Tambahkan nomor penerimamu ke daftar penerima uji.
4. Template: buat template kategori Utility, nama `pengingat_deadline`, bahasa Indonesia, isi: `NEBULA: ada {{1}} tugas jatuh tempo {{2}}. Buka NEBULA untuk detailnya. Balas STOP untuk berhenti.` Sertakan contoh nilai (3, hari ini). Tunggu disetujui. Meta menentukan kategori sendiri dan bisa menetapkannya sebagai Marketing, yang lebih mahal. Selama template belum disetujui, uji sambungan dengan `WA_TEMPLATE_NAME=hello_world`.
5. Webhook: di konfigurasi WhatsApp, Callback URL = `https://<situsmu>/.netlify/functions/wa-webhook`, Verify token = nilai `WA_VERIFY_TOKEN`, berlangganan field `messages`.
6. Netlify environment variables (Secret):
   `WA_PHONE_NUMBER_ID`, `WA_ACCESS_TOKEN` (token permanen dari System User, bukan token 24 jam), `WA_APP_SECRET` (App Secret untuk tanda tangan webhook), `WA_VERIFY_TOKEN` (teks acak buatanmu), `WA_SERVER_SECRET` (teks dari langkah 2), opsional `WA_TEMPLATE_NAME`, `WA_TEMPLATE_LANG` (id), `WA_API_VERSION` (v23.0).
7. Isi `WA_NUMBER` di `config.js` (angka saja, mis. `6281234567890`), commit, deploy.
8. Uji: Data -> Pengingat WhatsApp -> hubungkan nomor penerima uji -> kirim `MULAI <kode>` ke nomor uji.

**Batas dan biaya (perlu diverifikasi sebelum produksi).**
- Maksimal 2 pesan per pengguna per hari (WIB), 06.00 sampai 20.59 WIB. Pengingat yang terlambat lebih dari 3 jam dibuang.
- Pesan yang dimulai bisnis di luar jendela 24 jam butuh template yang disetujui dan persetujuan pengguna. Tarif per pesan berubah-ubah; cek halaman tarif Meta terbaru.
- Fungsi terjadwal memakai kredit Netlify (komputasi fungsi dihitung per GB-jam). Pantau kredit setelah beberapa hari.
- Nomor produksi harus nomor yang tidak aktif di WhatsApp biasa. Verifikasi bisnis Meta mungkin diminta; belum dicoba untuk pengelola perorangan.
- Jangan pakai gateway tidak resmi (Baileys, whatsapp-web.js): melanggar ketentuan WhatsApp dan nomor bisa diblokir.
- Pengelola dapat melihat nomor, waktu, dan jumlah pengingat pengguna yang mengaktifkan. Sudah diungkap di persetujuan dan Kebijakan Privasi; tinjau oleh ahli hukum.
- Tes yang sudah dijalankan: SQL terhadap Postgres lokal, fungsi terhadap Graph API palsu, UI di browser. Belum diuji terhadap Meta asli.

## Penyimpanan data
Data disimpan tanpa enkripsi ujung ke ujung; akses dibatasi per akun oleh RLS. Pemilik project Supabase bisa membaca semuanya. Salinan di browser juga tidak dikunci.

## Sebelum peluncuran
- [ ] Halaman Kebijakan Privasi dan Ketentuan terisi dan ditinjau ahli hukum
- [ ] Redirect URL localhost dihapus; consent screen Google di Production
- [ ] "Confirm email", CAPTCHA, dan SMTP aktif
- [ ] Uji dengan dua akun: data akun A tidak tampil di akun B
- [ ] Uji Hapus akun dengan akun percobaan
- [ ] Site lama (`nebula1-t1sw`) dihapus; kunci lama dicabut
- [ ] Putuskan: tetap Gemini gratis (Google dapat memakai masukan) atau paket berbayar
- [ ] Jika memakai Pengingat WhatsApp: uji di nomor uji Meta, template disetujui dan kategorinya Utility, tarif dicek ulang
- [ ] Cadangan: paket gratis Supabase tidak menjamin cadangan dan bisa dijeda; pertimbangkan upgrade, dan anjurkan pengguna ekspor data berkala (menu Data)

// Pembantu notifikasi HP (Web Push).
import webpush from "web-push";

export const vapidReady = (env) =>
  !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.SUPABASE_URL && env.SUPABASE_ANON_KEY);

export const base = (env) => env.SUPABASE_URL.replace(/\/$/, "");

const ALLOWED = /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|google\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;

// Teks sengaja umum: layar kunci bisa dibaca orang lain, jadi tanpa judul tugas, nominal, atau isi curhat.
export function message(kind, due = 0, late = 0) {
  if (kind === "morning") {
    const part = [];
    if (due) part.push(`${due} tugas jatuh tempo hari ini`);
    if (late) part.push(`${late} tugas terlambat`);
    return { title: "NEBULA", body: `Ada ${part.join(" dan ")}.`, url: "/#today", tag: "nebula-pagi" };
  }
  if (kind === "evening") {
    return { title: "NEBULA", body: "Bagaimana harimu? Ruang ceritamu menunggu.", url: "/#curhat", tag: "nebula-malam" };
  }
  return { title: "NEBULA", body: "Notifikasi tes berhasil.", url: "/#today", tag: "nebula-tes" };
}

// Kirim ke satu perangkat. gone = alamat sudah mati dan boleh dihapus.
export async function send(env, sub, payload, impl = webpush) {
  if (!ALLOWED.test(sub.endpoint || "")) return { ok: false, gone: true, status: 0 };
  try {
    await impl.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      {
        TTL: 3 * 3600,
        urgency: "high",
        timeout: 6000,
        vapidDetails: {
          subject: env.VAPID_SUBJECT || env.URL || "mailto:admin@example.com",
          publicKey: env.VAPID_PUBLIC_KEY,
          privateKey: env.VAPID_PRIVATE_KEY,
        },
      }
    );
    return { ok: true, gone: false, status: 201 };
  } catch (e) {
    const status = e?.statusCode || 0;
    return { ok: false, gone: status === 404 || status === 410, status };
  }
}

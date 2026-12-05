// Netlify Scheduled Function: tiap 15 menit, kirim notifikasi yang jatuh tempo.
import { rpc } from "../lib/wa.mjs";
import { vapidReady, message, send } from "../lib/push.mjs";

export async function run(env, impl) {
  if (!vapidReady(env) || !env.PUSH_SERVER_SECRET || env.PUSH_SERVER_SECRET.length < 32) {
    console.error("push-send: belum dikonfigurasi");
    return null;
  }
  let rows;
  try { rows = await rpc(env, "push_claim", { p_secret: env.PUSH_SERVER_SECRET }); }
  catch (e) { console.error("push-send: gagal klaim", e?.message || e); return null; }
  rows = Array.isArray(rows) ? rows : [];
  const out = { total: rows.length, sent: 0, failed: 0, dropped: 0 };
  await Promise.all(rows.map(async (r) => {
    const res = await send(env, r, message(r.kind, r.due_today, r.overdue), impl);
    if (res.ok) { out.sent++; return; }
    out.failed++;
    console.error("push-send: gagal", r.kind, res.status);
    if (res.gone) {
      try { await rpc(env, "push_drop", { p_secret: env.PUSH_SERVER_SECRET, p_endpoint: r.endpoint }); out.dropped++; }
      catch (e) { console.error("push-send: gagal menghapus alamat mati", e?.message || e); }
    }
  }));
  console.log(`push-send: ${out.total} diklaim, ${out.sent} terkirim, ${out.failed} gagal, ${out.dropped} dihapus`);
  return out;
}

export default async () => { await run(process.env); };

export const config = { schedule: "*/15 * * * *" };

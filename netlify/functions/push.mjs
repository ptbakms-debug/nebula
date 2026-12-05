// GET  /.netlify/functions/push  -> kunci publik untuk mendaftarkan perangkat
// POST /.netlify/functions/push  -> notifikasi tes ke perangkat milik pengguna yang login
import { vapidReady, base, message, send } from "../lib/push.mjs";

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function handle(req, env, impl) {
  if (!vapidReady(env)) return json({ error: "server_not_configured" }, 503);
  if (req.method === "GET") return json({ key: env.VAPID_PUBLIC_KEY });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const auth = req.headers.get("authorization") || "";
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth)) return json({ error: "unauthorized" }, 401);
  let endpoint = "";
  try { endpoint = String((await req.json())?.endpoint || ""); } catch { return json({ error: "bad_request" }, 400); }
  if (!endpoint || endpoint.length > 1000) return json({ error: "bad_request" }, 400);

  // Dibaca dengan token pengguna: aturan RLS menjamin hanya perangkat miliknya yang terlihat.
  let r;
  try {
    r = await fetch(`${base(env)}/rest/v1/push_subs?select=endpoint,p256dh,auth&endpoint=eq.${encodeURIComponent(endpoint)}`, {
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: auth },
      signal: AbortSignal.timeout(3000),
    });
  } catch { return json({ error: "database_unavailable" }, 502); }
  if (r.status === 401 || r.status === 403) return json({ error: "unauthorized" }, 401);
  if (!r.ok) return json({ error: "database_unavailable" }, 502);
  const rows = await r.json();
  if (!Array.isArray(rows) || !rows.length) return json({ error: "not_registered" }, 404);

  const res = await send(env, rows[0], message("test"), impl);
  return res.ok ? json({ ok: true }) : json({ error: "send_failed", status: res.status }, 502);
}

export default async (req) => handle(req, process.env);

// Penerima Work Order (email WO / Microsoft Planner) -> tabel work_orders.
// Autentikasi: header x-wo-key harus sama dengan secret WO_WEBHOOK_KEY, atau cocok dengan
// hash SHA-256 kunci yang dipakai Gmail Apps Script (kunci aslinya tidak disimpan di sini).
// Judul task Planner "MECHANICAL ROTARY_Beam Pumping Unit_TLJ_2100465146" dan isi deskripsi
//   "Terdapat WO No 2100452488 dari tim Oil Production (x@y.com) tanggal 2026-07-22
//    "Judul pekerjaan"  Lokasi: ...  Jenis Equipment: ..." dibaca otomatis.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const KEY = Deno.env.get("WO_WEBHOOK_KEY") ?? "";
const KEY_HASH = "dc7f5f1a54dcee63c2cd132d581689d9ae1125b528723fa2c589dd227c7fb8cb";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const j = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, "0")).join("");
async function keyOk(k: string | null) {
  if (!k) return false;
  if (KEY && k === KEY) return true;
  return (await sha(k)) === KEY_HASH;
}
const str = (v: unknown): string => (v == null ? "" : typeof v === "string" ? v : Array.isArray(v) ? v.map(str).filter(Boolean).join(", ") : typeof v === "object" ? Object.values(v as Record<string, unknown>).map(str).filter(Boolean).join(", ") : String(v)).trim();
const ts = (v: unknown) => { const s = str(v); if (!s || s.startsWith("0001")) return null; const d = new Date(s); return isNaN(+d) ? null : d.toISOString(); };
const PRI: Record<string, string> = { "0": "Urgent", "1": "Urgent", "2": "Important", "3": "Important", "4": "Important", "5": "Medium", "6": "Medium", "7": "Medium", "8": "Low", "9": "Low", "10": "Low" };

// HTML email -> teks biasa
const plain = (s: string) => s.replace(/<(br|\/p|\/div|\/tr|\/li)[^>]*>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();
const line = (t: string, re: RegExp) => { const m = t.match(re); return m ? m[1].trim() : ""; };

export function parseWO(t: string) {
  const r: Record<string, string> = {};
  r.wo_no = line(t, /\bWO\s*(?:No\.?|Nomor|#)\s*[:.]?\s*(\d+)/i) || line(t, /\bWO\s*[:.]?\s*(\d{6,})/i) || line(t, /(?:^|[_\s])(\d{10})(?:$|[_\s])/m);
  // Judul task Planner: tim_equipment_lokasi_noWO
  const u = t.split("\n")[0].match(/^\s*([^_\n]+)_([^_\n]+)_([^_\n]+)_(\d+)\s*$/);
  if (u) { r.team = u[1].trim(); r.equipment = u[2].trim(); r.location = u[3].trim(); r.wo_no = r.wo_no || u[4]; }
  const m = t.match(/dari\s+(?:tim\s+)?([^\n(]+?)\s*\(\s*([^()\s]+@[^()\s]+)\s*\)/i);
  if (m) { r.requester = m[1].trim(); r.requester_email = m[2].trim(); }
  else r.requester = line(t, /dari\s+(?:tim\s+)?([^\n(]+?)\s+tanggal/i);
  r.wo_date = line(t, /tanggal\s*:?\s*(\d{4}-\d{2}-\d{2})/i);
  r.job = line(t, /["“”]([^"“”\n]{4,})["“”]/);
  // Judul task Planner lebih rapi; isi email bisa terpotong baris acak oleh Outlook.
  const flat = t.replace(/\s+/g, " ");
  r.location = r.location || line(flat, /Lokasi\s*:\s*(.+?)(?=\s+(?:Jenis\s+Equipment|Mohon|Equipment)\b|$)/i);
  r.equipment = r.equipment || line(flat, /Jenis\s+Equipment\s*:\s*(.+?)(?=\s+(?:Mohon|Lokasi)\b|$)/i);
  if (!r.job && u) r.job = r.equipment + " - " + r.location;
  return r;
}

function one(o: Record<string, any>) {
  const text = plain(str(o.description ?? o.notes ?? o.body ?? o.text ?? o.bodyPreview)).replace(/\s*If you want to unsubscribe[\s\S]*$/i, "").trim();
  const w = parseWO([str(o.title ?? o.subject ?? o.name), text].join("\n"));
  // No WO dipakai sebagai id supaya WO yang sama dari sumber berbeda tidak dobel.
  const id = (w.wo_no ? "WO-" + w.wo_no : "") || str(o.id ?? o.taskId ?? o.task_id) || str(o.messageId ?? o.internetMessageId);
  if (!id) return null;
  const p = str(o.priority ?? o.importance);
  const pct = Number(o.percentComplete ?? o.percent ?? 0) || 0;
  return {
    id,
    title: (w.job || str(o.title ?? o.subject ?? o.name)).slice(0, 500),
    plan: str(o.plan ?? o.planTitle ?? o.planId ?? w.team).slice(0, 200),
    bucket: str(o.bucket ?? o.bucketName ?? o.bucketId).slice(0, 200),
    priority: PRI[p] ?? (p.toLowerCase() === "high" ? "Urgent" : p.toLowerCase() === "normal" ? "" : p),
    percent: o.percentComplete == null && o.percent == null ? null : Math.max(0, Math.min(100, Math.round(pct))),
    start_at: ts(o.startDateTime ?? o.start),
    due_at: ts(o.dueDateTime ?? o.due),
    created_at: ts(o.createdDateTime ?? o.created ?? o.receivedDateTime) ?? (w.wo_date ? w.wo_date + "T00:00:00Z" : null),
    completed_at: ts(o.completedDateTime ?? o.completed),
    assignees: str(o.assignees ?? o.assignedTo).slice(0, 500),
    notes: text.slice(0, 8000),
    link: str(o.link ?? o.url ?? o.webLink),
    wo_no: w.wo_no || null,
    requester: w.requester || null,
    requester_email: w.requester_email || null,
    wo_date: w.wo_date || null,
    location: w.location || null,
    equipment: w.equipment || null,
    raw: o,
    updated_at: new Date().toISOString(),
  };
}

Deno.serve(async (req) => {
  if (req.method === "GET") return j(200, { ok: true, service: "wo-webhook" });
  if (req.method !== "POST") return j(405, { error: "POST saja" });
  if (!(await keyOk(req.headers.get("x-wo-key")))) return j(401, { error: "kunci salah" });
  let body: any;
  try { body = await req.json(); } catch { return j(400, { error: "body harus JSON" }); }
  const list = (Array.isArray(body) ? body : Array.isArray(body?.value) ? body.value : [body]).map(one).filter(Boolean);
  if (!list.length) return j(400, { error: "tidak ada id task / No WO" });
  // Kolom kosong tidak dikirim, supaya update (mis. task selesai) tidak menghapus data yang sudah ada.
  for (const row of list as Record<string, unknown>[]) {
    const clean = Object.fromEntries(Object.entries(row).filter(([k, v]) => k === "id" || (v !== null && v !== "")));
    const { error } = await sb.from("work_orders").upsert(clean, { onConflict: "id" });
    if (error) return j(500, { error: error.message });
  }
  return j(200, { ok: true, saved: list.length, ids: list.map((x: any) => x.id) });
});

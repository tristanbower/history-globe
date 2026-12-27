// Reader reports. POST is public: it saves one report to the private Blob store.
// GET and DELETE need REPORTS_KEY: list waiting reports, and mark one as filed. Used by tools/reports.mjs.
import { put, list, get, del } from "@vercel/blob";
import { randomBytes, timingSafeEqual } from "node:crypto";

const LIMITS = { wrong: 2000, subject: 160, year: 40, fix: 2000, name: 80 };
const HOUR = 3600e3, PER_PERSON = 8, PER_INSTANCE = 60; // best effort: counters live in memory, so they reset when the function restarts
const seen = new Map();
const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

function tooMany(key, max) {
  const now = Date.now(), hits = (seen.get(key) || []).filter(t => now - t < HOUR);
  if (seen.size > 5000) seen.clear();
  if (hits.length < max) hits.push(now); else return true;
  seen.set(key, hits); return false;
}
function allowed(req) {
  const want = Buffer.from(`Bearer ${process.env.REPORTS_KEY || ""}`), got = Buffer.from(req.headers.get("authorization") || "");
  return !!process.env.REPORTS_KEY && want.length === got.length && timingSafeEqual(want, got);
}

export async function POST(req) {
  const site = new URL(req.url).host, from = req.headers.get("origin");
  if (from && new URL(from).host !== (req.headers.get("x-forwarded-host") || site)) return json({ error: "Reports can only be sent from the globe." }, 403);
  const raw = await req.text(); if (raw.length > 12000) return json({ error: "That is too long. Please shorten it." }, 413);
  let b; try { b = JSON.parse(raw); } catch { /* handled below */ } if (!b || typeof b !== "object") return json({ error: "That report could not be read." }, 400);
  if (b.website) return json({ ok: true }); // hidden field, only bots fill it in
  const r = {}; for (const k in LIMITS) r[k] = (typeof b[k] === "string" ? b[k] : "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, LIMITS[k]);
  if (r.wrong.length < 3) return json({ error: "Please say what is wrong." }, 400);
  if (typeof b.view === "string" && /^#[\w=&-]{1,140}$/.test(b.view)) r.view = b.view;
  if (tooMany(req.headers.get("x-real-ip") || "?", PER_PERSON) || tooMany("all", PER_INSTANCE)) return json({ error: "That is a lot of reports at once. Please try again in an hour." }, 429);
  r.at = new Date().toISOString(); r.id = `${r.at.slice(0, 19).replace(/\D/g, "")}-${randomBytes(4).toString("hex")}`;
  try { await put(`waiting/${r.id}.json`, JSON.stringify(r), { access: "private", contentType: "application/json" }); }
  catch (e) { console.error("report not saved", e); return json({ error: "The report could not be saved." }, 502); }
  return json({ ok: true, id: r.id }, 201);
}

const read = async path => { const f = await get(path, { access: "private" }); return f?.statusCode === 200 ? JSON.parse(await new Response(f.stream).text()) : null; };

export async function GET(req) {
  if (!allowed(req)) return json({ error: "Not allowed." }, 401);
  const box = new URL(req.url).searchParams.get("box") === "filed" ? "filed/" : "waiting/";
  const { blobs, hasMore } = await list({ prefix: box, limit: 100 });
  return json({ reports: (await Promise.all(blobs.map(b => read(b.pathname)))).filter(Boolean), hasMore });
}

export async function DELETE(req) {
  if (!allowed(req)) return json({ error: "Not allowed." }, 401);
  const q = new URL(req.url).searchParams, id = q.get("id") || ""; if (!/^\d{14}-[0-9a-f]{8}$/.test(id)) return json({ error: "Bad id." }, 400);
  const r = await read(`waiting/${id}.json`); if (!r) return json({ error: "No such report." }, 404);
  if (q.get("discard") !== "1") await put(`filed/${id}.json`, JSON.stringify({ ...r, issue: Number(q.get("issue")) || undefined }), { access: "private", contentType: "application/json", allowOverwrite: true });
  await del(`waiting/${id}.json`); return json({ ok: true });
}

// Monroe Buff — Monroe-area scanner board. Cloudflare Worker entry (D1 binding "DB", assets "ASSETS").
// No secrets live in this file: the ingest token is checked by its SHA-256, and the VAPID
// private key is stored in D1 (set once through the authenticated /api/admin/vapid route).

const TOKEN_SHA256 = "ae37f4e4767ae0bc65a7c19c9c21b78e497f4097119928b49dc188357b0cb55a";
const VAPID_PUBLIC = "BP9aYrLPACndNDYspdFK7slWraeNc8BWvd-OvK4cnluxXxAwrzzZRQZ3PjQyBwTsZx4j_M4Q6a-H-p_WpJX03IE";
const VAPID_SUBJECT = "mailto:sruly.scanner@mail.tab.bot";
const KINDS = { fire: "🚒", ems: "🚑", police: "🚓", other: "📟" };
const KIND_PIC = { fire: "/icons/kind-fire.png", ems: "/icons/kind-ems.png", police: "/icons/kind-police.png" }; // per-kind push icon (Android/desktop; iPhone shows the app icon)
// real per-agency vehicle photos (Sruly's own, Oct 20) — keep in step with APIC in app.js
const AGENCY_PIC = [
  ["police", /\b(State Police|NYSP|State Troopers?|Troopers?|Troop [A-Z]|2F\d+)\b/i, "/icons/ag-nysp.png"],
  ["police", /\bSheriff/i, "/icons/ag-sheriff.png"],
  ["police", /\bWoodbury\b.*\b(PD|Police)\b/i, "/icons/ag-woodbury-pd.png"],
  ["ems", /\b(KJ|Kiryas Joel|Hatz[ao]l[ao]h)\b/i, "/icons/ag-kj-ems.png"],
  ["fire", /\b(KJ ?FD|KJ Fire|Kiryas Joel)\b/i, "/icons/ag-kjfd.png"],
  ["ems", /\bWoodbury\b.*\b(EMS|Ambulance|ALS|BLS)\b|\bWO2\d\d\b/i, "/icons/ag-woodbury-ems.png"],
  ["fire", /\bMonroe\b.*\b(FD|Fire)\b/i, "/icons/ag-monroe-fd.png"],
  ["ems", /\bMonroe\b.*\b(EMS|Ambulance|ALS|BLS)\b|\bMM4\d\d\b/i, "/icons/ag-monroe-ems.png"],
];
const PUSH_KRX = { ems: /\b(EMS|ALS|BLS|Ambulance|Paramedics?|Medics?|Hatz[ao]l[ao]h)\b/i, police: /\b(PD|Police|Sheriff|NYSP|State Police|Troopers?)\b/i, fire: /\b(FD|Fire|KJFD)\b/i };
function pushIcon(c) {
  const kind = c.kind;
  if (!KIND_PIC[kind]) return "";
  const parts = String(c.agency || "").split(/\s+\+\s+/);
  const p = parts.find((x) => PUSH_KRX[kind].test(x)) || parts[0] || "";
  for (const [k, rx, src] of AGENCY_PIC) if (k === kind && rx.test(p)) return src;
  return KIND_PIC[kind];
}

const DEFAULT_DEPTS = [
  ["kjfd", "KJFD", "KJFD|KJ FD|KJ Fire|Kiryas Joel Fire|Kiryas Joel FD"],
  ["kj-ems", "KJ EMS", "KJ EMS|KJ ALS|Kiryas Joel EMS|Kiryas Joel Ambulance"],
  ["monroe-pd", "Monroe PD", "Monroe PD|Monroe Police"],
  ["monroe-fd", "Monroe FD", "Monroe FD|Monroe Fire"],
  ["monroe-ems", "Monroe EMS", "Monroe EMS|Monroe Ambulance"],
  ["nysp", "NY State Police", "State Police|NYSP|Trooper"],
  ["woodbury-pd", "Woodbury PD", "Woodbury PD|Woodbury Police"],
  ["woodbury-fd", "Woodbury FD", "Woodbury FD|Woodbury Fire"],
  ["woodbury-ems", "Woodbury EMS", "Woodbury EMS|Woodbury Ambulance"],
  ["bg-pd", "Blooming Grove PD", "Blooming Grove PD|BG PD|Blooming Grove Police"],
  ["bg-ems", "Blooming Grove EMS", "Blooming Grove EMS|BG EMS|Blooming Grove Ambulance"],
];

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS calls (id TEXT PRIMARY KEY, created_at INTEGER, updated_at INTEGER, time TEXT, agency TEXT, kind TEXT, text TEXT, address TEXT, address_sure INTEGER, recording_url TEXT, test INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS updates (id TEXT PRIMARY KEY, call_id TEXT, created_at INTEGER, time TEXT, text TEXT, recording_url TEXT)`,
  `CREATE INDEX IF NOT EXISTS updates_call ON updates(call_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS calls_created ON calls(created_at)`,
  `CREATE TABLE IF NOT EXISTS subs (endpoint TEXT PRIMARY KEY, p256dh TEXT, auth TEXT, created_at INTEGER, last_ok INTEGER, fails INTEGER DEFAULT 0, ua TEXT, label TEXT)`,
  `CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, call_id TEXT, created_at INTEGER, name TEXT, w INTEGER, h INTEGER, size INTEGER, type TEXT)`,
  `CREATE INDEX IF NOT EXISTS photos_call ON photos(call_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, token_hash TEXT UNIQUE, name TEXT, phone TEXT, status TEXT, admin INTEGER DEFAULT 0, created_at INTEGER, decided_at INTEGER, last_seen INTEGER, ua TEXT, muted INTEGER DEFAULT 0, mute_kinds TEXT DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS depts (id TEXT PRIMARY KEY, name TEXT, match TEXT, sort INTEGER, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS audio (id TEXT PRIMARY KEY, call_id TEXT, update_id TEXT, created_at INTEGER, type TEXT, size INTEGER, url TEXT)`,
  `CREATE INDEX IF NOT EXISTS audio_call ON audio(call_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS videos (id TEXT PRIMARY KEY, call_id TEXT, dept_id TEXT, created_at INTEGER, name TEXT, device_id TEXT, size INTEGER, type TEXT, status TEXT, upload_id TEXT, part_size INTEGER)`,
  `CREATE INDEX IF NOT EXISTS videos_call ON videos(call_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS videos_dept ON videos(dept_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS media_depts (media_type TEXT, media_id TEXT, dept_id TEXT, PRIMARY KEY(media_type, media_id, dept_id))`,
  `CREATE INDEX IF NOT EXISTS media_depts_dept ON media_depts(dept_id, media_type)`,
  `CREATE TABLE IF NOT EXISTS transcripts (id TEXT PRIMARY KEY, device_id TEXT, created_at INTEGER, type TEXT, size INTEGER, status TEXT, text TEXT, error TEXT, claimed_at INTEGER, done_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS transcripts_status ON transcripts(status, created_at)`,
  `CREATE TABLE IF NOT EXISTS geocache (k TEXT PRIMARY KEY, lat REAL, lon REAL, label TEXT, ts INTEGER)`,
  `CREATE TABLE IF NOT EXISTS geoq (k TEXT PRIMARY KEY, data TEXT, ts INTEGER)`,
  `CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, call_id TEXT, source TEXT, kind TEXT, r2_key TEXT, url TEXT, type TEXT, size INTEGER, w INTEGER, h INTEGER, caption TEXT, post_link TEXT, posted_at INTEGER, created_at INTEGER, corner TEXT, poster_key TEXT)`,
  `CREATE INDEX IF NOT EXISTS media_call ON media(call_id, source, posted_at)`,
];
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
  const cols = (await env.DB.prepare("PRAGMA table_info(subs)").all()).results.map((r) => r.name);
  if (!cols.includes("device_id")) await env.DB.prepare("ALTER TABLE subs ADD COLUMN device_id TEXT").run();
  const pcols = (await env.DB.prepare("PRAGMA table_info(photos)").all()).results.map((r) => r.name);
  if (!pcols.includes("dept_id")) await env.DB.prepare("ALTER TABLE photos ADD COLUMN dept_id TEXT").run();
  if (!pcols.includes("device_id")) await env.DB.prepare("ALTER TABLE photos ADD COLUMN device_id TEXT").run();
  const ccols = (await env.DB.prepare("PRAGMA table_info(calls)").all()).results.map((r) => r.name);
  if (!ccols.includes("text_yi")) await env.DB.prepare("ALTER TABLE calls ADD COLUMN text_yi TEXT").run();
  if (!ccols.includes("source")) await env.DB.prepare("ALTER TABLE calls ADD COLUMN source TEXT").run();
  if (!ccols.includes("added_by")) await env.DB.prepare("ALTER TABLE calls ADD COLUMN added_by TEXT").run();
  if (!ccols.includes("added_admin")) await env.DB.prepare("ALTER TABLE calls ADD COLUMN added_admin INTEGER DEFAULT 0").run();
  if (!ccols.includes("device_id")) await env.DB.prepare("ALTER TABLE calls ADD COLUMN device_id TEXT").run();
  if (!ccols.includes("voice_type")) await env.DB.prepare("ALTER TABLE calls ADD COLUMN voice_type TEXT").run();
  const ucols = (await env.DB.prepare("PRAGMA table_info(updates)").all()).results.map((r) => r.name);
  if (!ucols.includes("text_yi")) await env.DB.prepare("ALTER TABLE updates ADD COLUMN text_yi TEXT").run();
  if (!ucols.includes("added_by")) await env.DB.prepare("ALTER TABLE updates ADD COLUMN added_by TEXT").run();
  if (!ucols.includes("device_id")) await env.DB.prepare("ALTER TABLE updates ADD COLUMN device_id TEXT").run();
  const dcols = (await env.DB.prepare("PRAGMA table_info(devices)").all()).results.map((r) => r.name);
  if (!dcols.includes("notify_updates")) await env.DB.prepare("ALTER TABLE devices ADD COLUMN notify_updates INTEGER DEFAULT 0").run();
  const nd = await env.DB.prepare("SELECT COUNT(*) AS n FROM depts").first();
  if (!nd.n && !(await getConfig(env, "depts_seeded"))) {
    const now = Date.now();
    await env.DB.batch(DEFAULT_DEPTS.map(([id, name, match], i) => env.DB.prepare("INSERT OR IGNORE INTO depts(id,name,match,sort,created_at) VALUES(?,?,?,?,?)").bind(id, name, match, i, now)));
    await setConfig(env, "depts_seeded", "1");
  }
  const vcols = (await env.DB.prepare("PRAGMA table_info(videos)").all()).results.map((r) => r.name);
  if (!ccols.includes("lat")) await env.DB.prepare("ALTER TABLE calls ADD COLUMN lat REAL").run();
  if (!ccols.includes("lon")) await env.DB.prepare("ALTER TABLE calls ADD COLUMN lon REAL").run();
  if (!ccols.includes("geo_src")) await env.DB.prepare("ALTER TABLE calls ADD COLUMN geo_src TEXT").run();
  if (!vcols.includes("corner")) await env.DB.prepare("ALTER TABLE videos ADD COLUMN corner TEXT DEFAULT 'br'").run();
  if (!(await getConfig(env, "media_tags_v1"))) {
    // one-time: existing photos/videos keep the departments they were auto-matched to (agency words / uploaded into a dept)
    const depts = (await env.DB.prepare("SELECT * FROM depts").all()).results;
    const st = [];
    for (const d of depts) {
      const { where, vals } = deptWhere(d);
      st.push(env.DB.prepare(`INSERT OR IGNORE INTO media_depts(media_type,media_id,dept_id) SELECT 'photo', p.id, ? FROM photos p LEFT JOIN calls c ON c.id=p.call_id WHERE ${where}`).bind(d.id, ...vals));
      st.push(env.DB.prepare(`INSERT OR IGNORE INTO media_depts(media_type,media_id,dept_id) SELECT 'video', p.id, ? FROM videos p LEFT JOIN calls c ON c.id=p.call_id WHERE ${where}`).bind(d.id, ...vals));
    }
    if (st.length) await env.DB.batch(st);
    await setConfig(env, "media_tags_v1", String(Date.now()));
  }
  schemaReady = true;
}

const enc = new TextEncoder();
function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}
function b64u(bytes) {
  let s = "";
  const b = new Uint8Array(bytes);
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64uDecode(str) {
  const s = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function concat(...arrs) {
  const len = arrs.reduce((n, a) => n + a.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const a of arrs) { out.set(a, o); o += a.length; }
  return out;
}
async function sha256hex(s) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  return [...d].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function authed(req) {
  const h = req.headers.get("x-ingest-token") || (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!h) return false;
  return (await sha256hex(h.trim())) === TOKEN_SHA256;
}
async function getConfig(env, k) {
  const r = await env.DB.prepare("SELECT v FROM config WHERE k=?").bind(k).first();
  return r ? r.v : null;
}
async function setConfig(env, k, v) {
  if (v === null || v === undefined || v === "") return env.DB.prepare("DELETE FROM config WHERE k=?").bind(k).run();
  return env.DB.prepare("INSERT INTO config(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(k, String(v)).run();
}
// mk26: the device token also lives in a server-set, first-party HttpOnly cookie, so a phone that
// loses its localStorage (iOS storage eviction, Safari vs home-screen app) stays logged in.
const DEV_COOKIE_MAX_AGE = 34560000; // 400 days, refreshed on every app open
function devCookie(tok, maxAge = DEV_COOKIE_MAX_AGE) {
  return `mb_dev=${tok}; Path=/; Max-Age=${maxAge}; Secure; SameSite=Lax; HttpOnly`;
}
function cookieTok(req) {
  const m = (req.headers.get("cookie") || "").match(/(?:^|;\s*)mb_dev=([^;]*)/);
  if (!m) return "";
  try { return decodeURIComponent(m[1]).trim(); } catch (e) { return ""; }
}
const reqDev = new WeakMap(); // req -> { tok, d } for the device this request authenticated as
async function getDevice(req, env, url) {
  const tok = (req.headers.get("x-device") || (url && url.searchParams.get("d")) || cookieTok(req) || "").trim();
  if (!tok) return null;
  const d = await env.DB.prepare("SELECT * FROM devices WHERE token_hash=?").bind(await sha256hex(tok)).first();
  if (d) reqDev.set(req, { tok, d });
  if (d && (!d.last_seen || Date.now() - d.last_seen > 300000)) {
    await env.DB.prepare("UPDATE devices SET last_seen=? WHERE id=?").bind(Date.now(), d.id).run();
  }
  return d;
}
const isApproved = (d) => !!d && d.status === "approved";
async function isAdmin(req, env, url) {
  if (await authed(req)) return true;
  const d = await getDevice(req, env, url);
  return isApproved(d) && !!d.admin;
}
function denied(d) {
  return json({ error: d ? "not_approved" : "device_required", status: d ? d.status : null }, d ? 403 : 401);
}
async function accessOk_unused(req, env) {
  const code = await getConfig(env, "access_code");
  if (!code) return true;
  const given = (req.headers.get("x-access-code") || new URL(req.url).searchParams.get("code") || "").trim().toLowerCase();
  return given === code.trim().toLowerCase();
}

// ---------- Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID) on WebCrypto ----------
async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, len * 8));
}
export async function encryptPayload(p256dh, authSecret, payload) {
  const uaPub = b64uDecode(p256dh);
  const auth = b64uDecode(authSecret);
  const local = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", local.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(auth, secret, concat(enc.encode("WebPush: info\0"), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const plain = concat(typeof payload === "string" ? enc.encode(payload) : payload, new Uint8Array([2]));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, plain));
  const header = new Uint8Array(16 + 4 + 1 + 65);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = 65;
  header.set(asPub, 21);
  return concat(header, ct);
}
let vapidKeyCache = null;
async function vapidKey(env) {
  if (vapidKeyCache) return vapidKeyCache;
  const jwk = await getConfig(env, "vapid_private_jwk");
  if (!jwk) return null;
  vapidKeyCache = await crypto.subtle.importKey("jwk", JSON.parse(jwk), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return vapidKeyCache;
}
export async function vapidJwt(key, audience, subject) {
  const header = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(enc.encode(JSON.stringify({ aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(header + "." + body));
  return header + "." + body + "." + b64u(sig);
}
async function sendOne(env, key, sub, payload) {
  const url = new URL(sub.endpoint);
  const jwt = await vapidJwt(key, url.origin, VAPID_SUBJECT);
  const body = await encryptPayload(sub.p256dh, sub.auth, payload);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      authorization: `vapid t=${jwt}, k=${VAPID_PUBLIC}`,
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      ttl: "86400",
      urgency: "high",
    },
    body,
  });
  const words = res.ok ? "" : (await res.text()).slice(0, 300);
  const now = Date.now();
  if (res.status === 404 || res.status === 410) {
    await env.DB.prepare("DELETE FROM subs WHERE endpoint=?").bind(sub.endpoint).run();
  } else if (res.ok) {
    await env.DB.prepare("UPDATE subs SET last_ok=?, fails=0 WHERE endpoint=?").bind(now, sub.endpoint).run();
  } else {
    await env.DB.prepare("UPDATE subs SET fails=fails+1 WHERE endpoint=?").bind(sub.endpoint).run();
  }
  return { host: url.host, status: res.status, words };
}
// mk27: adminsOnly = true → admins only; "updates" → admins plus devices that opted in to update pushes (notify_updates=1)
async function pushAll(env, payloadObj, onlyEndpoint, adminsOnly, kind, excludeDevice) {
  const key = await vapidKey(env);
  if (!key) return { sent: 0, failed: 0, removed: 0, error: "vapid key not set" };
  let subs = onlyEndpoint
    ? (await env.DB.prepare("SELECT * FROM subs WHERE endpoint=?").bind(onlyEndpoint).all()).results
    : (await env.DB.prepare(`SELECT s.* FROM subs s JOIN devices d ON d.id=s.device_id WHERE d.status='approved'${adminsOnly === "updates" ? " AND (d.admin=1 OR COALESCE(d.notify_updates,0)=1)" : adminsOnly ? " AND d.admin=1" : ""}${kind ? " AND COALESCE(d.muted,0)=0 AND (',' || COALESCE(d.mute_kinds,'') || ',') NOT LIKE ?" : ""}`).bind(...(kind ? [`%,${kind},%`] : [])).all()).results;
  if (excludeDevice) subs = subs.filter((s) => s.device_id !== excludeDevice); // the phone that posted it gets no push
  const payload = JSON.stringify(payloadObj);
  const results = await Promise.allSettled(subs.map((s) => sendOne(env, key, s, payload)));
  const out = { subscribers: subs.length, sent: 0, failed: 0, removed: 0, results: [] };
  for (const r of results) {
    if (r.status === "fulfilled") {
      const v = r.value;
      out.results.push(v);
      if (v.status >= 200 && v.status < 300) out.sent++;
      else if (v.status === 404 || v.status === 410) out.removed++;
      else out.failed++;
    } else {
      out.failed++;
      out.results.push({ error: String(r.reason) });
    }
  }
  return out;
}

// ---------- data ----------
function cleanStr(v, max = 2000) {
  if (v === null || v === undefined) return "";
  return String(v).slice(0, max).trim();
}
function nyTime(ms) {
  return new Date(ms).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
}
function newId() { return b64u(crypto.getRandomValues(new Uint8Array(9))); }

function nyOffsetMs(t) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const wall = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return wall - Math.floor(t / 1000) * 1000;
}
function nyMidnight(y, mo, d) {
  const guess = Date.UTC(y, mo - 1, d, 5); // ~midnight ET, before any 2 AM DST switch
  return Date.UTC(y, mo - 1, d) - nyOffsetMs(guess);
}
function nyDayBounds(ymd) {
  const mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || "");
  if (!mt) return null;
  const y = +mt[1], mo = +mt[2], d = +mt[3];
  const nx = new Date(Date.UTC(y, mo - 1, d + 1));
  return [nyMidnight(y, mo, d), nyMidnight(nx.getUTCFullYear(), nx.getUTCMonth() + 1, nx.getUTCDate())];
}
async function listCalls(env, limit, f = {}) {
  const where = [], vals = [];
  if (f.kind && KINDS[f.kind]) { where.push("c.kind=?"); vals.push(f.kind); }
  if (f.agency) {
    const terms = f.agency.split("|").map((t) => t.trim()).filter(Boolean).slice(0, 8);
    if (terms.length) { where.push("(" + terms.map(() => "c.agency LIKE ?").join(" OR ") + ")"); for (const t of terms) vals.push(`%${t}%`); }
  }
  if (f.q) {
    for (const word of f.q.split(/\s+/).filter(Boolean).slice(0, 6)) {
      where.push("(c.agency LIKE ? OR c.text LIKE ? OR c.address LIKE ? OR EXISTS (SELECT 1 FROM updates u2 WHERE u2.call_id=c.id AND u2.text LIKE ?))");
      const like = `%${word}%`; vals.push(like, like, like, like);
    }
  }
  if (f.before) { where.push("c.created_at<?"); vals.push(f.before); }
  if (f.day) { where.push("c.created_at>=? AND c.created_at<?"); vals.push(f.day[0], f.day[1]); }
  const sql = `SELECT c.* FROM calls c ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY c.created_at DESC LIMIT ?`;
  const calls = (await env.DB.prepare(sql).bind(...vals, limit).all()).results;
  if (!calls.length) return [];
  const ids = calls.map((c) => c.id);
  const ph = ids.map(() => "?").join(",");
  const ups = (await env.DB.prepare(`SELECT * FROM updates WHERE call_id IN (${ph}) ORDER BY created_at ASC`).bind(...ids).all()).results;
  const by = {};
  for (const u of ups) (by[u.call_id] ||= []).push(u);
  const phs = (await env.DB.prepare(`SELECT id, call_id, created_at, name, w, h, device_id FROM photos WHERE call_id IN (${ph}) ORDER BY created_at ASC`).bind(...ids).all()).results;
  const pby = {};
  for (const x of phs) { const { device_id, ...rest } = x; (pby[x.call_id] ||= []).push({ ...rest, name: f.admin ? rest.name : "", mine: !!(f.me && device_id && device_id === f.me) }); }
  const aus = (await env.DB.prepare(`SELECT id, call_id, update_id, url FROM audio WHERE call_id IN (${ph}) ORDER BY created_at ASC`).bind(...ids).all()).results;
  const vds = (await env.DB.prepare(`SELECT id, call_id, created_at, name, size, type, corner, device_id FROM videos WHERE status='ready' AND call_id IN (${ph}) ORDER BY created_at ASC`).bind(...ids).all()).results;
  const vby = {};
  for (const v of vds) (vby[v.call_id] ||= []).push({ id: v.id, created_at: v.created_at, name: f.admin ? v.name : "", size: v.size, type: v.type, corner: v.corner || "br", mine: !!(f.me && v.device_id && v.device_id === f.me) });
  const mds = (await env.DB.prepare(`SELECT id, call_id, source, kind, poster_key FROM media WHERE call_id IN (${ph}) ORDER BY posted_at ASC, id ASC`).bind(...ids).all()).results;
  const mby = {};
  for (const x of mds) {
    const o = ((mby[x.call_id] ||= {})[x.source] ||= { n: 0, np: 0, nv: 0, thumb: "" });
    o.n++; x.kind === "video" ? o.nv++ : o.np++;
    if (!o.thumb && (x.kind === "photo" || x.poster_key)) o.thumb = x.id;
  }
  const callAudio = {}, updAudio = {};
  for (const x of aus) {
    const src = x.url || `/api/audio/${x.id}`;
    if (x.update_id) updAudio[x.update_id] = src; else callAudio[x.call_id] = src;
  }
  return calls.map(({ device_id, voice_type, ...c }) => ({ ...c, mine: !!(f.me && device_id && device_id === f.me), voice: !!(f.admin && voice_type), address_sure: !!c.address_sure, test: !!c.test, added_admin: !!c.added_admin, added_by: f.admin ? c.added_by : "", audio: callAudio[c.id] || "",
    updates: (by[c.id] || []).map(({ device_id: ud, added_by, ...u }) => ({ ...u, text: f.admin ? u.text : String(u.text || "").replace(/^📣 [^:\n]{1,40}: /, ""), ...(f.admin && added_by ? { added_by } : {}), mine: !!(f.me && ud && ud === f.me), audio: updAudio[u.id] || "" })), photos: pby[c.id] || [], videos: vby[c.id] || [], media_src: mby[c.id] || {} }));
}
function deptWhere(d) {
  const terms = (d.match || d.name || "").split("|").map((t) => t.trim()).filter(Boolean).slice(0, 10);
  const vals = [d.id];
  let where = "p.dept_id=?";
  if (terms.length) {
    where += " OR (p.call_id IS NOT NULL AND (" + terms.map(() => "c.agency LIKE ?").join(" OR ") + "))";
    for (const t of terms) vals.push(`%${t}%`);
  }
  return { where: "(" + where + ")", vals };
}
// ---- department tags per photo/video ----
const CORNER_OK = new Set(["br", "bl", "tr", "tl", "none"]); // "none": the video already shows the Monroe Buff sticker
const cleanCorner = (s) => (CORNER_OK.has(String(s || "")) ? String(s) : "br");
async function autoDeptIds(env, agency) {
  const a = String(agency || "").toLowerCase();
  if (!a) return [];
  const depts = (await env.DB.prepare("SELECT id, name, match FROM depts").all()).results;
  return depts.filter((d) => (d.match || d.name || "").split("|").map((t) => t.trim().toLowerCase()).filter(Boolean).some((t) => a.includes(t))).map((d) => d.id);
}
function parseDeptList(v) {
  // null/undefined = not given (auto); "" or [] = none
  if (v === undefined || v === null) return null;
  const arr = Array.isArray(v) ? v : String(v).split(",");
  return [...new Set(arr.map((x) => String(x).trim()).filter((x) => /^[A-Za-z0-9_-]{1,60}$/.test(x)))].slice(0, 30);
}
async function setMediaDepts(env, type, id, ids) {
  let good = [];
  if (ids.length) {
    const have = new Set((await env.DB.prepare("SELECT id FROM depts").all()).results.map((d) => d.id));
    good = ids.filter((x) => have.has(x));
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM media_depts WHERE media_type=? AND media_id=?").bind(type, id),
    ...good.map((d) => env.DB.prepare("INSERT OR IGNORE INTO media_depts(media_type,media_id,dept_id) VALUES(?,?,?)").bind(type, id, d)),
  ]);
  return good;
}
async function tagNewMedia(env, type, id, given, callAgency, deptId) {
  const ids = deptId ? [deptId] : given !== null ? given : await autoDeptIds(env, callAgency);
  return setMediaDepts(env, type, id, ids);
}
const tagWhere = (type) => `p.id IN (SELECT media_id FROM media_depts WHERE media_type='${type}' AND dept_id=?)`;
function callPush(c, update) {
  const emoji = KINDS[c.kind] || KINDS.other;
  const agParts = String(c.agency || "").split(/\s+\+\s+/).map((x) => x.trim()).filter(Boolean); // several departments are stored joined with " + "
  const ag = agParts.length > 1 ? agParts.join(" · ") : c.agency;
  const title = update
    ? `↳ ${emoji} ${ag} — ${update.time}`
    : `${emoji} ${ag} — ${c.time}`;
  const addr = c.address ? `${c.address}${c.address_sure ? "" : " (not sure)"}` : "";
  const body = update ? `${String(update.text || "").replace(/^📣 [^:\n]{1,40}: /, "")}${addr ? "\n" + addr : ""}` : `${c.text}${addr ? "\n" + addr : ""}`;
  return { title: (c.test ? "TEST " : "") + title, body, tag: "call-" + c.id, url: `/?call=${encodeURIComponent(c.id)}`, call_id: c.id, renotify: true, kind: c.kind || "other", ...(pushIcon(c) ? { icon: pushIcon(c) + "?v=mk27" } : {}) };
}


// ---- videos (R2 multipart so 50–200 MB iPhone videos fit under the per-request body limit) ----
const VIDEO_MAX = 200 * 1024 * 1024;
const VIDEO_PART = 10 * 1024 * 1024; // R2 wants equal-size parts (last may be smaller), each >= 5 MiB
const VIDEO_SINGLE_MAX = 90 * 1024 * 1024;
const VIDEO_TOO_BIG = "Video is too big (200 MB max). Trim it in Photos (Edit → drag the ends) and try again.";
function videoType(req, url, b) {
  let t = String(b ? (b.type || "") : (url && url.searchParams.get("type")) || (req.headers.get("content-type") || "")).split(";")[0].trim().toLowerCase();
  const name = String((b && b.filename) || (url && url.searchParams.get("filename")) || "").toLowerCase();
  if (!t || t === "application/octet-stream") t = /\.mov$/.test(name) ? "video/quicktime" : /\.(mp4|m4v)$/.test(name) ? "video/mp4" : /\.webm$/.test(name) ? "video/webm" : t;
  if (t === "video/x-m4v" || t === "video/m4v") t = "video/mp4";
  if (t === "video/mov") t = "video/quicktime";
  return /^video\/(mp4|quicktime|webm|3gpp|3gpp2|x-matroska|mpeg|ogg)$/.test(t) ? t : "";
}
async function serveRange(req, env, key, fallbackType, cache) {
  const m = req.method;
  const head = await env.FILES.head(key);
  if (!head) return new Response("Not found", { status: 404 });
  const size = head.size;
  const type = (head.httpMetadata && head.httpMetadata.contentType) || fallbackType;
  const base = { "content-type": type, "accept-ranges": "bytes", "cache-control": cache || "private, max-age=31536000, immutable", etag: head.httpEtag };
  const range = req.headers.get("range");
  const rm = range && range.match(/bytes=(\d*)-(\d*)/);
  if (rm && (rm[1] !== "" || rm[2] !== "")) {
    let start, end;
    if (rm[1] === "") { const n = parseInt(rm[2], 10); start = Math.max(0, size - n); end = size - 1; }
    else { start = parseInt(rm[1], 10); end = rm[2] === "" ? size - 1 : Math.min(parseInt(rm[2], 10), size - 1); }
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    const obj = m === "HEAD" ? null : await env.FILES.get(key, { range: { offset: start, length: end - start + 1 } });
    return new Response(obj ? obj.body : null, { status: 206, headers: { ...base, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  const obj = m === "HEAD" ? null : await env.FILES.get(key);
  return new Response(obj ? obj.body : null, { status: 200, headers: { ...base, "content-length": String(size) } });
}
async function serveRanged(env, req, m, key, cacheCtl) {
  const head = await env.FILES.head(key);
  if (!head) return new Response("Not found", { status: 404 });
  const size = head.size;
  const type = (head.httpMetadata && head.httpMetadata.contentType) || "audio/mp4";
  const base = { "content-type": type, "accept-ranges": "bytes", "cache-control": cacheCtl };
  const range = req.headers.get("range");
  const rm = range && range.match(/bytes=(\d*)-(\d*)/);
  if (rm && (rm[1] !== "" || rm[2] !== "")) {
    let start, end;
    if (rm[1] === "") { const n = parseInt(rm[2], 10); start = Math.max(0, size - n); end = size - 1; }
    else { start = parseInt(rm[1], 10); end = rm[2] === "" ? size - 1 : Math.min(parseInt(rm[2], 10), size - 1); }
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    const obj = m === "HEAD" ? null : await env.FILES.get(key, { range: { offset: start, length: end - start + 1 } });
    return new Response(obj ? obj.body : null, { status: 206, headers: { ...base, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  const obj = m === "HEAD" ? null : await env.FILES.get(key);
  return new Response(obj ? obj.body : null, { status: 200, headers: { ...base, "content-length": String(size) } });
  }
async function deleteVideoRows(env, rows) {
  for (const v of rows) {
    if (!env.FILES) continue;
    if (v.status === "uploading" && v.upload_id) { try { await env.FILES.resumeMultipartUpload("videos/" + v.id, v.upload_id).abort(); } catch (e) {} }
    try { await env.FILES.delete("videos/" + v.id); } catch (e) {}
  }
  if (rows.length) { try { await env.DB.batch(rows.map((v) => env.DB.prepare("DELETE FROM media_depts WHERE media_type='video' AND media_id=?").bind(v.id))); } catch (e) {} }
}
async function sweepStaleVideos(env) {
  const stale = (await env.DB.prepare("SELECT id, status, upload_id FROM videos WHERE status='uploading' AND created_at<? LIMIT 5").bind(Date.now() - 12 * 3600 * 1000).all()).results;
  if (!stale.length) return;
  await deleteVideoRows(env, stale);
  await env.DB.batch(stale.map((v) => env.DB.prepare("DELETE FROM videos WHERE id=?").bind(v.id)));
}
async function videoTarget(env, url, p) {
  let mm = p.match(/^\/api\/calls\/([^/]+)\/videos(\/start)?$/);
  if (mm) {
    const c = await env.DB.prepare("SELECT id, agency FROM calls WHERE id=?").bind(decodeURIComponent(mm[1])).first();
    return c ? { call_id: c.id, dept_id: null, start: !!mm[2], agency: c.agency } : { error: "call_not_found" };
  }
  mm = p.match(/^\/api\/depts\/([A-Za-z0-9_-]+)\/videos(\/start)?$/);
  if (mm) {
    const d = await env.DB.prepare("SELECT id FROM depts WHERE id=?").bind(mm[1]).first();
    return d ? { call_id: null, dept_id: d.id, start: !!mm[2], dept: true } : { error: "dept_not_found" };
  }
  return null;
}


// ---------- geocoding (Photon, Nominatim fallback) + drive times (OSRM) — all server-side, no keys ----------
const GEO_UA = "MonroeBuff/1.0 (+https://monroebuff.sites.tab.bot; sruly.scanner@mail.tab.bot)";
const GEO_C = { lat: 41.33, lon: -74.18 };
const GEO_BBOX = "-74.65,41.05,-73.85,41.65";
const STATE_AB = { "New York": "NY", "New Jersey": "NJ", "Pennsylvania": "PA", "Connecticut": "CT" };
const ST_ABBR = { Road: "Rd", Street: "St", Avenue: "Ave", Drive: "Dr", Lane: "Ln", Court: "Ct", Place: "Pl", Boulevard: "Blvd", Terrace: "Ter", Circle: "Cir", Parkway: "Pkwy", Highway: "Hwy", Trail: "Trl", Turnpike: "Tpke", Extension: "Ext" };
function abbrevStreet(s) {
  s = String(s || "").trim();
  s = s.replace(/^(?:New York )?State Route (\w+)$/i, "Rt $1").replace(/^(?:US|U\.S\.) (?:Route|Highway) (\w+)$/i, "Rt $1").replace(/^County Route (\w+)$/i, "CR $1");
  return s.replace(/\b(Road|Street|Avenue|Drive|Lane|Court|Place|Boulevard|Terrace|Circle|Parkway|Highway|Trail|Turnpike|Extension)\b(?=(\s+(North|South|East|West|Ext))?$)/, (m) => ST_ABBR[m] || m);
}
function townOf(pr) {
  let t = pr.city || pr.town || pr.village || pr.district || pr.locality || "";
  if (/^Palm Tree$/i.test(t)) t = "Kiryas Joel";
  return t;
}
function photonLabel(pr) {
  const st = STATE_AB[pr.state] || pr.state || "";
  let line;
  if (pr.housenumber && pr.street && pr.name && pr.osm_key !== "place" && pr.osm_key !== "building") line = pr.name + ", " + pr.housenumber + " " + abbrevStreet(pr.street);
  else if (pr.housenumber && (pr.street || pr.name)) line = pr.housenumber + " " + abbrevStreet(pr.street || pr.name);
  else if (pr.osm_key !== "highway" && pr.name && pr.street) line = pr.name + ", " + abbrevStreet(pr.street);
  else line = abbrevStreet(pr.name || pr.street || "");
  const town = townOf(pr);
  return [line, town && town !== line ? town : "", st].filter(Boolean).join(", ");
}
function kmBetween(a, b, c, d) {
  const R = 6371, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r;
  const h = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
async function geoFetch(ctx, url, ttl, timeoutMs, cacheIt = true) {
  const key = new Request(url);
  let cache = null;
  if (cacheIt) { try { cache = caches.default; const hit = await cache.match(key); if (hit) return { data: await hit.json(), cached: true }; } catch (e) { cache = null; } }
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: { "User-Agent": GEO_UA, "Accept": "application/json", "Accept-Language": "en" }, signal: ac.signal });
    if (!r.ok) return { data: null, status: r.status };
    const data = await r.json();
    if (cache) { try { ctx.waitUntil(cache.put(key, new Response(JSON.stringify(data), { headers: { "content-type": "application/json", "cache-control": `public, max-age=${ttl}` } }))); } catch (e) {} }
    return { data };
  } catch (e) { return { data: null, error: String(e && e.name || e) }; } finally { clearTimeout(t); }
}
async function photonSearch(ctx, q, limit = 8, timeoutMs = 6000, env = null, radiusKm = 22) {
  const ck = "v2:" + radiusKm + ":" + limit + ":" + String(q).toLowerCase().replace(/\s+/g, " ").trim();
  if (env) {
    try {
      const hit = await env.DB.prepare("SELECT data, ts FROM geoq WHERE k=?").bind(ck).first();
      if (hit && Date.now() - hit.ts < 7 * 86400000) return { results: JSON.parse(hit.data), cached: true, error: null };
    } catch (e) {}
  }
  const u = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${GEO_C.lat}&lon=${GEO_C.lon}&limit=${limit + 4}&lang=en&bbox=${GEO_BBOX}&location_bias_scale=0.4`;
  const r = await geoFetch(ctx, u, 7 * 86400, timeoutMs, false);
  const fs = (r.data && r.data.features) || [];
  const out = [], seen = new Set();
  for (const f of fs) {
    const pr = f.properties || {}, co = (f.geometry && f.geometry.coordinates) || [];
    if (pr.osm_key === "natural" || pr.osm_key === "waterway" || pr.osm_key === "boundary" || pr.osm_key === "landuse") continue;
    if (typeof co[1] === "number" && kmBetween(GEO_C.lat, GEO_C.lon, co[1], co[0]) > radiusKm) continue;
    const label = photonLabel(pr);
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    out.push({ label, lat: co[1], lon: co[0], type: pr.housenumber && !(pr.name && pr.osm_key !== "place" && pr.osm_key !== "building") ? "house" : pr.osm_key === "highway" ? "street" : pr.osm_key === "place" ? "place" : "poi" });
    if (out.length >= limit) break;
  }
  if (env && r.data) { try { ctx.waitUntil(env.DB.prepare("INSERT INTO geoq(k,data,ts) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET data=excluded.data, ts=excluded.ts").bind(ck, JSON.stringify(out), Date.now()).run()); } catch (e) {} }
  return { results: out, cached: false, error: r.error || (r.status ? "status " + r.status : null) };
}
async function reverseGeo(ctx, lat, lon) {
  const p = await geoFetch(ctx, `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=1&lang=en&radius=0.3`, 0, 5000, false);
  const f = p.data && p.data.features && p.data.features[0];
  if (f && f.properties && (f.properties.street || f.properties.name)) return { label: photonLabel(f.properties), src: "photon" };
  const n = await geoFetch(ctx, `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`, 0, 5000, false);
  const a = n.data && n.data.address;
  if (a) {
    const line = [a.house_number, abbrevStreet(a.road || "")].filter(Boolean).join(" ");
    let town = a.village || a.town || a.city || a.hamlet || "";
    if (/^Palm Tree$/i.test(town)) town = "Kiryas Joel";
    return { label: [line, town, STATE_AB[a.state] || a.state || ""].filter(Boolean).join(", "), src: "nominatim" };
  }
  return null;
}
function geoKey(a) { return String(a || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
async function geocodeAddress(env, ctx, address) {
  const k = geoKey(address);
  if (!k) return null;
  const hit = await env.DB.prepare("SELECT lat, lon, ts FROM geocache WHERE k=?").bind(k).first();
  if (hit && (hit.lat !== null || Date.now() - hit.ts < 86400000)) return hit.lat === null ? null : { lat: hit.lat, lon: hit.lon };
  const q = /\b(NY|New York)\b/i.test(address) ? address : address + ", NY";
  const r = await photonSearch(ctx, q.replace(/\bKJ\b/g, "Kiryas Joel"), 3, 8000, env, 40);
  let best = null;
  for (const x of r.results) {
    if (typeof x.lat !== "number") continue;
    if (kmBetween(GEO_C.lat, GEO_C.lon, x.lat, x.lon) > 45) continue;
    best = x; break;
  }
  if (r.error && !best) return null; // network trouble: don't cache a miss
  await env.DB.prepare("INSERT INTO geocache(k,lat,lon,label,ts) VALUES(?,?,?,?,?) ON CONFLICT(k) DO UPDATE SET lat=excluded.lat, lon=excluded.lon, label=excluded.label, ts=excluded.ts")
    .bind(k, best ? best.lat : null, best ? best.lon : null, best ? best.label : null, Date.now()).run();
  return best ? { lat: best.lat, lon: best.lon } : null;
}
// ---------- forgiving geocoder: cleans scanner-style addresses, tries intersections, street+town, then town centre ----------
const TOWN_C = {"South Blooming Grove": [41.368, -74.1912], "Cornwall-on-Hudson": [41.4448, -74.0155], "Washingtonville": [41.4279, -74.166], "Salisbury Mills": [41.4306, -74.11], "Beaver Dam Lake": [41.4421, -74.1209], "Highland Mills": [41.3464, -74.1267], "Central Valley": [41.3317, -74.1212], "Blooming Grove": [41.4093, -74.1951], "Greenwood Lake": [41.2226, -74.2943], "Mountainville": [41.4034, -74.0779], "Campbell Hall": [41.4555, -74.2619], "Oxford Depot": [41.3481, -74.2214], "Kiryas Joel": [41.342, -74.1679], "Tuxedo Park": [41.197, -74.2104], "Southfields": [41.2448, -74.1754], "New Windsor": [41.4768, -74.0238], "Walton Lake": [41.3063, -74.2229], "Rock Tavern": [41.4662, -74.1913], "Sloatsburg": [41.1546, -74.1932], "Craigville": [41.3859, -74.2388], "Sugar Loaf": [41.3207, -74.2856], "Vails Gate": [41.4603, -74.0535], "Round Lake": [41.3187, -74.2065], "Palm Tree": [41.342, -74.1679], "Harriman": [41.3084, -74.1446], "Woodbury": [41.3645, -74.106], "Cornwall": [41.4344, -74.0358], "Mombasha": [41.2815, -74.2042], "Bellvale": [41.2505, -74.3107], "Chester": [41.3625, -74.2715], "Warwick": [41.2565, -74.3599], "Florida": [41.3318, -74.3568], "Monroe": [41.3305, -74.1866], "Tuxedo": [41.1934, -74.1843], "Goshen": [41.4021, -74.3242], "Arden": [41.2745, -74.1529]};
const TOWN_ALIAS = [[/\bKJ\b/i, "Kiryas Joel"], [/\bSBG\b/i, "South Blooming Grove"], [/\bBG\b/i, "Blooming Grove"], [/\bTuxedo Pk\b/i, "Tuxedo Park"]];
const TOWN_KEYS = Object.keys(TOWN_C);
function findTown(s) {
  s = String(s || "");
  for (const k of TOWN_KEYS) if (new RegExp("\\b" + k.replace(/[-]/g, "[- ]") + "\\b", "i").test(s)) return k;
  for (const [re, t] of TOWN_ALIAS) if (re.test(s)) return t;
  return "";
}
function cleanAddr(a) {
  let s = String(a || "");
  s = s.replace(/\([^)]*\)/g, " ").replace(/\[[^\]]*\]/g, " ");
  s = s.replace(/\b(not sure|unclear|unknown|approx(?:imately)?|possibly|maybe)\b/gi, " ");
  s = s.replace(/,?\s*\b(apt|apartment|room|rm|unit|suite|ste|bldg|building|floor|fl|lot)\.?\s*#?\s*[\w-]+/gi, " ").replace(/\s#\s*\w+/g, " ");
  s = s.replace(/\b(east|west|north|south)bound\b|\b[EWNS]B\b/gi, " ").replace(/\b(mile marker|MM)\s*[\d.]+/gi, " ");
  s = s.replace(/\bin the area of\b|\bin front of\b|\bnear\b|\baround\b/gi, " ");
  s = s.replace(/\s*,\s*(,\s*)*/g, ", ").replace(/\s+/g, " ").replace(/^[,\s]+|[,\s]+$/g, "");
  return s;
}
// one query: cache → Nominatim (bounded to the area) → Photon
async function geocodeOne(env, ctx, q, wantTown) {
  const k = "v3|" + geoKey(q);
  if (!geoKey(q)) return null;
  const hit = await env.DB.prepare("SELECT lat, lon, ts FROM geocache WHERE k=?").bind(k).first();
  if (hit && (hit.lat !== null || Date.now() - hit.ts < 6 * 3600000)) return hit.lat === null ? null : { lat: hit.lat, lon: hit.lon };
  const qq = /\b(NY|New York)\b/i.test(q) ? q : q + ", NY";
  let best = null, netErr = false;
  const n = await geoFetch(ctx, `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=us&bounded=1&viewbox=-74.65,41.65,-73.85,41.05&q=${encodeURIComponent(qq.replace(/\bKJ\b/g, "Kiryas Joel"))}`, 0, 6000, false);
  if (!n.data) netErr = true;
  for (const x of (n.data || [])) {
    const lat = Number(x.lat), lon = Number(x.lon);
    if (!isFinite(lat) || kmBetween(GEO_C.lat, GEO_C.lon, lat, lon) > 45) continue;
    if (wantTown && !/\b(Town|Village)\b/.test(x.display_name || "") ) continue;
    best = { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 }; break;
  }
  if (!best) {
    const r = await photonSearch(ctx, qq.replace(/\bKJ\b/g, "Kiryas Joel"), 3, 6000, env, 40);
    if (r.error) netErr = true;
    for (const x of r.results) { if (typeof x.lat === "number" && kmBetween(GEO_C.lat, GEO_C.lon, x.lat, x.lon) <= 45) { best = { lat: x.lat, lon: x.lon }; break; } }
  }
  if (!best && netErr) return null; // network trouble: don't cache a miss
  await env.DB.prepare("INSERT INTO geocache(k,lat,lon,label,ts) VALUES(?,?,?,?,?) ON CONFLICT(k) DO UPDATE SET lat=excluded.lat, lon=excluded.lon, label=excluded.label, ts=excluded.ts")
    .bind(k, best ? best.lat : null, best ? best.lon : null, q.slice(0, 200), Date.now()).run();
  return best;
}
// returns { lat, lon, src } — src "addr" (the address or the intersection), "street" (the street, number not found), "town" (town centre, shown with ~)
async function geocodeSmart(env, ctx, address, agency) {
  const raw = String(address || "");
  const town = findTown(raw) || findTown(agency);
  const tc = town ? TOWN_C[town] : null;
  const near = (g) => !tc || kmBetween(tc[0], tc[1], g.lat, g.lon) < 12; // a hit far from the named town is the wrong street
  const clean = cleanAddr(raw);
  const parts = clean.split(",").map((x) => x.trim()).filter(Boolean).filter((x) => !/^(NY|New York|USA?)$/i.test(x) && !(town && new RegExp("^" + town + "$", "i").test(x)));
  const withTown = (s) => (town ? s + ", " + town : s);
  if (!town && parts.length === 1 && /^(rt|route|us|ny|i-?|interstate|cr|county route|thruway)\s*\d*\w?$/i.test(parts[0])) return null; // a bare highway with no town is anywhere
  let tries = 0;
  const one = async (q) => { if (tries++ >= 6) return null; const g = await geocodeOne(env, ctx, q); return g && near(g) ? g : null; };
  if (parts.length) {
    // intersection: "X & Y", "X and Y", "X / Y", "X at Y", "X by the Y"
    const main = parts[0];
    const xs = main.split(/\s+(?:&|and|at|by the|by|x)\s+|\s*\/\s*|\s*&\s*/i).map((x) => x.trim()).filter((x) => x.length > 2);
    if (xs.length >= 2) {
      const a = await one(withTown(xs[0])), b = await one(withTown(xs[1]));
      if (a && b && kmBetween(a.lat, a.lon, b.lat, b.lon) < 4) return { lat: Math.round((a.lat + b.lat) / 2 * 1e6) / 1e6, lon: Math.round((a.lon + b.lon) / 2 * 1e6) / 1e6, src: "addr" };
      if (a || b) return { ...(a || b), src: "street" };
    }
    {
      // the whole cleaned address, then without leading place names ("Movie theater, Mill Pond Pkwy"), then the street without its number
      for (let i = 0; i < parts.length && i < 3; i++) {
        const q = withTown(parts[i]);
        const g = await one(q);
        if (g) return { ...g, src: i === 0 ? "addr" : "street" };
        const noNum = parts[i].replace(/^\d+[A-Za-z]?\s+/, "");
        if (noNum !== parts[i]) { const g2 = await one(withTown(noNum)); if (g2) return { ...g2, src: "street" }; }
      }
    }
  }
  if (tc) return { lat: tc[0], lon: tc[1], src: "town" };
  return null;
}
function addressGeocodable(address, sure) {
  return !!address && !/^\s*(not sure|unclear|unknown|address unclear|n\/a)?\s*$/i.test(address);
}
async function geocodeCall(env, ctx, id) {
  const c = await env.DB.prepare("SELECT id, address, address_sure, agency, geo_src FROM calls WHERE id=?").bind(id).first();
  if (!c || c.geo_src === "device") return null;
  const g = await geocodeSmart(env, ctx, addressGeocodable(c.address) ? c.address : "", c.agency);
  await env.DB.prepare("UPDATE calls SET lat=?, lon=?, geo_src=? WHERE id=? AND COALESCE(geo_src,'')<>'device'").bind(g ? g.lat : null, g ? g.lon : null, g ? g.src : "none", id).run();
  return g;
}
function devCoords(b) {
  const lat = Number(b && b.lat), lon = Number(b && b.lon);
  if (!isFinite(lat) || !isFinite(lon) || b.lat === null || b.lon === null || b.lat === "" || b.lon === "") return null;
  if (kmBetween(GEO_C.lat, GEO_C.lon, lat, lon) > 150) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 };
}

async function handleApi(req, env, ctx, url) {
  const p = url.pathname;
  const m = req.method;
  await ensureSchema(env);

  if (p === "/api/health") return json({ ok: true, now: Date.now() });
  if (p === "/api/config" && m === "GET") {
    const code = await getConfig(env, "access_code");
    return json({ vapid_public_key: VAPID_PUBLIC, access_code_required: !!code, approval_required: true });
  }

  // ---- devices: join / approval ----
  // mk26: restore a phone's token from its HttpOnly cookie (the client lost its localStorage copy)
  if (p === "/api/session" && m === "GET") {
    const tok = cookieTok(req);
    const d = tok ? await env.DB.prepare("SELECT * FROM devices WHERE token_hash=?").bind(await sha256hex(tok)).first() : null;
    if (!d) return json({ error: "device_required" }, 401, tok ? { "set-cookie": devCookie("", 0) } : {});
    if (d.status === "removed" || d.status === "denied") return json({ error: "not_approved", status: d.status }, 403);
    return json({ token: tok, status: d.status, admin: !!d.admin }, 200, { "set-cookie": devCookie(tok) });
  }
  if (p === "/api/join" && m === "POST") {
    const b = await req.json().catch(() => ({}));
    const name = cleanStr(b.name, 40);
    if (!name) return json({ error: "name_required" }, 400);
    const pinHash = await getConfig(env, "admin_pin_sha256");
    if (pinHash && cleanStr(b.code, 64) && (await sha256hex(cleanStr(b.code, 64))) === pinHash) {
      // the admin PIN typed into the join form makes this device an approved admin
      const id = newId(), token = b64u(crypto.getRandomValues(new Uint8Array(32))), now = Date.now();
      await env.DB.prepare("INSERT INTO devices(id,token_hash,name,phone,status,admin,created_at,decided_at,last_seen,ua) VALUES(?,?,?,?,'approved',1,?,?,?,?)")
        .bind(id, await sha256hex(token), name, cleanStr(b.phone, 30), now, now, now, cleanStr(req.headers.get("user-agent"), 300)).run();
      return json({ ok: true, id, token, status: "approved", admin: true }, 201, { "set-cookie": devCookie(token) });
    }
    const code = await getConfig(env, "access_code");
    if (code && cleanStr(b.code, 64).toLowerCase() !== code.trim().toLowerCase()) return json({ error: "wrong_code" }, 403);
    const pending = await env.DB.prepare("SELECT COUNT(*) AS n FROM devices WHERE status='pending'").first();
    if (pending && pending.n >= 100) return json({ error: "too_many_pending" }, 429);
    const id = newId();
    const token = b64u(crypto.getRandomValues(new Uint8Array(32)));
    const phone = cleanStr(b.phone, 30);
    await env.DB.prepare("INSERT INTO devices(id,token_hash,name,phone,status,admin,created_at,last_seen,ua) VALUES(?,?,?,?,'pending',0,?,?,?)")
      .bind(id, await sha256hex(token), name, phone, Date.now(), Date.now(), cleanStr(req.headers.get("user-agent"), 300)).run();
    const push = await pushAll(env, { title: `🔔 ${name} wants access to Monroe Buff`, body: (phone ? `Phone: ${phone}. ` : "") + "Tap to approve or deny.", tag: "join-" + id, url: "/#admin" }, null, true);
    return json({ ok: true, id, token, status: "pending", admin_push: { sent: push.sent, subscribers: push.subscribers } }, 201, { "set-cookie": devCookie(token) });
  }
  if (p === "/api/admin-claim" && m === "POST") {
    const b = await req.json().catch(() => ({}));
    const want = await getConfig(env, "admin_key_sha256");
    if (!want || !b.key || (await sha256hex(String(b.key).trim())) !== want) return json({ error: "bad_admin_key" }, 403);
    const now = Date.now();
    const existing = b.token ? await env.DB.prepare("SELECT * FROM devices WHERE token_hash=?").bind(await sha256hex(String(b.token))).first() : null;
    if (existing) {
      await env.DB.prepare("UPDATE devices SET status='approved', admin=1, decided_at=? WHERE id=?").bind(now, existing.id).run();
      return json({ ok: true, id: existing.id, token: b.token, status: "approved", admin: true }, 200, { "set-cookie": devCookie(String(b.token).trim()) });
    }
    const id = newId();
    const token = b64u(crypto.getRandomValues(new Uint8Array(32)));
    await env.DB.prepare("INSERT INTO devices(id,token_hash,name,phone,status,admin,created_at,decided_at,last_seen,ua) VALUES(?,?,?,?,'approved',1,?,?,?,?)")
      .bind(id, await sha256hex(token), cleanStr(b.name, 40) || "Sruly (admin)", "", now, now, now, cleanStr(req.headers.get("user-agent"), 300)).run();
    return json({ ok: true, id, token, status: "approved", admin: true }, 201, { "set-cookie": devCookie(token) });
  }
  if (p === "/api/me" && m === "GET") {
    const d = await getDevice(req, env, url);
    if (!d) return json({ error: "device_required" }, 401);
    return json({ id: d.id, name: d.name, status: d.status, admin: !!d.admin, muted: !!d.muted, mute_kinds: (d.mute_kinds || "").split(",").filter(Boolean), notify_updates: !!d.notify_updates });
  }
  if (p === "/api/me/mute" && m === "POST") {
    const d = await getDevice(req, env, url);
    if (!isApproved(d)) return denied(d);
    const b = await req.json().catch(() => ({}));
    const muted = b.muted === undefined ? !!d.muted : !!b.muted;
    const kinds = Array.isArray(b.mute_kinds) ? b.mute_kinds.map((k) => String(k).toLowerCase()).filter((k) => KINDS[k]) : (d.mute_kinds || "").split(",").filter(Boolean);
    const notifyUpdates = b.notify_updates === undefined ? !!d.notify_updates : !!b.notify_updates;
    await env.DB.prepare("UPDATE devices SET muted=?, mute_kinds=?, notify_updates=? WHERE id=?").bind(muted ? 1 : 0, kinds.join(","), notifyUpdates ? 1 : 0, d.id).run();
    return json({ ok: true, muted, mute_kinds: kinds, notify_updates: notifyUpdates });
  }
  if (p === "/api/admin/devices" && m === "GET") {
    if (!(await isAdmin(req, env, url))) return json({ error: "admin_only" }, 403);
    const r = (await env.DB.prepare(`SELECT d.id, d.name, d.phone, d.status, d.admin, d.created_at, d.decided_at, d.last_seen, d.muted,
      (SELECT COUNT(*) FROM subs s WHERE s.device_id=d.id) AS push_subs FROM devices d WHERE d.status IN ('pending','approved') OR d.decided_at > ? ORDER BY d.created_at DESC`).bind(Date.now() - 7 * 86400000).all()).results;
    return json({ devices: r.map((x) => ({ ...x, admin: !!x.admin })) });
  }
  let am;
  if ((am = p.match(/^\/api\/admin\/devices\/([A-Za-z0-9_-]+)$/)) && m === "POST") {
    if (!(await isAdmin(req, env, url))) return json({ error: "admin_only" }, 403);
    const b = await req.json().catch(() => ({}));
    const id = am[1];
    const d = await env.DB.prepare("SELECT * FROM devices WHERE id=?").bind(id).first();
    if (!d) return json({ error: "device_not_found" }, 404);
    const now = Date.now();
    if (b.action === "approve") {
      await env.DB.prepare("UPDATE devices SET status='approved', decided_at=? WHERE id=?").bind(now, id).run();
    } else if (b.action === "deny" || b.action === "remove") {
      if (d.admin && b.action === "remove") {
        const admins = await env.DB.prepare("SELECT COUNT(*) AS n FROM devices WHERE admin=1 AND status='approved'").first();
        if (admins.n <= 1 && !(await authed(req))) return json({ error: "cant_remove_last_admin" }, 400);
      }
      await env.DB.batch([
        env.DB.prepare("UPDATE devices SET status=?, admin=0, decided_at=? WHERE id=?").bind(b.action === "deny" ? "denied" : "removed", now, id),
        env.DB.prepare("DELETE FROM subs WHERE device_id=?").bind(id),
      ]);
    } else return json({ error: "action must be approve, deny or remove" }, 400);
    return json({ ok: true, id, action: b.action });
  }

  // ---- everything below needs an approved device ----
  const dev = await getDevice(req, env, url);
  const ok = isApproved(dev);

  // ---- Monroe Lens / Daily Monroe media per call (photos & videos imported from the channels, stored in R2) ----
  const MEDIA_SRC = new Set(["monroe_lens", "daily_monroe"]);
  let mdm;
  const mediaWriter = async () => (await authed(req)) || (ok && !!dev.admin);
  const mediaRow = (x) => ({ id: x.id, call_id: x.call_id, source: x.source, kind: x.kind, type: x.type, size: x.size, w: x.w, h: x.h, caption: x.caption || "", post_link: x.post_link || "", posted_at: x.posted_at || 0, created_at: x.created_at, corner: x.corner || "br", poster: !!x.poster_key, url: x.r2_key ? "" : (x.url || "") });
  if ((mdm = p.match(/^\/api\/calls\/([^/]+)\/media$/)) && m === "POST") {
    if (!(await mediaWriter())) return json({ error: "admin_or_token_only" }, 403);
    const callId = decodeURIComponent(mdm[1]);
    const c = await env.DB.prepare("SELECT id FROM calls WHERE id=?").bind(callId).first();
    if (!c) return json({ error: "call_not_found" }, 404);
    const qs = url.searchParams;
    const type = (req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    let b = {};
    if (type === "application/json") b = await req.json().catch(() => ({}));
    const g = (k) => (b[k] !== undefined && b[k] !== null ? String(b[k]) : qs.get(k) || "");
    const source = g("source");
    if (!MEDIA_SRC.has(source)) return json({ error: "source must be monroe_lens or daily_monroe" }, 400);
    let id = cleanStr(g("id"), 80).replace(/[^A-Za-z0-9_-]/g, "") || newId();
    const have = await env.DB.prepare("SELECT * FROM media WHERE id=?").bind(id).first();
    if (have) return json({ ok: true, id, existing: true, item: mediaRow(have) });
    const now = Date.now();
    const postedAt = parseInt(g("posted_at"), 10) || now;
    const caption = cleanStr(g("caption"), 2000), postLink = cleanStr(g("post_link"), 300);
    const w = parseInt(g("w"), 10) || 0, h = parseInt(g("h"), 10) || 0;
    const corner = cleanCorner(g("corner"));
    let kind, r2Key = null, extUrl = "", size = 0, ctype = type;
    if (type === "application/json") {
      extUrl = cleanStr(b.url, 1000);
      if (!/^https:\/\//.test(extUrl)) return json({ error: "url (https) required for a JSON add, or send the file as the body" }, 400);
      kind = b.kind === "video" ? "video" : "photo"; ctype = "";
    } else {
      if (!env.FILES) return json({ error: "storage not configured" }, 503);
      if (/^image\/(jpeg|png|webp)$/.test(type)) kind = "photo";
      else if (/^video\/(mp4|quicktime|webm)$/.test(type)) kind = "video";
      else return json({ error: "send image/jpeg|png|webp or video/mp4 as the body" }, 415);
      const buf = await req.arrayBuffer();
      if (!buf.byteLength) return json({ error: "empty file" }, 400);
      if (buf.byteLength > (kind === "photo" ? 10 : 95) * 1024 * 1024) return json({ error: "file too large" }, 413);
      size = buf.byteLength;
      r2Key = "media/" + id;
      await env.FILES.put(r2Key, buf, { httpMetadata: { contentType: type } });
    }
    await env.DB.prepare("INSERT INTO media(id,call_id,source,kind,r2_key,url,type,size,w,h,caption,post_link,posted_at,created_at,corner) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(id, callId, source, kind, r2Key, extUrl, ctype, size, w, h, caption, postLink, postedAt, now, corner).run();
    await env.DB.prepare("UPDATE calls SET updated_at=? WHERE id=?").bind(now, callId).run();
    return json({ ok: true, id, kind, source, call_id: callId }, 201);
  }
  if ((mdm = p.match(/^\/api\/media\/([A-Za-z0-9_-]+)\/poster$/)) && m === "POST") {
    if (!(await mediaWriter())) return json({ error: "admin_or_token_only" }, 403);
    const x = await env.DB.prepare("SELECT id, call_id FROM media WHERE id=?").bind(mdm[1]).first();
    if (!x) return json({ error: "media_not_found" }, 404);
    const type = (req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!/^image\/(jpeg|png|webp)$/.test(type)) return json({ error: "poster must be image/jpeg|png|webp" }, 415);
    const buf = await req.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > 5 * 1024 * 1024) return json({ error: "bad poster size" }, 400);
    await env.FILES.put("media-poster/" + x.id, buf, { httpMetadata: { contentType: type } });
    await env.DB.prepare("UPDATE media SET poster_key=? WHERE id=?").bind("media-poster/" + x.id, x.id).run();
    await env.DB.prepare("UPDATE calls SET updated_at=? WHERE id=?").bind(Date.now(), x.call_id).run();
    return json({ ok: true, id: x.id });
  }
  if ((mdm = p.match(/^\/api\/calls\/([^/]+)\/media$/)) && m === "GET") {
    if (!ok && !(await authed(req))) return denied(dev);
    const callId = decodeURIComponent(mdm[1]);
    const src = url.searchParams.get("source") || "";
    const rows = (await (MEDIA_SRC.has(src)
      ? env.DB.prepare("SELECT * FROM media WHERE call_id=? AND source=? ORDER BY posted_at ASC, id ASC").bind(callId, src)
      : env.DB.prepare("SELECT * FROM media WHERE call_id=? ORDER BY posted_at ASC, id ASC").bind(callId)).all()).results;
    return json({ items: rows.map(mediaRow) });
  }
  if (p === "/api/media" && m === "GET") {
    if (!(await authed(req)) && !(ok && dev.admin)) return json({ error: "admin_or_token_only" }, 403);
    const src = url.searchParams.get("source") || "";
    const lim = Math.min(1000, parseInt(url.searchParams.get("limit") || "300", 10) || 300);
    const rows = (await (MEDIA_SRC.has(src)
      ? env.DB.prepare("SELECT * FROM media WHERE source=? ORDER BY created_at DESC LIMIT ?").bind(src, lim)
      : env.DB.prepare("SELECT * FROM media ORDER BY created_at DESC LIMIT ?").bind(lim)).all()).results;
    return json({ items: rows.map(mediaRow) });
  }
  if ((mdm = p.match(/^\/api\/media\/([A-Za-z0-9_-]+)\/(file|thumb)$/)) && (m === "GET" || m === "HEAD")) {
    if (!ok && !(await authed(req))) return new Response("Locked", { status: 401 });
    if (!env.FILES) return new Response("No storage", { status: 503 });
    const x = await env.DB.prepare("SELECT * FROM media WHERE id=?").bind(mdm[1]).first();
    if (!x) return new Response("Not found", { status: 404 });
    if (mdm[2] === "thumb") {
      const key = x.kind === "video" ? x.poster_key : x.r2_key;
      if (!key) return x.url && x.kind === "photo" ? Response.redirect(x.url, 302) : new Response("Not found", { status: 404 });
      return serveRange(req, env, key, "image/jpeg");
    }
    if (!x.r2_key) return x.url ? Response.redirect(x.url, 302) : new Response("Not found", { status: 404 });
    return serveRange(req, env, x.r2_key, x.type || (x.kind === "video" ? "video/mp4" : "image/jpeg"));
  }
  if ((mdm = p.match(/^\/api\/media\/([A-Za-z0-9_-]+)$/)) && m === "DELETE") {
    if (!(await mediaWriter())) return json({ error: "admin_or_token_only" }, 403);
    const x = await env.DB.prepare("SELECT * FROM media WHERE id=?").bind(mdm[1]).first();
    if (!x) return json({ error: "media_not_found" }, 404);
    if (env.FILES) { if (x.r2_key) await env.FILES.delete(x.r2_key); if (x.poster_key) await env.FILES.delete(x.poster_key); }
    await env.DB.prepare("DELETE FROM media WHERE id=?").bind(x.id).run();
    await env.DB.prepare("UPDATE calls SET updated_at=? WHERE id=?").bind(Date.now(), x.call_id).run();
    return json({ ok: true, id: x.id });
  }



  // ---- address autocomplete / reverse geocode / drive times (approved phones; the viewer's position is never stored or logged) ----
  if (p === "/api/geo" && m === "GET") {
    if (!ok) return denied(dev);
    const qq = cleanStr(url.searchParams.get("q"), 120);
    if (qq.length < 2) return json({ results: [] });
    const t0 = Date.now();
    const r = await photonSearch(ctx, qq, 8, 8000, env);
    return json({ results: r.results, cached: r.cached, ms: Date.now() - t0, error: r.error || undefined }, 200, { "cache-control": "private, max-age=300" });
  }
  if (p === "/api/geo/reverse" && m === "GET") {
    if (!ok) return denied(dev);
    const c = devCoords({ lat: url.searchParams.get("lat"), lon: url.searchParams.get("lon") });
    if (!c) return json({ error: "location is outside the area" }, 400);
    const r = await reverseGeo(ctx, c.lat, c.lon);
    if (!r) return json({ error: "no address found here" }, 404);
    return json({ label: r.label, lat: c.lat, lon: c.lon });
  }
  if (p === "/api/drive-times" && m === "POST") {
    if (!ok) return denied(dev);
    const b = await req.json().catch(() => ({}));
    const from = devCoords({ lat: b.from && b.from[0], lon: b.from && b.from[1] });
    const to = (Array.isArray(b.to) ? b.to : []).slice(0, 60).map((x) => devCoords({ lat: x && x[0], lon: x && x[1] }));
    if (!from || !to.length || to.some((x) => !x)) return json({ error: "bad coordinates" }, 400);
    const pts = [from, ...to].map((x) => `${x.lon},${x.lat}`).join(";");
    const t0 = Date.now();
    const r = await geoFetch(ctx, `https://router.project-osrm.org/table/v1/driving/${pts}?sources=0&annotations=duration,distance`, 0, 3000, false);
    const d = r.data;
    if (!d || d.code !== "Ok" || !d.durations || !d.durations[0]) return json({ ok: false, error: r.error || (d && d.code) || "routing failed", ms: Date.now() - t0 });
    return json({ ok: true, ms: Date.now() - t0, minutes: d.durations[0].slice(1).map((s) => (s === null ? null : Math.max(1, Math.round(s / 60)))),
      miles: d.distances && d.distances[0] ? d.distances[0].slice(1).map((mtr) => (mtr === null ? null : Math.round(mtr / 160.934) / 10)) : null });
  }
  if (p === "/api/admin/geocode-backfill" && m === "POST") {
    if (!(await authed(req))) return json({ error: "unauthorized" }, 401);
    const b = await req.json().catch(() => ({}));
    const days = Math.min(14, Math.max(0.1, Number(b.days) || 2));
    const rows = Array.isArray(b.ids) ? b.ids.slice(0, 60).map((id) => ({ id: String(id) }))
      : (await env.DB.prepare("SELECT id FROM calls WHERE created_at>? AND (geo_src IS NULL OR (geo_src='none' AND ?=1)) ORDER BY created_at DESC LIMIT ?").bind(Date.now() - days * 86400000, b.retry ? 1 : 0, Math.min(60, Number(b.limit) || 40)).all()).results;
    const out = [];
    for (const r of rows) { const g = await geocodeCall(env, ctx, r.id); out.push({ id: r.id, ok: !!g, src: g ? g.src : null }); }
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM calls WHERE created_at>? AND geo_src IS NULL").bind(Date.now() - days * 86400000).first();
    return json({ ok: true, done: out.length, found: out.filter((x) => x.ok).length, left: left ? left.n : 0 });
  }
  let txm;
  // ---- voice-to-text queue: phone uploads a recording, an outside transcriber (ingest token) writes the words back ----
  if (p === "/api/transcribe" && m === "POST") {
    if (!ok) return denied(dev);
    if (!env.FILES) return json({ error: "storage not configured" }, 503);
    const type = (req.headers.get("content-type") || "audio/mp4").split(";")[0].trim().toLowerCase();
    if (!/^audio\/(mp4|x-m4a|mpeg|mp3|aac|ogg|wav|x-wav|webm)$/.test(type)) return json({ error: "send audio/mp4, audio/webm, audio/ogg, audio/mpeg or audio/wav" }, 415);
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM transcripts WHERE device_id=? AND created_at>?").bind(dev.id, Date.now() - 3600000).first();
    if (!dev.admin && recent && recent.n >= 40) return json({ error: "too many recordings this hour" }, 429);
    const buf = await req.arrayBuffer();
    if (!buf.byteLength) return json({ error: "empty recording" }, 400);
    if (buf.byteLength > 10 * 1024 * 1024) return json({ error: "recording too large (10 MB max)" }, 413);
    const id = newId(), now = Date.now();
    await env.FILES.put("tx/" + id, buf, { httpMetadata: { contentType: type } });
    await env.DB.prepare("INSERT INTO transcripts(id,device_id,created_at,type,size,status) VALUES(?,?,?,?,?,'pending')").bind(id, dev.id, now, type, buf.byteLength).run();
    // housekeeping: recordings in this queue are only needed for a few minutes
    const old = (await env.DB.prepare("SELECT id FROM transcripts WHERE created_at<? LIMIT 50").bind(now - 86400000).all()).results;
    if (old.length) {
      ctx.waitUntil((async () => { for (const o of old) { try { await env.FILES.delete("tx/" + o.id); } catch (e) {} } })());
      await env.DB.batch(old.map((o) => env.DB.prepare("DELETE FROM transcripts WHERE id=?").bind(o.id)));
    }
    return json({ ok: true, id, status: "pending" }, 201);
  }
  if (p === "/api/admin/transcribe/pending" && m === "GET") {
    if (!(await authed(req))) return json({ error: "unauthorized" }, 401);
    const now = Date.now();
    // pending, or claimed more than 60 s ago without an answer (a transcriber that died)
    const rows = (await env.DB.prepare("SELECT id,created_at,type,size,status,claimed_at FROM transcripts WHERE created_at>? AND (status='pending' OR (status='working' AND claimed_at<?)) ORDER BY created_at LIMIT 20").bind(now - 600000, now - 60000).all()).results;
    if (url.searchParams.get("claim") !== "0" && rows.length) await env.DB.batch(rows.map((r) => env.DB.prepare("UPDATE transcripts SET status='working', claimed_at=? WHERE id=?").bind(now, r.id)));
    return json({ now, pending: rows.map((r) => ({ id: r.id, created_at: r.created_at, type: r.type, size: r.size, audio_url: "/api/admin/transcribe/" + r.id + "/audio" })) });
  }
  if ((txm = p.match(/^\/api\/admin\/transcribe\/([^/]+)\/audio$/)) && (m === "GET" || m === "HEAD")) {
    if (!(await authed(req))) return json({ error: "unauthorized" }, 401);
    return serveRanged(env, req, m, "tx/" + decodeURIComponent(txm[1]), "private, no-store");
  }
  if ((txm = p.match(/^\/api\/admin\/transcribe\/([^/]+)$/)) && m === "POST") {
    if (!(await authed(req))) return json({ error: "unauthorized" }, 401);
    const id = decodeURIComponent(txm[1]);
    const b = await req.json().catch(() => ({}));
    const t = await env.DB.prepare("SELECT id FROM transcripts WHERE id=?").bind(id).first();
    if (!t) return json({ error: "not_found" }, 404);
    const text = cleanStr(b.text, 2000), error = cleanStr(b.error, 300);
    await env.DB.prepare("UPDATE transcripts SET status=?, text=?, error=?, done_at=? WHERE id=?").bind(error && !text ? "failed" : "done", text, error || null, Date.now(), id).run();
    return json({ ok: true, id, status: error && !text ? "failed" : "done" });
  }
  if ((txm = p.match(/^\/api\/transcribe\/([^/]+)$/)) && m === "GET") {
    if (!ok) return denied(dev);
    const t = await env.DB.prepare("SELECT * FROM transcripts WHERE id=?").bind(decodeURIComponent(txm[1])).first();
    if (!t || (t.device_id !== dev.id && !dev.admin)) return json({ error: "not_found" }, 404);
    return json({ id: t.id, status: t.status === "working" ? "pending" : t.status, text: t.text || "", error: t.error || "" });
  }

  if (p === "/api/calls" && m === "GET") {
    if (!ok && (await authed(req))) {
      // ingest token: read-only listing for maintenance (all calls, no device context)
      const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get("limit") || "60", 10) || 60));
      const calls = await listCalls(env, limit + 1, { q: cleanStr(url.searchParams.get("q"), 100), before: parseInt(url.searchParams.get("before") || "0", 10) || 0, day: nyDayBounds(cleanStr(url.searchParams.get("date"), 10)), admin: true });
      const more = calls.length > limit; if (more) calls.pop();
      return json({ calls, more, now: Date.now(), via: "token" });
    }
    if (!ok) return denied(dev);
    const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get("limit") || "60", 10) || 60));
    const f = {
      q: cleanStr(url.searchParams.get("q"), 100),
      kind: cleanStr(url.searchParams.get("kind"), 10).toLowerCase(),
      agency: cleanStr(url.searchParams.get("agency"), 200),
      before: parseInt(url.searchParams.get("before") || "0", 10) || 0,
      day: nyDayBounds(cleanStr(url.searchParams.get("date"), 10)),
      me: dev.id,
      admin: !!dev.admin,
    };
    if (url.searchParams.get("date") && !f.day) return json({ error: "date must be YYYY-MM-DD" }, 400);
    const calls = await listCalls(env, limit + 1, f);
    const more = calls.length > limit;
    if (more) calls.pop();
    const stamp = calls.reduce((n, c) => Math.max(n, c.updated_at || 0), 0);
    let pending = 0;
    if (dev.admin) pending = (await env.DB.prepare("SELECT COUNT(*) AS n FROM devices WHERE status='pending'").first()).n;
    return json({ calls, more, stamp, now: Date.now(), me: { id: dev.id, name: dev.name, admin: !!dev.admin, pending, muted: !!dev.muted, mute_kinds: (dev.mute_kinds || "").split(",").filter(Boolean), notify_updates: !!dev.notify_updates } });
  }
  if (p === "/api/subscribe" && m === "POST") {
    if (!ok) return denied(dev);
    const b = await req.json().catch(() => null);
    const s = b && (b.subscription || b);
    if (!s || !s.endpoint || !s.keys || !s.keys.p256dh || !s.keys.auth) return json({ error: "bad_subscription" }, 400);
    let host;
    try { host = new URL(s.endpoint); } catch { return json({ error: "bad_endpoint" }, 400); }
    if (host.protocol !== "https:") return json({ error: "bad_endpoint" }, 400);
    await env.DB.prepare(
      "INSERT INTO subs(endpoint,p256dh,auth,created_at,fails,ua,label,device_id) VALUES(?,?,?,?,0,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth, fails=0, ua=excluded.ua, device_id=excluded.device_id"
    ).bind(s.endpoint, s.keys.p256dh, s.keys.auth, Date.now(), cleanStr(req.headers.get("user-agent"), 300), cleanStr(b.label, 80), dev.id).run();
    return json({ ok: true });
  }
  if (p === "/api/unsubscribe" && m === "POST") {
    const b = await req.json().catch(() => ({}));
    if (b && b.endpoint) await env.DB.prepare("DELETE FROM subs WHERE endpoint=?").bind(b.endpoint).run();
    return json({ ok: true });
  }
  let pm;
  if ((pm = p.match(/^\/api\/calls\/([^/]+)\/photos$/)) && m === "POST") {
    if (!ok) return denied(dev);
    if (!env.FILES) return json({ error: "photo storage not configured" }, 503);
    const callId = decodeURIComponent(pm[1]);
    const c = await env.DB.prepare("SELECT id, agency FROM calls WHERE id=?").bind(callId).first();
    if (!c) return json({ error: "call_not_found" }, 404);
    const type = (req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!/^image\/(jpeg|png|webp)$/.test(type)) return json({ error: "send the photo as image/jpeg, png or webp" }, 415);
    const buf = await req.arrayBuffer();
    if (!buf.byteLength) return json({ error: "empty photo" }, 400);
    if (buf.byteLength > 4 * 1024 * 1024) return json({ error: "photo too large (4 MB max)" }, 413);
    const pid = newId();
    await env.FILES.put("photos/" + pid, buf, { httpMetadata: { contentType: type } });
    const now = Date.now();
    await env.DB.prepare("INSERT INTO photos(id,call_id,created_at,name,w,h,size,type,device_id) VALUES(?,?,?,?,?,?,?,?,?)")
      .bind(pid, callId, now, dev.name || "", parseInt(url.searchParams.get("w") || "0", 10) || 0, parseInt(url.searchParams.get("h") || "0", 10) || 0, buf.byteLength, type, dev.id).run();
    await env.DB.prepare("UPDATE calls SET updated_at=? WHERE id=?").bind(now, callId).run();
    const depts = await tagNewMedia(env, "photo", pid, parseDeptList(url.searchParams.get("depts")), c.agency, null);
    return json({ ok: true, id: pid, depts }, 201);
  }
  if ((pm = p.match(/^\/api\/photos\/([A-Za-z0-9_-]+)$/)) && m === "GET") {
    if (!ok) return new Response("Locked", { status: 401 });
    if (!env.FILES) return new Response("No storage", { status: 503 });
    const obj = await env.FILES.get("photos/" + pm[1]);
    if (!obj) return new Response("Not found", { status: 404 });
    return new Response(obj.body, { headers: { "content-type": (obj.httpMetadata && obj.httpMetadata.contentType) || "image/jpeg", "cache-control": "private, max-age=31536000, immutable" } });
  }
  // ---- department tags on one photo/video: GET (approved) / PUT {depts:[ids]} (admin or ingest token) ----
  if ((pm = p.match(/^\/api\/media\/(photo|video)\/([A-Za-z0-9_-]+)\/depts$/)) && (m === "GET" || m === "PUT" || m === "POST")) {
    if (m === "GET" && !ok) return denied(dev);
    if (m !== "GET" && !(await isAdmin(req, env, url))) return json({ error: "admin_only" }, 403);
    const row = await env.DB.prepare(`SELECT id FROM ${pm[1] === "photo" ? "photos" : "videos"} WHERE id=?`).bind(pm[2]).first();
    if (!row) return json({ error: "not_found" }, 404);
    if (m !== "GET") {
      const b = await req.json().catch(() => ({}));
      const list = parseDeptList(b.depts);
      if (list === null) return json({ error: "depts (array of department ids, [] for none) required" }, 400);
      const good = await setMediaDepts(env, pm[1], pm[2], list);
      return json({ ok: true, type: pm[1], id: pm[2], depts: good });
    }
    const ds = (await env.DB.prepare("SELECT dept_id FROM media_depts WHERE media_type=? AND media_id=?").bind(pm[1], pm[2]).all()).results.map((x) => x.dept_id);
    return json({ type: pm[1], id: pm[2], depts: ds });
  }
  // ---- departments ----
  if (p === "/api/depts" && m === "GET") {
    if (url.searchParams.get("lite") && ok) return json({ depts: (await env.DB.prepare("SELECT id, name, match FROM depts ORDER BY sort, name").all()).results });
    if (!ok) return denied(dev);
    const depts = (await env.DB.prepare("SELECT * FROM depts ORDER BY sort, name").all()).results;
    const out = [];
    for (const d of depts) {
      const cnt = await env.DB.prepare(`SELECT COUNT(*) AS n, MAX(p.created_at) AS last FROM photos p WHERE ${tagWhere("photo")}`).bind(d.id).first();
      const cover = cnt.n ? await env.DB.prepare(`SELECT p.id FROM photos p WHERE ${tagWhere("photo")} ORDER BY p.created_at DESC LIMIT 1`).bind(d.id).first() : null;
      const vc = await env.DB.prepare(`SELECT COUNT(*) AS n, MAX(p.created_at) AS last FROM videos p WHERE p.status='ready' AND ${tagWhere("video")}`).bind(d.id).first();
      out.push({ id: d.id, name: d.name, match: d.match, photos: cnt.n, videos: vc.n, last: Math.max(cnt.last || 0, vc.last || 0), cover: cover ? cover.id : "" });
    }
    return json({ depts: out });
  }
  let dm;
  if ((dm = p.match(/^\/api\/depts\/([A-Za-z0-9_-]+)\/photos$/)) && m === "GET") {
    if (!ok) return denied(dev);
    const d = await env.DB.prepare("SELECT * FROM depts WHERE id=?").bind(dm[1]).first();
    if (!d) return json({ error: "dept_not_found" }, 404);
    const before = parseInt(url.searchParams.get("before") || "0", 10) || 0;
    const rows = (await env.DB.prepare(`SELECT p.id, p.created_at, p.name, p.w, p.h, p.call_id, p.dept_id, p.device_id, c.agency, c.time, c.text, c.kind
      FROM photos p LEFT JOIN calls c ON c.id=p.call_id WHERE ${tagWhere("photo")}${before ? " AND p.created_at<?" : ""} ORDER BY p.created_at DESC LIMIT 41`).bind(d.id, ...(before ? [before] : [])).all()).results;
    const vrows = (await env.DB.prepare(`SELECT p.id, p.created_at, p.name, p.size, p.type, p.corner, p.call_id, p.dept_id, p.device_id, c.agency, c.time, c.text, c.kind
      FROM videos p LEFT JOIN calls c ON c.id=p.call_id WHERE p.status='ready' AND ${tagWhere("video")}${before ? " AND p.created_at<?" : ""} ORDER BY p.created_at DESC LIMIT 41`).bind(d.id, ...(before ? [before] : [])).all()).results;
    const own = (r) => { const { device_id, ...rest } = r; return { ...rest, name: dev.admin ? rest.name : "", mine: !!(device_id && device_id === dev.id) }; };
    const all = [...rows.map((r) => ({ r: own(r), v: 0 })), ...vrows.map((r) => ({ r: own(r), v: 1 }))].sort((a, b) => b.r.created_at - a.r.created_at);
    const more = all.length > 40;
    const cut = all.slice(0, 40);
    return json({ dept: { id: d.id, name: d.name, match: d.match }, photos: cut.filter((x) => !x.v).map((x) => x.r), videos: cut.filter((x) => x.v).map((x) => x.r), more });
  }
  if ((dm = p.match(/^\/api\/depts\/([A-Za-z0-9_-]+)\/photos$/)) && m === "POST") {
    if (!(isApproved(dev) && dev.admin) && !(await authed(req))) return json({ error: "admin_only" }, 403);
    if (!env.FILES) return json({ error: "photo storage not configured" }, 503);
    const d = await env.DB.prepare("SELECT id FROM depts WHERE id=?").bind(dm[1]).first();
    if (!d) return json({ error: "dept_not_found" }, 404);
    const type = (req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!/^image\/(jpeg|png|webp)$/.test(type)) return json({ error: "send the photo as image/jpeg, png or webp" }, 415);
    const buf = await req.arrayBuffer();
    if (!buf.byteLength) return json({ error: "empty photo" }, 400);
    if (buf.byteLength > 4 * 1024 * 1024) return json({ error: "photo too large (4 MB max)" }, 413);
    const pid = newId();
    await env.FILES.put("photos/" + pid, buf, { httpMetadata: { contentType: type } });
    await env.DB.prepare("INSERT INTO photos(id,call_id,created_at,name,w,h,size,type,dept_id,device_id) VALUES(?,NULL,?,?,?,?,?,?,?,?)")
      .bind(pid, Date.now(), dev ? dev.name || "" : "", parseInt(url.searchParams.get("w") || "0", 10) || 0, parseInt(url.searchParams.get("h") || "0", 10) || 0, buf.byteLength, type, d.id, dev ? dev.id : null).run();
    await tagNewMedia(env, "photo", pid, null, "", d.id);
    return json({ ok: true, id: pid, depts: [d.id] }, 201);
  }
  if (p === "/api/depts" && m === "POST") {
    if (!(isApproved(dev) && dev.admin) && !(await authed(req))) return json({ error: "admin_only" }, 403);
    const b = await req.json().catch(() => ({}));
    const name = cleanStr(b.name, 60);
    if (!name) return json({ error: "name_required" }, 400);
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) + "-" + newId().slice(0, 4);
    const mx = await env.DB.prepare("SELECT COALESCE(MAX(sort),0)+1 AS s FROM depts").first();
    await env.DB.prepare("INSERT INTO depts(id,name,match,sort,created_at) VALUES(?,?,?,?,?)").bind(id, name, cleanStr(b.match, 300) || name, mx.s, Date.now()).run();
    return json({ ok: true, id }, 201);
  }
  if ((dm = p.match(/^\/api\/depts\/([A-Za-z0-9_-]+)$/)) && (m === "POST" || m === "DELETE")) {
    if (!(isApproved(dev) && dev.admin) && !(await authed(req))) return json({ error: "admin_only" }, 403);
    const d = await env.DB.prepare("SELECT * FROM depts WHERE id=?").bind(dm[1]).first();
    if (!d) return json({ error: "dept_not_found" }, 404);
    if (m === "DELETE") {
      const own = (await env.DB.prepare("SELECT id FROM photos WHERE dept_id=? AND call_id IS NULL").bind(d.id).all()).results;
      if (env.FILES) for (const x of own) await env.FILES.delete("photos/" + x.id);
      await deleteVideoRows(env, (await env.DB.prepare("SELECT id, status, upload_id FROM videos WHERE dept_id=? AND call_id IS NULL").bind(d.id).all()).results);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM videos WHERE dept_id=? AND call_id IS NULL").bind(d.id),
        env.DB.prepare("DELETE FROM media_depts WHERE media_type='photo' AND media_id IN (SELECT id FROM photos WHERE dept_id=? AND call_id IS NULL)").bind(d.id),
        env.DB.prepare("DELETE FROM photos WHERE dept_id=? AND call_id IS NULL").bind(d.id),
        env.DB.prepare("DELETE FROM media_depts WHERE dept_id=?").bind(d.id),
        env.DB.prepare("DELETE FROM depts WHERE id=?").bind(d.id),
      ]);
      return json({ ok: true, deleted: d.id });
    }
    const b = await req.json().catch(() => ({}));
    const name = cleanStr(b.name, 60) || d.name;
    const match = b.match !== undefined ? cleanStr(b.match, 300) : (b.name && d.match === d.name ? name : d.match);
    await env.DB.prepare("UPDATE depts SET name=?, match=? WHERE id=?").bind(name, match, d.id).run();
    return json({ ok: true, id: d.id, name, match });
  }
  if ((pm = p.match(/^\/api\/audio\/([A-Za-z0-9_-]+)$/)) && (m === "GET" || m === "HEAD")) {
    if (!ok) return new Response("Locked", { status: 401 });
    if (!env.FILES) return new Response("No storage", { status: 503 });
    const key = "audio/" + pm[1];
    const head = await env.FILES.head(key);
    if (!head) return new Response("Not found", { status: 404 });
    const size = head.size;
    const type = (head.httpMetadata && head.httpMetadata.contentType) || "audio/mp4";
    const base = { "content-type": type, "accept-ranges": "bytes", "cache-control": "private, max-age=31536000, immutable" };
    const range = req.headers.get("range");
    const rm = range && range.match(/bytes=(\d*)-(\d*)/);
    if (rm && (rm[1] !== "" || rm[2] !== "")) {
      let start, end;
      if (rm[1] === "") { const n = parseInt(rm[2], 10); start = Math.max(0, size - n); end = size - 1; }
      else { start = parseInt(rm[1], 10); end = rm[2] === "" ? size - 1 : Math.min(parseInt(rm[2], 10), size - 1); }
      if (start >= size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
      const obj = m === "HEAD" ? null : await env.FILES.get(key, { range: { offset: start, length: end - start + 1 } });
      return new Response(obj ? obj.body : null, { status: 206, headers: { ...base, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
    }
    const obj = m === "HEAD" ? null : await env.FILES.get(key);
    return new Response(obj ? obj.body : null, { status: 200, headers: { ...base, "content-length": String(size) } });
  }
  // ---- videos: upload (approved devices; dept galleries admin only, like photos) ----
  if (m === "POST" && /^\/api\/(calls\/[^/]+|depts\/[A-Za-z0-9_-]+)\/videos(\/start)?$/.test(p)) {
    const tokenOk = await authed(req);
    if (!ok && !tokenOk) return denied(dev);
    if (!env.FILES) return json({ error: "video storage not configured" }, 503);
    const tg = await videoTarget(env, url, p);
    if (!tg || tg.error) return json({ error: (tg && tg.error) || "not_found" }, 404);
    if (tg.dept && !(ok && dev.admin) && !tokenOk) return json({ error: "admin_only" }, 403);
    const who = ok ? dev : null;
    if (tg.start) {
      const b = await req.json().catch(() => ({}));
      const type = videoType(req, null, b);
      if (!type) return json({ error: "That file isn't a video we can play (send mp4 or mov)." }, 415);
      const size = parseInt(b.size, 10) || 0;
      if (size <= 0) return json({ error: "size (bytes) is required" }, 400);
      if (size > VIDEO_MAX) return json({ error: VIDEO_TOO_BIG, max_bytes: VIDEO_MAX }, 413);
      ctx.waitUntil(sweepStaleVideos(env).catch(() => {}));
      const vid = newId();
      const mp = await env.FILES.createMultipartUpload("videos/" + vid, { httpMetadata: { contentType: type } });
      await env.DB.prepare("INSERT INTO videos(id,call_id,dept_id,created_at,name,device_id,size,type,status,upload_id,part_size,corner) VALUES(?,?,?,?,?,?,?,?,'uploading',?,?,?)")
        .bind(vid, tg.call_id, tg.dept_id, Date.now(), who ? who.name || "" : cleanStr(b.name, 60), who ? who.id : null, size, type, mp.uploadId, VIDEO_PART, cleanCorner(b.corner)).run();
      const depts = await tagNewMedia(env, "video", vid, parseDeptList(b.depts), tg.agency, tg.dept_id);
      return json({ ok: true, id: vid, part_size: VIDEO_PART, parts: Math.ceil(size / VIDEO_PART), type, depts }, 201);
    }
    // single request (small files / ingest): raw body, Content-Length required
    const type = videoType(req, url, null);
    if (!type) return json({ error: "send the video as video/mp4 or video/quicktime" }, 415);
    const len = parseInt(req.headers.get("content-length") || "0", 10) || 0;
    if (len > VIDEO_MAX) return json({ error: VIDEO_TOO_BIG, max_bytes: VIDEO_MAX }, 413);
    if (len > VIDEO_SINGLE_MAX) return json({ error: "too big for one request — use /videos/start + parts" }, 413);
    if (!len || !req.body) return json({ error: "empty video (Content-Length required)" }, 400);
    const vid = newId();
    const fl = new FixedLengthStream(len);
    const pipe = req.body.pipeTo(fl.writable);
    await Promise.all([env.FILES.put("videos/" + vid, fl.readable, { httpMetadata: { contentType: type } }), pipe]);
    const now = Date.now();
    await env.DB.prepare("INSERT INTO videos(id,call_id,dept_id,created_at,name,device_id,size,type,status,upload_id,part_size,corner) VALUES(?,?,?,?,?,?,?,?,'ready',NULL,NULL,?)")
      .bind(vid, tg.call_id, tg.dept_id, now, who ? who.name || "" : cleanStr(url.searchParams.get("name"), 60), who ? who.id : null, len, type, cleanCorner(url.searchParams.get("corner"))).run();
    const depts = await tagNewMedia(env, "video", vid, parseDeptList(url.searchParams.get("depts")), tg.agency, tg.dept_id);
    if (tg.call_id) await env.DB.prepare("UPDATE calls SET updated_at=? WHERE id=?").bind(now, tg.call_id).run();
    return json({ ok: true, id: vid, bytes: len, type, src: `/api/videos/${vid}`, depts }, 201);
  }
  if ((pm = p.match(/^\/api\/videos\/([A-Za-z0-9_-]+)\/(parts\/(\d+)|complete|abort)$/)) && (m === "PUT" || m === "POST")) {
    const tokenOk = await authed(req);
    if (!ok && !tokenOk) return denied(dev);
    if (!env.FILES) return json({ error: "video storage not configured" }, 503);
    const v = await env.DB.prepare("SELECT * FROM videos WHERE id=?").bind(pm[1]).first();
    if (!v) return json({ error: "video_not_found" }, 404);
    if (!tokenOk && v.device_id !== dev.id) return json({ error: "not_your_upload" }, 403);
    if (v.status !== "uploading") return json({ error: "upload already finished" }, 409);
    const up = env.FILES.resumeMultipartUpload("videos/" + v.id, v.upload_id);
    if (pm[3]) {
      const n = parseInt(pm[3], 10);
      const total = Math.ceil(v.size / v.part_size);
      if (n < 1 || n > total) return json({ error: "bad part number" }, 400);
      const buf = await req.arrayBuffer();
      const want = n < total ? v.part_size : v.size - v.part_size * (total - 1);
      if (buf.byteLength !== want) return json({ error: `part ${n} should be ${want} bytes, got ${buf.byteLength}` }, 400);
      const part = await up.uploadPart(n, buf);
      return json({ ok: true, partNumber: part.partNumber, etag: part.etag });
    }
    if (pm[2] === "abort") {
      try { await up.abort(); } catch (e) {}
      await env.DB.batch([env.DB.prepare("DELETE FROM videos WHERE id=?").bind(v.id), env.DB.prepare("DELETE FROM media_depts WHERE media_type='video' AND media_id=?").bind(v.id)]);
      return json({ ok: true, aborted: v.id });
    }
    const b = await req.json().catch(() => ({}));
    const parts = (Array.isArray(b.parts) ? b.parts : []).map((x) => ({ partNumber: parseInt(x.partNumber, 10), etag: String(x.etag || "") })).sort((a, c) => a.partNumber - c.partNumber);
    if (parts.length !== Math.ceil(v.size / v.part_size)) return json({ error: "parts missing" }, 400);
    let obj;
    try { obj = await up.complete(parts); } catch (e) { return json({ error: "couldn't finish the upload: " + (e && e.message || e) }, 400); }
    const now = Date.now();
    await env.DB.prepare("UPDATE videos SET status='ready', upload_id=NULL, size=?, created_at=?, corner=? WHERE id=?").bind(obj && obj.size || v.size, now, b.corner ? cleanCorner(b.corner) : v.corner || "br", v.id).run();
    if (v.call_id) await env.DB.prepare("UPDATE calls SET updated_at=? WHERE id=?").bind(now, v.call_id).run();
    return json({ ok: true, id: v.id, bytes: obj && obj.size || v.size, src: `/api/videos/${v.id}` });
  }
  if ((pm = p.match(/^\/api\/videos\/([A-Za-z0-9_-]+)$/)) && (m === "GET" || m === "HEAD")) {
    if (!ok && !(await authed(req))) return new Response("Locked", { status: 401 });
    if (!env.FILES) return new Response("No storage", { status: 503 });
    const v = await env.DB.prepare("SELECT status, type FROM videos WHERE id=?").bind(pm[1]).first();
    if (!v || v.status !== "ready") return new Response("Not found", { status: 404 });
    return serveRange(req, env, "videos/" + pm[1], v.type || "video/mp4");
  }
  if (p === "/api/test-push" && m === "POST") {
    if (!ok) return denied(dev);
    const b = await req.json().catch(() => ({}));
    if (!b || !b.endpoint) return json({ error: "endpoint required" }, 400);
    const own = await env.DB.prepare("SELECT endpoint FROM subs WHERE endpoint=? AND device_id=?").bind(b.endpoint, dev.id).first();
    if (!own) return json({ error: "not_your_subscription" }, 403);
    const r = await pushAll(env, { title: "📟 Monroe Buff — notifications are on", body: "You'll get a notification like this for every new call.", tag: "test", url: "/" }, b.endpoint);
    return json(r);
  }

  // ---- reporter voice note playback: admin phones only (or the ingest token) ----
  if ((pm = p.match(/^\/api\/calls\/([^/]+)\/voice$/)) && (m === "GET" || m === "HEAD")) {
    if (!((ok && dev.admin) || (await authed(req)))) return new Response("Admin only", { status: 403 });
    if (!env.FILES) return new Response("No storage", { status: 503 });
    return serveRanged(env, req, m, "voice/" + decodeURIComponent(pm[1]), "private, no-store");
  }
  // ---- delete one photo/video: its uploader's own device, the admin device, or the ingest token ----
  if ((pm = p.match(/^\/api\/(photos|videos)\/([A-Za-z0-9_-]+)$/)) && m === "DELETE") {
    const isVid = pm[1] === "videos", mid = pm[2];
    const row = await env.DB.prepare(`SELECT id, call_id, device_id${isVid ? ", status, upload_id" : ""} FROM ${pm[1]} WHERE id=?`).bind(mid).first();
    const allowed = (await authed(req)) || (ok && dev.admin) || (ok && row && row.device_id && row.device_id === dev.id);
    if (!allowed) return ok ? json({ error: "not_your_upload" }, 403) : denied(dev);
    if (!row) return json({ error: isVid ? "video_not_found" : "photo_not_found" }, 404);
    if (isVid) await deleteVideoRows(env, [row]);
    else if (env.FILES) await env.FILES.delete("photos/" + mid);
    await env.DB.batch([env.DB.prepare(`DELETE FROM ${pm[1]} WHERE id=?`).bind(mid), env.DB.prepare("DELETE FROM media_depts WHERE media_type=? AND media_id=?").bind(isVid ? "video" : "photo", mid)]);
    if (row.call_id) await env.DB.prepare("UPDATE calls SET updated_at=? WHERE id=?").bind(Date.now(), row.call_id).run();
    return json({ ok: true, deleted: mid });
  }

  // ---- ingest token below (the admin device may use the DELETE routes too) ----
  // the admin phone may also post its own (manual) calls, add updates and edit calls from the app
  // and every approved phone may report a call (and fix / update / delete the calls it reported)
  const viaToken = await authed(req);
  const appDev = !viaToken && dev && isApproved(dev) ? dev : null;
  const adminDev = appDev && appDev.admin ? appDev : null;
  if (!viaToken) {
    const callOne = /^\/api\/calls\/[^/]+$/.test(p);
    const devRoute = (p === "/api/calls" && m === "POST") || (m === "POST" && /^\/api\/calls\/[^/]+\/(updates|voice)$/.test(p)) || (m === "PATCH" && callOne) || (m === "PATCH" && /^\/api\/updates\/[^/]+$/.test(p)) || (m === "DELETE" && callOne);
    if (!((m === "DELETE" && adminDev) || (devRoute && appDev))) return json({ error: "unauthorized" }, 401);
  }
  // may this (non-token) phone change this call? admin: any manual call; reporter: their own call
  const ownsCall = (c) => viaToken || (c && c.source === "manual" && (adminDev || (appDev && c.device_id && c.device_id === appDev.id)));
  // editing (PATCH): an admin phone may fix ANY call, scanner calls included; reporters only their own manual calls
  const canEditCall = (c) => viaToken || !!(c && adminDev) || ownsCall(c);

  if (p === "/api/admin/vapid" && m === "POST") {
    const b = await req.json().catch(() => ({}));
    if (!b.jwk || !b.jwk.d) return json({ error: "jwk required" }, 400);
    await setConfig(env, "vapid_private_jwk", JSON.stringify(b.jwk));
    vapidKeyCache = null;
    return json({ ok: true });
  }
  if (p === "/api/admin/config" && m === "POST") {
    const b = await req.json().catch(() => ({}));
    if ("access_code" in b) await setConfig(env, "access_code", b.access_code ? cleanStr(b.access_code, 64) : "");
    if (b.admin_key) await setConfig(env, "admin_key_sha256", await sha256hex(String(b.admin_key).trim()));
    if (b.admin_pin) await setConfig(env, "admin_pin_sha256", await sha256hex(String(b.admin_pin).trim()));
    return json({ ok: true, access_code_required: !!(await getConfig(env, "access_code")) });
  }
  if (p === "/api/admin/test-device" && m === "POST" && viaToken) {
    // maintenance: an approved device with no join push (for checking permissions); remove it afterwards via /api/admin/devices/<id> {action:"remove"}
    const b = await req.json().catch(() => ({}));
    const id = newId(), token = b64u(crypto.getRandomValues(new Uint8Array(32))), now = Date.now();
    await env.DB.prepare("INSERT INTO devices(id,token_hash,name,phone,status,admin,created_at,decided_at,last_seen,ua) VALUES(?,?,?,?,'approved',?,?,?,?,?)")
      .bind(id, await sha256hex(token), cleanStr(b.name, 40) || "Tab check", "", b.admin ? 1 : 0, now, now, now, "tab-check").run();
    return json({ ok: true, id, token, admin: !!b.admin }, 201);
  }
  if (p === "/api/admin/subs" && m === "GET") {
    const r = (await env.DB.prepare("SELECT substr(s.endpoint,1,60) AS endpoint, s.created_at, s.last_ok, s.fails, s.label, s.device_id, d.name, d.status FROM subs s LEFT JOIN devices d ON d.id=s.device_id ORDER BY s.created_at DESC").all()).results;
    return json({ count: r.length, subs: r });
  }
  if (p === "/api/admin/push" && m === "POST") {
    const b = await req.json().catch(() => ({}));
    return json(await pushAll(env, { title: cleanStr(b.title, 120) || "📟 Monroe Buff", body: cleanStr(b.body, 400), tag: "admin", url: "/" }, b.endpoint || null));
  }
  if (p === "/api/calls" && m === "POST") {
    const b = await req.json().catch(() => null);
    if (!b) return json({ error: "json body required" }, 400);
    const id = cleanStr(b.id, 80) || newId();
    const existing = await env.DB.prepare("SELECT id FROM calls WHERE id=?").bind(id).first();
    if (existing) return json({ ok: true, id, duplicate: true, pushed: false });
    const now = Date.now();
    const kind = KINDS[cleanStr(b.kind).toLowerCase()] ? cleanStr(b.kind).toLowerCase() : "other";
    const manual = !!appDev || cleanStr(b.source, 20) === "manual";
    if (appDev && !adminDev) {
      const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM calls WHERE device_id=? AND created_at>?").bind(appDev.id, now - 3600000).first();
      if (recent && recent.n >= 10) return json({ error: "too many calls from this phone in the last hour — try again later" }, 429);
    }
    // a manual call may carry the moment it happened (epoch ms): up to 14 days back, not in the future
    const atIn = parseInt(b.at, 10);
    const at = manual && atIn && atIn > now - 14 * 86400000 && atIn <= now + 120000 ? Math.min(atIn, now) : now;
    if (manual && !cleanStr(b.text) && !cleanStr(b.address)) return json({ error: "what happened or an address is required" }, 400);
    const c = {
      id, created_at: at, updated_at: now,
      source: manual ? "manual" : null,
      added_by: manual ? (appDev ? appDev.name || "" : cleanStr(b.added_by, 40)) : null,
      added_admin: appDev ? (adminDev ? 1 : 0) : (b.added_admin ? 1 : 0),
      device_id: appDev ? appDev.id : null,
      time: cleanStr(b.time, 40) || nyTime(at),
      agency: cleanStr(b.agency, 120) || "Unknown agency",
      kind, text: cleanStr(b.text, 1000),
      address: cleanStr(b.address, 200),
      address_sure: b.address_sure === false || b.address_sure === "false" || b.address_sure === 0 ? 0 : 1,
      recording_url: /^https:\/\//.test(cleanStr(b.recording_url)) ? cleanStr(b.recording_url, 500) : "",
      test: b.test && viaToken ? 1 : 0,
      text_yi: appDev ? "" : cleanStr(b.text_yi, 1500),
    };
    await env.DB.prepare("INSERT INTO calls(id,created_at,updated_at,time,agency,kind,text,address,address_sure,recording_url,test,text_yi,source,added_by,added_admin,device_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(c.id, c.created_at, c.updated_at, c.time, c.agency, c.kind, c.text, c.address, c.address_sure, appDev ? "" : c.recording_url, c.test, c.text_yi, c.source, c.added_by, c.added_admin, c.device_id).run();
    // coordinates: exact ones from the reporter's phone (📍 Use my location / a picked suggestion), otherwise geocode the address in the background
    const dc = devCoords(b);
    if (dc) await env.DB.prepare("UPDATE calls SET lat=?, lon=?, geo_src='device' WHERE id=?").bind(dc.lat, dc.lon, c.id).run();
    else ctx.waitUntil(geocodeCall(env, ctx, c.id).catch(() => {}));
    if (!appDev && /^https:\/\//.test(cleanStr(b.audio_url))) {
      await env.DB.prepare("INSERT INTO audio(id,call_id,update_id,created_at,type,size,url) VALUES(?,?,NULL,?,NULL,NULL,?)").bind(newId(), c.id, now, cleanStr(b.audio_url, 500)).run();
    }
    const push = b.push === false ? { skipped: true } : await pushAll(env, callPush({ ...c, address_sure: !!c.address_sure }), null, false, c.kind || "other", c.device_id || null);
    return json({ ok: true, id, source: c.source, push }, 201);
  }
  let mm;
  if ((mm = p.match(/^\/api\/calls\/([^/]+)\/updates$/)) && m === "POST") {
    const callId = decodeURIComponent(mm[1]);
    const c = await env.DB.prepare("SELECT * FROM calls WHERE id=?").bind(callId).first();
    if (!c) return json({ error: "call_not_found", id: callId }, 404);
    // any approved phone may add an update to any call (scanner calls too); editing/deleting stay restricted
    const b = await req.json().catch(() => null);
    if (!b || !cleanStr(b.text)) return json({ error: "text required" }, 400);
    if (appDev && !adminDev && !ownsCall(c)) {
      delete b.address; // someone else's call: an update can't move its address (that is editing)
    }
    const uid = cleanStr(b.id, 80) || newId();
    const dup = await env.DB.prepare("SELECT id FROM updates WHERE id=?").bind(uid).first();
    if (dup) return json({ ok: true, id: uid, duplicate: true, pushed: false });
    const now = Date.now();
    if (appDev) { delete b.audio_url; delete b.recording_url; delete b.text_yi; delete b.address_sure; }
    const u = { id: uid, call_id: callId, created_at: now, time: cleanStr(b.time, 40) || nyTime(now), text: cleanStr(b.text, 1000),
      recording_url: /^https:\/\//.test(cleanStr(b.recording_url)) ? cleanStr(b.recording_url, 500) : "", text_yi: cleanStr(b.text_yi, 1500),
      added_by: appDev ? cleanStr(appDev.name, 40) || "someone" : "", device_id: appDev ? appDev.id : null };
    const stmts = [
      env.DB.prepare("INSERT INTO updates(id,call_id,created_at,time,text,recording_url,text_yi,added_by,device_id) VALUES(?,?,?,?,?,?,?,?,?)").bind(u.id, u.call_id, u.created_at, u.time, u.text, u.recording_url, u.text_yi, u.added_by, u.device_id),
    ];
    // optional: an update can correct / confirm the call's address
    if (b.address !== undefined && cleanStr(b.address)) {
      const sure = b.address_sure === false || b.address_sure === "false" || b.address_sure === 0 ? 0 : 1;
      stmts.push(env.DB.prepare("UPDATE calls SET address=?, address_sure=? WHERE id=?").bind(cleanStr(b.address, 200), sure, callId));
      c.address = cleanStr(b.address, 200); c.address_sure = sure;
    }
    if (/^https:\/\//.test(cleanStr(b.audio_url))) {
      stmts.push(env.DB.prepare("INSERT INTO audio(id,call_id,update_id,created_at,type,size,url) VALUES(?,?,?,?,NULL,NULL,?)").bind(newId(), callId, uid, now, cleanStr(b.audio_url, 500)));
    }
    stmts.push(env.DB.prepare("UPDATE calls SET updated_at=? WHERE id=?").bind(now, callId));
    await env.DB.batch(stmts);
    const push = b.push === false ? { skipped: true } : await pushAll(env, callPush({ ...c, address_sure: !!c.address_sure, test: !!c.test }, u), null, "updates", c.kind || "other", appDev ? appDev.id : null);
    return json({ ok: true, id: uid, call_id: callId, push }, 201);
  }
  if ((mm = p.match(/^\/api\/calls\/([^/]+)$/))) {
    const callId = decodeURIComponent(mm[1]);
    if (m === "DELETE") {
      if (appDev && !adminDev) {
        const row = await env.DB.prepare("SELECT source, device_id FROM calls WHERE id=?").bind(callId).first();
        if (!row) return json({ error: "call_not_found" }, 404);
        if (!ownsCall(row)) return json({ error: "you can only delete calls you reported" }, 403);
      }
      if (env.FILES) { try { await env.FILES.delete("voice/" + callId); } catch (e) {} }
      const phs = (await env.DB.prepare("SELECT id FROM photos WHERE call_id=?").bind(callId).all()).results;
      if (env.FILES) for (const x of phs) await env.FILES.delete("photos/" + x.id);
      const aus = (await env.DB.prepare("SELECT id, url FROM audio WHERE call_id=?").bind(callId).all()).results;
      if (env.FILES) for (const x of aus) if (!x.url) await env.FILES.delete("audio/" + x.id);
      await deleteVideoRows(env, (await env.DB.prepare("SELECT id, status, upload_id FROM videos WHERE call_id=?").bind(callId).all()).results);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM videos WHERE call_id=?").bind(callId),
        env.DB.prepare("DELETE FROM audio WHERE call_id=?").bind(callId),
        env.DB.prepare("DELETE FROM media_depts WHERE media_type='photo' AND media_id IN (SELECT id FROM photos WHERE call_id=?)").bind(callId),
        env.DB.prepare("DELETE FROM photos WHERE call_id=?").bind(callId),
        env.DB.prepare("DELETE FROM updates WHERE call_id=?").bind(callId),
        env.DB.prepare("DELETE FROM calls WHERE id=?").bind(callId),
      ]);
      return json({ ok: true, deleted: callId });
    }
    if (m === "PATCH") {
      const b = await req.json().catch(() => ({}));
      if (appDev) {
        const row = await env.DB.prepare("SELECT source, device_id FROM calls WHERE id=?").bind(callId).first();
        if (!row) return json({ error: "call_not_found" }, 404);
        if (!canEditCall(row)) return json({ error: "you can only edit calls you reported" }, 403);
        for (const k of ["recording_url", "text_yi", "test"]) delete b[k];
        if (b.text !== undefined) {
          const prevT = await env.DB.prepare("SELECT text, text_yi FROM calls WHERE id=?").bind(callId).first();
          if (prevT && prevT.text_yi && cleanStr(b.text, 1000) !== (prevT.text || "")) b.text_yi = ""; // the old Yiddish no longer matches
        }
        if (b.kind !== undefined && !KINDS[String(b.kind).toLowerCase()]) return json({ error: "bad kind" }, 400);
        if (b.kind !== undefined) b.kind = String(b.kind).toLowerCase();
      }
      const fields = ["time", "agency", "kind", "text", "address", "recording_url", "text_yi"];
      const sets = [], vals = [];
      for (const f of fields) if (b[f] !== undefined) { sets.push(`${f}=?`); vals.push(cleanStr(b[f], 1000)); }
      if (b.address_sure !== undefined) { sets.push("address_sure=?"); vals.push(b.address_sure ? 1 : 0); }
      if (b.test !== undefined) { sets.push("test=?"); vals.push(b.test ? 1 : 0); }
      if (!sets.length) return json({ error: "nothing to change" }, 400);
      sets.push("updated_at=?"); vals.push(Date.now());
      const prevRow = await env.DB.prepare("SELECT address, address_sure, geo_src FROM calls WHERE id=?").bind(callId).first();
      await env.DB.prepare(`UPDATE calls SET ${sets.join(",")} WHERE id=?`).bind(...vals, callId).run();
      const dc = devCoords(b);
      const addrChanged = prevRow && ((b.address !== undefined && cleanStr(b.address, 1000) !== (prevRow.address || "")) || (b.address_sure !== undefined && (b.address_sure ? 1 : 0) !== (prevRow.address_sure ? 1 : 0)));
      if (dc) await env.DB.prepare("UPDATE calls SET lat=?, lon=?, geo_src='device' WHERE id=?").bind(dc.lat, dc.lon, callId).run();
      else if (addrChanged || b.clear_coords || (b.agency !== undefined && prevRow && prevRow.geo_src !== "device" && !["addr", "street"].includes(prevRow.geo_src))) {
        await env.DB.prepare("UPDATE calls SET lat=NULL, lon=NULL, geo_src=NULL WHERE id=?").bind(callId).run();
        ctx.waitUntil(geocodeCall(env, ctx, callId).catch(() => {}));
      }
      return json({ ok: true, id: callId });
    }
  }
  if ((mm = p.match(/^\/api\/calls\/([^/]+)\/voice$/)) && m === "POST") {
    // reporter's voice note: stored privately, only admin phones (or the token) can play it back
    if (!env.FILES) return json({ error: "audio storage not configured" }, 503);
    const callId = decodeURIComponent(mm[1]);
    const c = await env.DB.prepare("SELECT id, source, device_id FROM calls WHERE id=?").bind(callId).first();
    if (!c) return json({ error: "call_not_found", id: callId }, 404);
    if (!ownsCall(c)) return json({ error: "you can only add a voice note to a call you reported" }, 403);
    let type = (req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (type === "audio/x-m4a" || type === "audio/m4a") type = "audio/mp4";
    if (!/^audio\/(mp4|mpeg|mp3|aac|ogg|wav|x-wav|webm)$/.test(type)) return json({ error: "send the voice note as audio/mp4, audio/webm, audio/ogg, audio/mpeg or audio/wav" }, 415);
    const buf = await req.arrayBuffer();
    if (!buf.byteLength) return json({ error: "empty audio" }, 400);
    if (buf.byteLength > 10 * 1024 * 1024) return json({ error: "voice note too large (10 MB max)" }, 413);
    await env.FILES.put("voice/" + callId, buf, { httpMetadata: { contentType: type } });
    await env.DB.prepare("UPDATE calls SET voice_type=?, updated_at=? WHERE id=?").bind(type, Date.now(), callId).run();
    return json({ ok: true, call_id: callId, bytes: buf.byteLength, type }, 201);
  }
  if ((mm = p.match(/^\/api\/calls\/([^/]+)\/audio$/)) && m === "POST") {
    if (!env.FILES) return json({ error: "audio storage not configured" }, 503);
    const callId = decodeURIComponent(mm[1]);
    const c = await env.DB.prepare("SELECT id FROM calls WHERE id=?").bind(callId).first();
    if (!c) return json({ error: "call_not_found", id: callId }, 404);
    const updateId = cleanStr(url.searchParams.get("update_id"), 80) || null;
    if (updateId) {
      const u = await env.DB.prepare("SELECT id FROM updates WHERE id=? AND call_id=?").bind(updateId, callId).first();
      if (!u) return json({ error: "update_not_found", update_id: updateId }, 404);
    }
    let type = (req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (type === "audio/x-m4a" || type === "audio/m4a") type = "audio/mp4";
    if (!/^audio\/(mp4|mpeg|mp3|aac|ogg|wav|x-wav|webm)$/.test(type)) return json({ error: "send audio as audio/mp4 (m4a), audio/mpeg, audio/aac, audio/ogg or audio/wav" }, 415);
    const buf = await req.arrayBuffer();
    if (!buf.byteLength) return json({ error: "empty audio" }, 400);
    if (buf.byteLength > 20 * 1024 * 1024) return json({ error: "audio too large (20 MB max)" }, 413);
    const aid = newId();
    await env.FILES.put("audio/" + aid, buf, { httpMetadata: { contentType: type } });
    const now = Date.now();
    // one clip per call / per update: replace any earlier one
    const old = (await env.DB.prepare(updateId ? "SELECT id, url FROM audio WHERE call_id=? AND update_id=?" : "SELECT id, url FROM audio WHERE call_id=? AND update_id IS NULL").bind(...(updateId ? [callId, updateId] : [callId])).all()).results;
    for (const o of old) { if (!o.url) await env.FILES.delete("audio/" + o.id); await env.DB.prepare("DELETE FROM audio WHERE id=?").bind(o.id).run(); }
    await env.DB.prepare("INSERT INTO audio(id,call_id,update_id,created_at,type,size,url) VALUES(?,?,?,?,?,?,NULL)").bind(aid, callId, updateId, now, type, buf.byteLength).run();
    await env.DB.prepare("UPDATE calls SET updated_at=? WHERE id=?").bind(now, callId).run();
    return json({ ok: true, id: aid, call_id: callId, update_id: updateId, bytes: buf.byteLength, src: `/api/audio/${aid}` }, 201);
  }
  if ((mm = p.match(/^\/api\/updates\/([^/]+)$/)) && m === "PATCH") {
    const uid = decodeURIComponent(mm[1]);
    const u = await env.DB.prepare("SELECT call_id, device_id FROM updates WHERE id=?").bind(uid).first();
    if (!u) return json({ error: "update_not_found" }, 404);
    const b = await req.json().catch(() => ({}));
    if (appDev && !adminDev) {
      if (!u.device_id || u.device_id !== appDev.id) return json({ error: "you can only edit your own updates" }, 403);
      for (const k of Object.keys(b)) if (k !== "text") delete b[k];
      if (!cleanStr(b.text)) return json({ error: "text required" }, 400);
    }
    const sets = [], vals = [];
    for (const f of ["time", "text", "text_yi", "recording_url"]) if (b[f] !== undefined) { sets.push(`${f}=?`); vals.push(cleanStr(b[f], 1500)); }
    if (!sets.length) return json({ error: "nothing to change" }, 400);
    await env.DB.batch([
      env.DB.prepare(`UPDATE updates SET ${sets.join(",")} WHERE id=?`).bind(...vals, uid),
      env.DB.prepare("UPDATE calls SET updated_at=? WHERE id=?").bind(Date.now(), u.call_id),
    ]);
    return json({ ok: true, id: uid });
  }
  if ((mm = p.match(/^\/api\/updates\/([^/]+)$/)) && m === "DELETE") {
    const uid = decodeURIComponent(mm[1]);
    const aus = (await env.DB.prepare("SELECT id, url FROM audio WHERE update_id=?").bind(uid).all()).results;
    if (env.FILES) for (const x of aus) if (!x.url) await env.FILES.delete("audio/" + x.id);
    const u = await env.DB.prepare("SELECT call_id FROM updates WHERE id=?").bind(uid).first();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM audio WHERE update_id=?").bind(uid),
      env.DB.prepare("DELETE FROM updates WHERE id=?").bind(uid),
      env.DB.prepare("UPDATE calls SET updated_at=? WHERE id=?").bind(Date.now(), u ? u.call_id : ""),
    ]);
    return json({ ok: true, deleted: uid });
  }
  if ((mm = p.match(/^\/api\/photos\/([A-Za-z0-9_-]+)$/)) && m === "DELETE") {
    const ph = await env.DB.prepare("SELECT call_id FROM photos WHERE id=?").bind(mm[1]).first();
    if (ph) await env.DB.prepare("UPDATE calls SET updated_at=? WHERE id=?").bind(Date.now(), ph.call_id).run();
    if (env.FILES) await env.FILES.delete("photos/" + mm[1]);
    await env.DB.batch([env.DB.prepare("DELETE FROM photos WHERE id=?").bind(mm[1]), env.DB.prepare("DELETE FROM media_depts WHERE media_type='photo' AND media_id=?").bind(mm[1])]);
    return json({ ok: true, deleted: mm[1] });
  }
  if (p === "/api/admin/test-device" && m === "POST") {
    // token only: an approved test phone (no join push to admins); remove it with DELETE /api/admin/devices/<id>
    if (!viaToken) return json({ error: "token_only" }, 403);
    const b = await req.json().catch(() => ({}));
    const id = newId(), token = b64u(crypto.getRandomValues(new Uint8Array(32))), now = Date.now();
    await env.DB.prepare("INSERT INTO devices(id,token_hash,name,phone,status,admin,created_at,decided_at,last_seen,ua) VALUES(?,?,?,'','approved',?,?,?,?,'test')")
      .bind(id, await sha256hex(token), cleanStr(b.name, 40) || "TEST device", b.admin ? 1 : 0, now, now, now).run();
    return json({ ok: true, id, token, admin: !!b.admin }, 201);
  }
  if ((mm = p.match(/^\/api\/admin\/devices\/([A-Za-z0-9_-]+)$/)) && m === "DELETE") {
    // hard delete (ingest token only) — for cleaning up test devices
    if (!(await authed(req))) return json({ error: "token_only" }, 403);
    await env.DB.batch([env.DB.prepare("DELETE FROM subs WHERE device_id=?").bind(mm[1]), env.DB.prepare("DELETE FROM devices WHERE id=?").bind(mm[1])]);
    return json({ ok: true, deleted: mm[1] });
  }
  if ((mm = p.match(/^\/api\/videos\/([A-Za-z0-9_-]+)$/)) && m === "DELETE") {
    const v = await env.DB.prepare("SELECT id, call_id, status, upload_id FROM videos WHERE id=?").bind(mm[1]).first();
    if (!v) return json({ error: "video_not_found" }, 404);
    await deleteVideoRows(env, [v]);
    await env.DB.prepare("DELETE FROM videos WHERE id=?").bind(v.id).run();
    if (v.call_id) await env.DB.prepare("UPDATE calls SET updated_at=? WHERE id=?").bind(Date.now(), v.call_id).run();
    return json({ ok: true, deleted: v.id });
  }
  if ((mm = p.match(/^\/api\/admin\/videos\/([A-Za-z0-9_-]+)\/corner$/)) && m === "POST") {
    // token only: fix a video's sticker overlay (e.g. "none" when the clip already carries the sticker)
    if (!(await authed(req))) return json({ error: "token_only" }, 403);
    const b = await req.json().catch(() => ({}));
    await env.DB.prepare("UPDATE videos SET corner=? WHERE id=?").bind(cleanCorner(b.corner), mm[1]).run();
    return json({ ok: true, id: mm[1], corner: cleanCorner(b.corner) });
  }
  if (p === "/api/admin/prune-subs" && m === "POST") {
    await env.DB.prepare("DELETE FROM subs WHERE device_id IS NULL OR device_id NOT IN (SELECT id FROM devices WHERE status='approved')").run();
    return json({ ok: true });
  }
  if (p === "/api/admin/delete-tests" && m === "POST") {
    const phs = (await env.DB.prepare("SELECT id FROM photos WHERE call_id IN (SELECT id FROM calls WHERE test=1)").all()).results;
    if (env.FILES) for (const x of phs) await env.FILES.delete("photos/" + x.id);
    const aus = (await env.DB.prepare("SELECT id, url FROM audio WHERE call_id IN (SELECT id FROM calls WHERE test=1)").all()).results;
    if (env.FILES) for (const x of aus) if (!x.url) await env.FILES.delete("audio/" + x.id);
    await deleteVideoRows(env, (await env.DB.prepare("SELECT id, status, upload_id FROM videos WHERE call_id IN (SELECT id FROM calls WHERE test=1)").all()).results);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM videos WHERE call_id IN (SELECT id FROM calls WHERE test=1)"),
      env.DB.prepare("DELETE FROM audio WHERE call_id IN (SELECT id FROM calls WHERE test=1)"),
      env.DB.prepare("DELETE FROM media_depts WHERE media_type='photo' AND media_id IN (SELECT id FROM photos WHERE call_id IN (SELECT id FROM calls WHERE test=1))"),
      env.DB.prepare("DELETE FROM photos WHERE call_id IN (SELECT id FROM calls WHERE test=1)"),
      env.DB.prepare("DELETE FROM updates WHERE call_id IN (SELECT id FROM calls WHERE test=1)"),
      env.DB.prepare("DELETE FROM calls WHERE test=1"),
    ]);
    return json({ ok: true });
  }
  return json({ error: "not_found" }, 404);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        let res = await handleApi(req, env, ctx, url);
        // mk26: keep the login cookie set/refreshed for any live (non-removed) device token
        const a = reqDev.get(req);
        if (a && a.tok && a.d && a.d.status !== "removed" && a.d.status !== "denied" && res.status < 500 && !res.headers.has("set-cookie")
            && (cookieTok(req) !== a.tok || url.pathname === "/api/me" || url.pathname === "/api/calls")) {
          try { res.headers.append("set-cookie", devCookie(a.tok)); }
          catch (e) { res = new Response(res.body, res); res.headers.append("set-cookie", devCookie(a.tok)); }
        }
        return res;
      } catch (e) {
        return json({ error: "server_error", words: String(e && e.message || e) }, 500);
      }
    }
    if (/^\/(_worker\.js|tab-site\.json)$/.test(url.pathname) || /\.bak/i.test(url.pathname)) return new Response("Not found", { status: 404 });
    const res = await env.ASSETS.fetch(req);
    if (url.pathname === "/sw.js" || url.pathname.endsWith(".webmanifest")) {
      const r = new Response(res.body, res);
      r.headers.set("cache-control", "no-cache");
      return r;
    }
    return res;
  },
};

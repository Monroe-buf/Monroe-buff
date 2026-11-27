(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const KIND = { fire: "🚒", ems: "🚑", police: "🚓", other: "📟" };
  // a call can carry several departments, stored in "agency" joined with " + " (old single-agency rows have no " + ")
  const AG_SEP = " + ";
  const splitAgency = (a) => String(a || "").split(/\s+\+\s+/).map((x) => x.trim()).filter(Boolean);
  const showAgency = (a) => { const p = splitAgency(a); return p.length > 1 ? p.join(" · ") : String(a || ""); };
  const AGENCIES = [
    ["Monroe PD", "Monroe PD"], ["Monroe FD", "Monroe FD"], ["Monroe EMS", "Monroe EMS"],
    ["Woodbury PD", "Woodbury PD"], ["Woodbury FD", "Woodbury FD"],
    ["Blooming Grove PD", "Blooming Grove PD|BG PD"], ["Blooming Grove EMS", "Blooming Grove EMS|BG EMS"],
    ["Tuxedo FD", "Tuxedo FD"], ["KJ", "KJ|Kiryas Joel|Palm Tree"], ["NY State Police", "State Police|NYSP|Trooper"],
    ["Sheriff", "Sheriff|OCSO|Orange County Sheriff"],
  ];
  // Quick picks for "What happened" in the add/edit call form, by Type. Edit this list freely.
  const WHAT_CHIPS = {
    fire: ["Structure fire", "Fire alarm", "CO alarm", "Brush fire", "Car fire", "Smoke investigation", "Gas leak", "Wires down", "MVA", "PDAA", "MVA with injuries", "MVA with entrapment"],
    ems: ["MVA", "PDAA", "MVA with injuries", "Chest pain", "Unconscious", "Difficulty breathing", "Stroke", "Seizure", "Fall", "Sick person", "Overdose", "Diabetic", "Mental health (MHL) transport", "Lift assist"],
    police: ["MVA", "PDAA", "PD assist", "Dispute", "Alarm", "Suspicious person", "Welfare check", "Traffic hazard"],
  };
  const WHAT_TIPS = { PDAA: "property damage only" }; // optional hover/long-press hint per chip
  const POLL_MS = 10000;
  const state = {
    dev: localStorage.getItem("mb_dev") || "", me: null,
    needCode: false, vapid: "", q: "", kind: "", agency: "", date: "",
    calls: new Map(), seen: new Set(), first: true, more: false, sig: "",
    yi: new Set(), view: "calls",
    focus: new URLSearchParams(location.search).get("call") || "", lastOk: 0, loading: false,
  };

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ICO = {"pin": "<path d=\"M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z\"/><circle cx=\"12\" cy=\"9.5\" r=\"2.5\"/>", "copy": "<rect x=\"9\" y=\"9\" width=\"11\" height=\"11\" rx=\"2\"/><path d=\"M5 15V6a2 2 0 0 1 2-2h9\"/>", "nav": "<path d=\"M3 11l18-8-8 18-2-8-8-2z\"/>", "plus": "<path d=\"M12 5v14M5 12h14\"/>", "camera": "<path d=\"M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z\"/><circle cx=\"12\" cy=\"13.5\" r=\"3.5\"/>", "bell": "<path d=\"M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2z\"/><path d=\"M10 20a2 2 0 0 0 4 0\"/>", "belloff": "<path d=\"M6 16V11a6 6 0 0 1 9.5-4.9M18 11v5l2 2H8\"/><path d=\"M10 20a2 2 0 0 0 4 0\"/><path d=\"M3 3l18 18\"/>", "gear": "<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z\"/>", "loc": "<circle cx=\"12\" cy=\"12\" r=\"7\"/><circle cx=\"12\" cy=\"12\" r=\"2.2\"/><path d=\"M12 2v3M12 19v3M2 12h3M19 12h3\"/>", "cal": "<rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4\"/>", "radio": "<path d=\"M4 12a8 8 0 0 1 16 0\"/><path d=\"M7.5 12a4.5 4.5 0 0 1 9 0\"/><circle cx=\"12\" cy=\"13\" r=\"1.6\"/><path d=\"M12 15v6\"/>", "bldg": "<path d=\"M3 21h18M5 21V10l7-5 7 5v11\"/><path d=\"M9 21v-6h6v6\"/>", "shield": "<path d=\"M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6l8-3z\"/><path d=\"M9 12l2 2 4-4\"/>", "mic": "<rect x=\"9\" y=\"3\" width=\"6\" height=\"11\" rx=\"3\"/><path d=\"M5 11a7 7 0 0 0 14 0M12 18v3\"/>"};
  Object.assign(ICO, {"kpolice": "<path d=\"M12 2.5l8 3v6.2c0 4.8-3.4 8.6-8 9.8-4.6-1.2-8-5-8-9.8V5.5l8-3z\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M12 7.6l1.25 2.55 2.8.4-2.03 1.98.48 2.79L12 14l-2.5 1.32.48-2.79-2.03-1.98 2.8-.4z\" fill=\"#fff\" stroke=\"none\"/>", "kfire": "<path d=\"M12 2.5c.6 3.1 2.6 4.6 4.2 6.5 1.5 1.8 2.3 3.6 2.3 5.6A6.5 6.5 0 0 1 12 21a6.5 6.5 0 0 1-6.5-6.4c0-2.3 1.1-4.1 2.4-5.4.2 1.6.9 2.8 2 3.4-.3-3.6 1-6.8 2.1-10.1z\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M12 12.5c.3 1.4 1.4 2.1 1.9 3a2.2 2.2 0 0 1-1.9 3.3 2.2 2.2 0 0 1-2-3.1c.4-1.1 1.6-1.8 2-3.2z\" fill=\"#fff\" stroke=\"none\"/>", "kems": "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"5\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M10.2 6.5h3.6v3.7h3.7v3.6h-3.7v3.7h-3.6v-3.7H6.5v-3.6h3.7z\" fill=\"#fff\" stroke=\"none\"/>", "kother": "<circle cx=\"12\" cy=\"12\" r=\"9\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M12 7.5v5.5M12 16.2v.3\" stroke=\"#fff\" stroke-width=\"2.4\"/>", "car": "<path d=\"M5 17v2.2M19 17v2.2M3.5 12.5l1.8-5A2 2 0 0 1 7.2 6h9.6a2 2 0 0 1 1.9 1.5l1.8 5\"/><rect x=\"3\" y=\"12\" width=\"18\" height=\"5.5\" rx=\"1.8\" fill=\"currentColor\"/><circle cx=\"7.3\" cy=\"14.7\" r=\"1.1\" fill=\"#fff\" stroke=\"none\"/><circle cx=\"16.7\" cy=\"14.7\" r=\"1.1\" fill=\"#fff\" stroke=\"none\"/>", "play": "<path d=\"M8.5 5.8v12.4a.8.8 0 0 0 1.2.7l10-6.2a.8.8 0 0 0 0-1.4l-10-6.2a.8.8 0 0 0-1.2.7z\" fill=\"currentColor\" stroke=\"none\"/>", "pause": "<rect x=\"6.5\" y=\"5\" width=\"4\" height=\"14\" rx=\"1.2\" fill=\"currentColor\" stroke=\"none\"/><rect x=\"13.5\" y=\"5\" width=\"4\" height=\"14\" rx=\"1.2\" fill=\"currentColor\" stroke=\"none\"/>", "spin": "<path d=\"M12 4a8 8 0 1 0 8 8\" stroke-width=\"2.6\"/>", "vol": "<path d=\"M4 9.5h3.2L12 5.5v13l-4.8-4H4z\"/><path d=\"M15.5 9a4 4 0 0 1 0 6M18.2 6.5a7.5 7.5 0 0 1 0 11\"/>", "volx": "<path d=\"M4 9.5h3.2L12 5.5v13l-4.8-4H4z\"/><path d=\"M16 9.5l5 5M21 9.5l-5 5\"/>", "doc": "<path d=\"M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z\"/><path d=\"M14 3v5h5M9 13h6M9 17h6\"/>", "copy2": "<rect x=\"8\" y=\"8\" width=\"12\" height=\"13\" rx=\"2\"/><path d=\"M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h2\"/>", "trash": "<path d=\"M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6\"/>", "edit": "<path d=\"M4 20h4L19 9l-4-4L4 16z\"/><path d=\"M13.5 6.5l4 4\"/>", "radio2": "<rect x=\"4\" y=\"9\" width=\"16\" height=\"11\" rx=\"2\"/><path d=\"M8 9l9-5M8 14.5h.01M12 13h5M12 16h5\"/>"});
  const ico = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICO[n] || ""}</svg>`;
  function toast(msg, ms = 2800) {
    const t = document.createElement("div");
    t.className = "toast"; t.textContent = msg; document.body.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }
  // mk26: keep the login no matter what the phone does to storage — localStorage + IndexedDB copy +
  // a server-set HttpOnly cookie (restored through /api/session). Only a definitive "device_required"
  // after every restore attempt failed logs a phone out.
  const IDB_TIMEOUT = 2500;
  function idbOpen() {
    return new Promise((res, rej) => {
      try {
        const o = indexedDB.open("mb", 1);
        o.onupgradeneeded = () => { try { o.result.createObjectStore("kv"); } catch (e) {} };
        o.onsuccess = () => res(o.result); o.onerror = () => rej(o.error); o.onblocked = () => rej(new Error("blocked"));
      } catch (e) { rej(e); }
    });
  }
  function withTimeout(p, v) { return Promise.race([p, new Promise((r) => setTimeout(() => r(v), IDB_TIMEOUT))]); }
  async function idbGetDev() {
    try {
      return await withTimeout((async () => {
        const db = await idbOpen();
        return await new Promise((res) => { const q = db.transaction("kv").objectStore("kv").get("mb_dev"); q.onsuccess = () => res(q.result || ""); q.onerror = () => res(""); });
      })().catch(() => ""), "");
    } catch (e) { return ""; }
  }
  async function idbSetDev(v) {
    try {
      await withTimeout((async () => {
        const db = await idbOpen();
        await new Promise((res) => { const tx = db.transaction("kv", "readwrite"); const s = tx.objectStore("kv"); if (v) s.put(v, "mb_dev"); else s.delete("mb_dev"); tx.oncomplete = tx.onerror = tx.onabort = () => res(); });
      })().catch(() => {}), null);
    } catch (e) {}
  }
  function saveDev(tok) {
    state.dev = tok || "";
    try { if (tok) localStorage.setItem("mb_dev", tok); } catch (e) {}
    if (tok) idbSetDev(tok);
  }
  function clearDev() {
    state.dev = "";
    try { localStorage.removeItem("mb_dev"); } catch (e) {}
    idbSetDev("");
  }
  // returns a restored token (different from `bad`), or "" if none could be found
  async function restoreDev(bad) {
    try {
      const r = await fetch("/api/session", { credentials: "same-origin", cache: "no-store" });
      if (r.ok) { const j = await r.json().catch(() => ({})); if (j.token && j.token !== bad) { saveDev(j.token); return j.token; } }
    } catch (e) {}
    const t = await idbGetDev();
    if (t && t !== bad) { saveDev(t); return t; }
    return "";
  }
  let meRetry = 0;
  function retryMe() { clearTimeout(meRetry); meRetry = setTimeout(() => checkMe(), 5000); }
  function headers(extra = {}) {
    const h = { ...extra };
    if (state.dev) h["x-device"] = state.dev;
    return h;
  }
  function audioSrc(src) { return src.startsWith("/api/") && state.dev ? src + "?d=" + encodeURIComponent(state.dev) : src; }
  function videoUrl(id) { return "/api/videos/" + encodeURIComponent(id) + (state.dev ? "?d=" + encodeURIComponent(state.dev) : ""); }
  function videoHtml(v, adm, cls = "") {
    return `<div class="vidwrap${cls}"><div class="vidbox"><video playsinline controls preload="metadata" src="${esc(videoUrl(v.id))}#t=0.1"></video>${v.corner === "none" ? "" : `<img class="vsticker c-${/^(br|bl|tr|tl)$/.test(v.corner || "") ? v.corner : "br"}" src="/icons/sticker.png" alt="" aria-hidden="true">`}<button type="button" class="vfs" data-fs aria-label="Full screen">⛶</button>${adm ? `<button type="button" class="tagbtn" data-tag="video" data-id="${esc(v.id)}" aria-label="Departments">✏️</button>` : ""}${adm || v.mine ? `<button type="button" class="del" data-del="video" data-id="${esc(v.id)}" aria-label="Delete video">🗑</button>` : ""}</div>${v.name && !cls ? `<span class="vby">🎥 ${esc(v.name)}</span>` : ""}</div>`;
  }
  function photoUrl(id) { return "/api/photos/" + encodeURIComponent(id) + (state.dev ? "?d=" + encodeURIComponent(state.dev) : ""); }
  // exact coordinates from the reporter's phone (📍 Use my location / picked suggestion) win; otherwise the address text
  function mapsUrlFor(c) {
    if (c && c.geo_src === "device" && typeof c.lat === "number" && typeof c.lon === "number") return "https://www.google.com/maps/search/?api=1&query=" + c.lat + "," + c.lon;
    return mapsUrl(c.address || "");
  }
  function mapsUrl(addr) {
    const a = /\b(NY|New York)\b/i.test(addr) ? addr : addr + ", NY";
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(a);
  }
  const fmtDay = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
  const fmtKey = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
  function ago(ms) {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + " min ago";
    if (s < 86400) return Math.floor(s / 3600) + " hr ago";
    return fmtDay.format(new Date(ms));
  }
  function dayLabel(ms) {
    return fmtKey.format(new Date(ms)) === fmtKey.format(new Date()) ? "" : fmtDay.format(new Date(ms)) + " · ";
  }

  // ---------- rendering ----------
  const KLABEL2 = { fire: "Fire", ems: "EMS", police: "Police", other: "Call" };
  // ear picture on the play-audio button (Sruly Oct 16), small ▶ / ❚❚ / spinner badge shows the state
  const earIc = (n) => `<img class="ear" src="/icons/play-ear.png?v=mk27" alt="" width="34" height="34"><span class="pst">${ico(n)}</span>`;
  function playerHtml(src, small) {
    if (small) return `<div class="aplay sm" data-asrc="${esc(src)}"><button type="button" class="uplay" data-play="${esc(src)}">▶ Play</button><div class="aprog"><div class="abar" data-seek="${esc(src)}"><i></i></div><span class="atime"></span></div></div>`;
    return `<div class="aplay big" data-asrc="${esc(src)}"><button type="button" class="pbtn" data-play="${esc(src)}" aria-label="Play dispatch audio">${earIc("play")}</button><div class="abar" data-seek="${esc(src)}"><i></i></div><span class="atime">0:00${durCache.has(src) ? " / " + fmtT(durCache.get(src)) : ""}</span><button type="button" class="vbtn" data-amute aria-label="Mute">${ico(player.muted ? "volx" : "vol")}</button></div>`;
  }
  const KICO = { fire: "kfire", ems: "kems", police: "kpolice", other: "kother" };
  // vehicle pictures top-left of each card (Sruly Oct 16): ambulance / 2026 police SUV / fire engine; extra smaller ones when the agency names another service
  const KPIC = { fire: "/icons/kind-fire.png?v=mk27", ems: "/icons/kind-ems.png?v=mk27", police: "/icons/kind-police.png?v=mk27" };
  // real photos (Sruly Oct 20: "everything should be real"): passenger car for MVAs, truck when a truck/tractor-trailer is involved — see CREDITS.md
  const VPIC = { car: "/icons/kind-car.png?v=mk27", truck: "/icons/kind-truck.png?v=mk27" };
  const VLABEL = { car: "Car", truck: "Truck" };
  const MVA_RX = /\b(MVA|MVC|motor vehicle|car (?:accident|crash|fire|vs)|vehicle (?:accident|crash|fire|vs|into|off)|rollover|roll ?over|crash|auto accident|hit and run|collision|accident|struck|vs\.? (?:pole|tree|ped|pedestrian|deer))\b|\u{1F697}|\u{1F699}/iu;
  const TRUCK_RX = /\b(tractor[- ]?trailers?|trucks?|semi|box truck|18[- ]wheeler|dump truck)\b/i;
  // small real-photo chip used where an emoji used to stand for the call type
  const kimg = (k, cls = "kemo") => KPIC[k] ? `<img class="${cls}" src="${KPIC[k].replace(".png", "-96.png")}" alt="" width="18" height="18">` : (KIND[k] || "📟");
  const KRX = { ems: /\b(EMS|ALS|BLS|Ambulance|Paramedics?|Medics?|Hatz[ao]l[ao]h)\b/i, police: /\b(PD|Police|Sheriff|NYSP|State Police|Troopers?)\b/i, fire: /\b(FD|Fire|KJFD)\b(?!\s+Police)/i };
  // AGENCY → real vehicle photo (Sruly's own photos, Oct 20). To add one: drop icons/ag-<name>.png (+ -96.png) and add a line here.
  // kind = which service the photo is for; rx is tested against each " + "-separated part of the call's agency text. First match wins; otherwise the generic KPIC photo.
  const APIC = {
    nysp: { kind: "police", rx: /\b(State Police|NYSP|State Troopers?|Troopers?|Troop [A-Z]|2F\d+)\b/i, src: "/icons/ag-nysp.png?v=mk27" },
    sheriff: { kind: "police", rx: /\bSheriff/i, src: "/icons/ag-sheriff.png?v=mk27" },
    woodbury_pd: { kind: "police", rx: /\bWoodbury\b.*\b(PD|Police)\b/i, src: "/icons/ag-woodbury-pd.png?v=mk27" },
    monroe_pd: { kind: "police", rx: /\bMonroe\b.*\b(PD|Police)\b/i, src: "/icons/kind-police.png?v=mk27" },
    kj_ems: { kind: "ems", rx: /\b(KJ|Kiryas Joel|Hatz[ao]l[ao]h)\b/i, src: "/icons/ag-kj-ems.png?v=mk27" },
    kjfd: { kind: "fire", rx: /\b(KJ ?FD|KJ Fire|Kiryas Joel)\b/i, src: "/icons/ag-kjfd.png?v=mk27" },
    woodbury_ems: { kind: "ems", rx: /\bWoodbury\b.*\b(EMS|Ambulance|ALS|BLS)\b|\bWO2\d\d\b/i, src: "/icons/ag-woodbury-ems.png?v=mk27" },
    monroe_fd: { kind: "fire", rx: /\bMonroe\b.*\b(FD|Fire)\b/i, src: "/icons/ag-monroe-fd.png?v=mk27" },
    monroe_ems: { kind: "ems", rx: /\bMonroe\b.*\b(EMS|Ambulance|ALS|BLS)\b|\bMM4\d\d\b/i, src: "/icons/ag-monroe-ems.png?v=mk27" },
  };
  const partKind = (p) => ["ems", "police", "fire"].find((k) => KRX[k].test(p)) || "";
  function agencyPic(part, kind) {
    for (const v of Object.values(APIC)) if (v.kind === kind && v.rx.test(part)) return v.src;
    return KPIC[kind] || "";
  }
  const small = (src) => src.replace(".png?", "-96.png?");
  function kindPics(c, kind) {
    const parts = String(c.agency || "").split(/\s+\+\s+/).map((x) => x.trim()).filter(Boolean);
    const txt = String(c.text || "") + " " + String(c.call_type || "");
    const veh = MVA_RX.test(txt) ? (TRUCK_RX.test(txt) ? "truck" : "car") : "";
    let main = "", mainAlt = KLABEL2[kind] || "";
    if (KPIC[kind]) {
      const mp = parts.find((p) => partKind(p) === kind) || parts.find((p) => KRX[kind].test(p)) || parts[0] || "";
      main = agencyPic(mp, kind);
    } else if (veh) { main = VPIC[veh]; mainAlt = VLABEL[veh]; }
    if (!main) return "";
    const extra = [];
    if (veh && main !== VPIC[veh]) extra.push([small(VPIC[veh]), VLABEL[veh]]);
    for (const p of parts) {
      const k = partKind(p);
      if (!k || !KPIC[k] || k === kind) continue;
      const s = agencyPic(p, k);
      if (s === main || extra.some((x) => x[0] === small(s))) continue;
      extra.push([small(s), KLABEL2[k]]);
    }
    return `<span class="kpic"><img src="${main}" alt="${esc(mainAlt)}" width="44" height="44">${extra.slice(0, 2).map((x, i) => `<img class="kpic2${i ? " kpic3" : ""}" src="${x[0]}" alt="${esc(x[1])}" width="26" height="26">`).join("")}</span>`;
  }
  // vehicle emoji written into call/update text are dropped on display — the card shows the real photo instead (Sruly Oct 20)
  const VEH_EMO = /[\u{1F690}-\u{1F699}\u{1F69A}\u{1F69B}\u{1F6FB}\u{1F68C}\u{1F68D}\u{1F3CE}]\uFE0F?\s*/gu;
  const deveh = (s) => String(s || "").replace(VEH_EMO, "").trim() || String(s || "");
  // Map: turn-by-turn to the call — Apple Maps on iPhone/iPad, Google Maps elsewhere; exact phone coordinates win over the address text
  function isIOSDev() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function navUrlFor(c) {
    const exact = c && c.geo_src === "device" && typeof c.lat === "number" && typeof c.lon === "number";
    const addr = c.address || "";
    const dest = exact ? c.lat + "," + c.lon : (/\b(NY|New York)\b/i.test(addr) ? addr : addr + ", NY");
    return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(dest);
  }
  // ---- Monroe Lens / Daily Monroe: photos & videos from the two channels, per call ----
  const SRC = {
    monroe_lens: { label: "Monroe Lens", logo: "/icons/src-monroelens.png?v=mk27" },
    daily_monroe: { label: "Daily Monroe", logo: "/icons/src-dailymonroe.png?v=mk27" },
  };
  function mediaUrl(id, what) { return "/api/media/" + encodeURIComponent(id) + "/" + what + (state.dev ? "?d=" + encodeURIComponent(state.dev) : ""); }
  function srcBtn(c, key) {
    const s = (c.media_src || {})[key] || { n: 0, np: 0, nv: 0, thumb: "" };
    return `<button type="button" class="act src s-${key} ${s.n ? "has" : "zero"}" data-src="${key}" data-call="${esc(c.id)}" aria-label="${SRC[key].label}: ${s.n} photos/videos"><span class="aico"><img class="slogo" src="${SRC[key].logo}" alt="" width="20" height="20"><i class="ubadge sbadge">${s.n}</i></span><span>${SRC[key].label}</span></button>`;
  }
  let srcOpen = null;
  async function openSource(callId, key) {
    const c = state.calls.get(callId);
    const sh = $("#srcsheet");
    srcOpen = { callId, key };
    $("#ss-logo").src = SRC[key].logo;
    $("#ss-title").textContent = SRC[key].label;
    $("#ss-sub").textContent = c ? [showAgency(c.agency), c.address].filter(Boolean).join(" · ") : "";
    $("#ss-body").innerHTML = `<p class="ss-empty">Loading…</p>`;
    sh.hidden = false;
    document.body.classList.add("ss-lock");
    let items = [];
    try {
      const r = await fetch(`/api/calls/${encodeURIComponent(callId)}/media?source=${key}`, { headers: headers() });
      items = (await r.json()).items || [];
    } catch (e) { $("#ss-body").innerHTML = `<p class="ss-empty">Couldn't load. Check your connection.</p>`; return; }
    if (!srcOpen || srcOpen.callId !== callId || srcOpen.key !== key) return;
    if (!items.length) { $("#ss-body").innerHTML = `<p class="ss-empty">No ${SRC[key].label} photos or videos for this call yet.</p>`; return; }
    const adm = !!(state.me && state.me.admin);
    const posts = [];
    for (const it of items) {
      const k = it.post_link || it.id;
      let g = posts.find((x) => x.k === k);
      if (!g) posts.push((g = { k, link: it.post_link, cap: it.caption, at: it.posted_at, items: [] }));
      g.items.push(it);
    }
    $("#ss-body").innerHTML = posts.map((g) => `<section class="ss-post">
        <div class="ss-meta">${g.at ? esc(dayLabel(g.at) + new Date(g.at).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" })) : ""}${g.link ? ` · <a href="${esc(g.link)}" target="_blank" rel="noopener">Open post ↗</a>` : ""}</div>
        ${g.cap ? `<p class="ss-cap">${esc(g.cap)}</p>` : ""}
        <div class="ss-grid${g.items.length === 1 ? " one" : ""}">${g.items.map((it) => {
          const del = adm ? `<button type="button" class="del ss-del" data-mdel="${esc(it.id)}" aria-label="Delete">🗑</button>` : "";
          if (it.kind === "video") {
            const src = it.url || mediaUrl(it.id, "file");
            return `<div class="ss-tile vid"><video playsinline controls preload="metadata"${it.poster ? ` poster="${esc(mediaUrl(it.id, "thumb"))}"` : ""} src="${esc(src)}#t=0.1"></video>${it.corner === "none" ? "" : `<img class="vsticker c-${/^(br|bl|tr|tl)$/.test(it.corner || "") ? it.corner : "br"}" src="/icons/sticker.png" alt="" aria-hidden="true">`}${del}</div>`;
          }
          const src = it.url || mediaUrl(it.id, "file");
          return `<div class="ss-tile"><button type="button" class="pic" data-msrc="${esc(src)}" data-cap="${esc((g.cap || "").slice(0, 160))}"><img loading="lazy" src="${esc(src)}" alt=""${it.w && it.h ? ` width="${it.w}" height="${it.h}"` : ""}></button>${del}</div>`;
        }).join("")}</div>
      </section>`).join("");
  }
  function closeSource() {
    srcOpen = null;
    const sh = $("#srcsheet");
    if (sh.hidden) return;
    sh.querySelectorAll("video").forEach((v) => { try { v.pause(); } catch (e) {} });
    sh.hidden = true;
    $("#ss-body").innerHTML = "";
    document.body.classList.remove("ss-lock");
  }
  function wireSource() {
    const sh = $("#srcsheet");
    if (!sh) return;
    $("#ss-close").addEventListener("click", closeSource);
    sh.addEventListener("click", async (e) => {
      if (e.target === sh) return closeSource();
      const d = e.target.closest("[data-mdel]");
      if (d) {
        if (!confirm("Delete this from the app?")) return;
        const r = await fetch("/api/media/" + encodeURIComponent(d.dataset.mdel), { method: "DELETE", headers: headers() }).catch(() => null);
        toast(r && r.ok ? "Deleted" : "Couldn't delete");
        if (srcOpen) openSource(srcOpen.callId, srcOpen.key);
        return;
      }
      const ph = e.target.closest("[data-msrc]");
      if (ph) {
        $("#viewer-img").src = ph.dataset.msrc;
        $("#viewer-cap").textContent = ph.dataset.cap || "";
        $("#viewer").hidden = false;
      }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && $("#viewer").hidden) closeSource(); });
  }
  function cardHtml(c, isNew) {
    const adm = !!(state.me && state.me.admin);
    const kind = KLABEL2[c.kind] ? c.kind : "other";
    const addr = c.address
      ? `<div class="addr"><span class="pin">${ico("pin")}</span><span class="atext">${esc(c.address)}${c.address_sure ? "" : '<span class="unsure">not sure</span>'}</span><button type="button" class="acopy" data-copy="${esc(c.address)}" aria-label="Copy address">${ico("copy2")}</button></div>`
      : `<div class="addr none"><span class="pin">${ico("pin")}</span><span class="atext">Address not given</span></div>`;
    const distl = `<div class="distline" hidden><img class="kemo" src="/icons/kind-car-96.png?v=mk27" alt="" width="18" height="18"><span class="dist" data-dist="${esc(c.id)}"></span></div>`;
    // ▶ Play sits on the card itself whenever the call has dispatch audio; calls without audio show nothing
    const play = c.audio ? playerHtml(audioSrc(c.audio)) : "";
    const ups = (c.updates || []).map((u) => `<li>${adm ? `<button type="button" class="del small" data-del="update" data-id="${esc(u.id)}" aria-label="Delete update">${ico("trash")}</button>` : ""}${adm || u.mine ? `<button type="button" class="del small uedit" data-editupd="${esc(u.id)}" data-text="${esc(u.text)}" aria-label="Edit update">✏️</button>` : ""}<div class="ut">${esc(u.time)}${adm && u.added_by ? ` <span class="ub">· by ${esc(u.added_by)}</span>` : ""}${u.text_yi ? ` <button type="button" class="yi${state.yi.has("u" + u.id) ? " on" : ""}" data-yi="u${esc(u.id)}">${state.yi.has("u" + u.id) ? "English" : "ייִדיש"}</button>` : ""}</div>${u.text_yi && state.yi.has("u" + u.id) ? `<div class="ux rtl" dir="rtl" lang="yi">${esc(u.text_yi)}</div>` : `<div class="ux">${esc(deveh(u.text))}</div>`}${
      u.audio || (adm && u.recording_url) ? `<div class="uacts">${u.audio ? playerHtml(audioSrc(u.audio), true) : ""}${adm && u.recording_url ? `<a class="umhz" href="${esc(u.recording_url)}" target="_blank" rel="noopener" aria-label="Open on OpenMHz">${ico("radio2")}</a>` : ""}</div>` : ""}</li>`).join("");
    const picOne = (p) => `<div class="picwrap"><button type="button" class="pic" data-photo="${esc(p.id)}" data-who="${esc(p.name || "")}" data-at="${p.created_at}" aria-label="Photo${p.name ? " by " + esc(p.name) : ""}"><img loading="lazy" src="${esc(photoUrl(p.id))}" alt=""${p.w && p.h ? ` width="${p.w}" height="${p.h}"` : ""}></button>${p.name ? `<span class="by">📷 ${esc(p.name)}</span>` : ""}${adm ? `<button type="button" class="tagbtn" data-tag="photo" data-id="${esc(p.id)}" aria-label="Departments">✏️</button>` : ""}${adm || p.mine ? `<button type="button" class="del" data-del="photo" data-id="${esc(p.id)}" aria-label="Delete photo">🗑</button>` : ""}</div>`;
    const media = [...(c.photos || []).map((p) => ({ t: p.created_at, h: null, p })), ...(c.videos || []).map((v) => ({ t: v.created_at, h: videoHtml(v, adm) }))].sort((x, y) => x.t - y.t);
    const mediaHtml = media.map((x) => x.h || picOne(x.p)).join("");
    const photos = mediaHtml ? `<div class="photos"><div class="pics">${mediaHtml}</div></div>` : "";
    const nUp = (c.updates || []).length;
    const acts = `<div class="cacts">
        <button type="button" class="act" data-addupd="${esc(c.id)}" aria-label="Add update${nUp ? ` (${nUp} so far)` : ""}"><span class="aico">${ico("doc")}${nUp ? `<i class="ubadge">${nUp}</i>` : ""}</span><span>+ Update</span></button>
        <button type="button" class="act" data-add="${esc(c.id)}"><span class="aico">${ico("camera")}</span><span>+ Photo/Video</span></button>
        ${c.address ? `<a class="act" href="${esc(navUrlFor(c))}" target="_blank" rel="noopener" data-map><span class="aico">${ico("nav")}</span><span>Map</span></a>` : `<button type="button" class="act" disabled><span class="aico">${ico("nav")}</span><span>Map</span></button>`}
        ${srcBtn(c, "monroe_lens")}${srcBtn(c, "daily_monroe")}
      </div>`;
    return `<article class="card ${esc(kind)}${isNew ? " new" : ""}" id="call-${esc(c.id)}">${kindPics(c, kind)}
      <div class="ctop">${KPIC[kind] || (!KPIC[kind] && MVA_RX.test(String(c.text || "") + " " + String(c.call_type || ""))) ? "" : `<span class="kico">${ico(KICO[kind])}</span>`}<span class="klabel">${KLABEL2[kind]}</span><span class="ctime">${esc(dayLabel(c.created_at))}${esc(c.time)}</span><span class="ago" data-ago="${c.created_at}">${ago(c.created_at)}</span>
        ${adm || (c.mine && c.source === "manual") ? `<span class="hacts"><button type="button" class="del hedit" data-editcall="${esc(c.id)}" aria-label="Edit call">${ico("edit")}</button>${adm && c.recording_url ? `<a class="del hedit hmhz" href="${esc(c.recording_url)}" target="_blank" rel="noopener" aria-label="Open on OpenMHz" title="OpenMHz">${ico("radio2")}</a>` : ""}<button type="button" class="del" data-del="call" data-id="${esc(c.id)}" aria-label="Delete call">${ico("trash")}</button></span>` : ""}</div>
      <div class="agency">${esc(showAgency(c.agency))}${c.test ? '<span class="tag">TEST</span>' : ""}</div>${adm && c.source === "manual" && c.added_by ? `<div class="byline">${c.added_admin ? "Added by" : "Reported by"} ${esc(c.added_by)} <small>(admins only)</small></div>` : ""}
      ${c.text_yi && state.yi.has("c" + c.id) ? `<p class="desc rtl" dir="rtl" lang="yi">${esc(c.text_yi)}</p>` : `<p class="desc">${esc(deveh(c.text))}</p>`}
      ${c.text_yi ? `<button type="button" class="yi${state.yi.has("c" + c.id) ? " on" : ""}" data-yi="c${esc(c.id)}">${state.yi.has("c" + c.id) ? "English" : "ייִדיש"}</button>` : ""}
      ${addr}
      ${distl}
      ${play}
      ${adm && c.voice ? `<div class="voicebox"><span>Reporter's voice note <small>(admins only)</small></span><button type="button" class="btn small play" data-play="${esc(audioSrc("/api/calls/" + encodeURIComponent(c.id) + "/voice"))}">▶ Play</button></div>` : ""}
      ${ups ? `<ul class="updates" aria-label="Updates">${ups}</ul>` : ""}
      ${photos}
      ${acts}
    </article>`;
  }
  let renderHeld = false;
  function videoBusy() {
    if (document.fullscreenElement || document.webkitFullscreenElement) return true;
    return [...document.querySelectorAll("#list video")].some((v) => !v.paused && !v.ended || v.webkitDisplayingFullscreen);
  }
  function render() {
    if (videoBusy()) { renderHeld = true; return; }
    renderHeld = false;
    const list = [...state.calls.values()].sort((a, b) => b.created_at - a.created_at);
    const html = list.map((c) => cardHtml(c, !state.first && !state.seen.has(c.id))).join("");
    $("#list").innerHTML = html;
    for (const c of list) state.seen.add(c.id);
    syncPlay();
    watchDurations();
    updateDistances();
    state.first = false;
    const filtering = state.q || state.kind || state.agency || state.date;
    $("#empty").hidden = list.length > 0;
    $("#empty").textContent = state.date && !(state.q || state.kind || state.agency) ? "No calls on that date." : filtering ? "No calls match that search." : "No calls yet. New calls show up here the moment they come in.";
    $("#more").hidden = !state.more;
    if (state.focus) {
      const el = document.getElementById("call-" + state.focus);
      if (el) {
        el.scrollIntoView({ block: "start" });
        el.classList.remove("new"); void el.offsetWidth; el.classList.add("flash");
        state.focus = "";
        history.replaceState(null, "", location.pathname);
      }
    }
  }
  setInterval(() => document.querySelectorAll("[data-ago]").forEach((e) => (e.textContent = ago(+e.dataset.ago))), 30000);


  // ---------- distance + drive time to each call (viewer's position stays on this phone) ----------
  const dist = { on: localStorage.getItem("mb_dist") === "1", pos: null, drive: {}, driveKey: "", lastDrive: 0, busy: false };
  try { const p = JSON.parse(localStorage.getItem("mb_pos") || "null"); if (p && Date.now() - p.ts < 3600000) dist.pos = p; } catch (e) {}
  function milesBetween(a, b, c, d) {
    const r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r;
    const h = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2;
    return 3958.8 * 2 * Math.asin(Math.sqrt(h));
  }
  function fmtMi(mi) { return mi < 10 ? mi.toFixed(1) + " mi" : Math.round(mi) + " mi"; }
  function syncDistBtn() {
    const b = $("#dist"); if (!b) return;
    b.classList.toggle("on", dist.on); b.setAttribute("aria-pressed", dist.on ? "true" : "false");
    b.innerHTML = ico("loc") + `<span class="hl">${dist.on ? "On" : "Distance"}</span>`;
  }
  function getPos(maxAge) {
    return new Promise((res, rej) => {
      if (!navigator.geolocation) return rej({ code: 2 });
      navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, ts: Date.now() }), rej, { enableHighAccuracy: false, timeout: 10000, maximumAge: maxAge });
    });
  }
  async function refreshViewer() {
    if (!dist.on) return;
    try {
      dist.pos = await getPos(300000);
      localStorage.setItem("mb_pos", JSON.stringify(dist.pos)); localStorage.setItem("mb_geo_ok", "1");
      updateDistances();
    } catch (e) {
      if (e && e.code === 1) { dist.on = false; localStorage.setItem("mb_dist", "0"); syncDistBtn(); updateDistances(); toast("Allow location for Monroe Buff in Settings", 4000); }
    }
  }
  function visibleCallIds() {
    const out = [], h = window.innerHeight;
    document.querySelectorAll("#list .dist[data-dist]").forEach((el) => { const r = el.getBoundingClientRect(); if (r.bottom > -h * 0.5 && r.top < h * 1.8) out.push(el.dataset.dist); });
    return out;
  }
  async function fetchDriveTimes() {
    if (!dist.on || !dist.pos || dist.busy) return;
    const key = dist.pos.lat.toFixed(3) + "," + dist.pos.lon.toFixed(3);
    // the whole visible set is re-timed at most every 2 min; calls that just scrolled into view (or arrived) and have no time yet may ask after 15 s
    const since = Date.now() - dist.lastDrive, full = since >= 120000;
    const need = visibleCallIds().map((id) => state.calls.get(id)).filter((c) => c && typeof c.lat === "number" && (full || !(dist.driveKey === key && dist.drive[c.id] !== undefined)));
    if (!need.length) return;
    if (!full && since < 15000) { clearTimeout(dist.retry); dist.retry = setTimeout(() => fetchDriveTimes(), 15500 - since); return; }
    if (dist.driveKey !== key) dist.drive = {};
    dist.busy = true; dist.lastDrive = Date.now(); dist.driveKey = key;
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 3500);
    try {
      const batch = need.slice(0, 50);
      const r = await fetch("/api/drive-times", { method: "POST", signal: ac.signal, headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ from: [dist.pos.lat, dist.pos.lon], to: batch.map((c) => [c.lat, c.lon]) }) });
      const j = await r.json().catch(() => ({}));
      if (j.ok && j.minutes) batch.forEach((c, i) => { dist.drive[c.id] = j.minutes[i] === null ? null : { min: j.minutes[i], mi: j.miles ? j.miles[i] : null }; });
    } catch (e) {} finally { clearTimeout(t); dist.busy = false; }
    updateDistances(true);
  }
  function updateDistances(noFetch) {
    const els = document.querySelectorAll(".dist[data-dist]");
    for (const el of els) {
      const c = state.calls.get(el.dataset.dist);
      const line = el.closest(".distline");
      if (!dist.on || !dist.pos || !c || typeof c.lat !== "number") { el.textContent = ""; if (line) line.hidden = true; continue; }
      if (line) line.hidden = false;
      const approx = c.geo_src === "town" || !c.address_sure; // town-centre or unsure address: show as an estimate
      const crow = milesBetween(dist.pos.lat, dist.pos.lon, c.lat, c.lon);
      const d = dist.drive[c.id];
      const real = d && d.min && dist.driveKey === dist.pos.lat.toFixed(3) + "," + dist.pos.lon.toFixed(3);
      const mi = real && d.mi ? d.mi : crow;
      const min = real ? d.min + " min" : "~" + Math.max(1, Math.round((crow * 1.3) / 30 * 60)) + " min";
      el.textContent = (approx ? "~" : "") + fmtMi(mi) + " · " + (approx && min[0] !== "~" ? "~" : "") + min;
    }
    if (!noFetch) fetchDriveTimes();
  }
  function wireDist() {
    syncDistBtn();
    $("#dist").addEventListener("click", async () => {
      if (dist.on) { dist.on = false; localStorage.setItem("mb_dist", "0"); localStorage.setItem("mb_dist_off", "1"); syncDistBtn(); updateDistances(); toast("Distance to calls is off"); return; }
      $("#dist").innerHTML = ico("loc") + '<span class="hl">…</span>';
      try {
        dist.pos = await getPos(60000);
        dist.on = true; localStorage.setItem("mb_dist", "1"); localStorage.setItem("mb_pos", JSON.stringify(dist.pos)); localStorage.setItem("mb_geo_ok", "1"); localStorage.removeItem("mb_dist_off");
        syncDistBtn(); updateDistances(); toast("Showing miles and drive time to each call. Your location stays on this phone.", 4000);
      } catch (e) {
        syncDistBtn();
        toast(e && e.code === 1 ? "Allow location for Monroe Buff in Settings" : "Couldn't get your location. Try again.", 4000);
      }
    });
    let st = 0;
    window.addEventListener("scroll", () => { clearTimeout(st); st = setTimeout(() => { if (dist.on) fetchDriveTimes(); }, 700); }, { passive: true });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshViewer(); });
    setInterval(() => { if (dist.on && document.visibilityState === "visible") fetchDriveTimes(); }, 125000);
    refreshViewer();
    autoDist();
  }
  // location allowed before (this phone said yes once) → distance turns itself on when the app opens, unless they switched it off
  async function autoDist() {
    if (dist.on || localStorage.getItem("mb_dist_off") === "1") return;
    let granted = localStorage.getItem("mb_geo_ok") === "1";
    try { if (!granted && navigator.permissions && navigator.permissions.query) granted = (await navigator.permissions.query({ name: "geolocation" })).state === "granted"; } catch (e) {}
    if (!granted) return;
    try {
      dist.pos = await getPos(300000);
      dist.on = true; localStorage.setItem("mb_dist", "1"); localStorage.setItem("mb_pos", JSON.stringify(dist.pos)); localStorage.setItem("mb_geo_ok", "1");
      syncDistBtn(); updateDistances();
    } catch (e) { syncDistBtn(); }
  }

  // ---------- data ----------
  function query(extra = {}) {
    const p = new URLSearchParams({ limit: state.date ? "50" : "60" });
    if (state.date) p.set("date", state.date);
    if (state.q) p.set("q", state.q);
    if (state.kind) p.set("kind", state.kind);
    if (state.agency) p.set("agency", state.agency);
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return "/api/calls?" + p.toString();
  }
  function setStatus(ok, text) {
    const d = $("#live-dot");
    d.className = "dot " + (ok ? "live" : "down");
    $("#status").textContent = text;
  }
  async function refresh(reset = false) {
    if (state.needCode) return;
    try {
      const r = await fetch(query(), { headers: headers(), cache: "no-store" });
      if (r.status === 401 || r.status === 403) return checkMe();
      if (!r.ok) throw new Error("HTTP " + r.status);
      const data = await r.json();
      if (data.me) applyMe(data.me);
      if (reset) { state.calls.clear(); state.more = data.more; }
      else if (state.calls.size === 0) state.more = data.more;
      const sig = JSON.stringify([state.me && state.me.admin, data.calls.map((c) => [c.id, c.updated_at, c.voice, c.mine, c.address, c.lat, c.geo_src, c.updates.length, (c.photos || []).length, (c.videos || []).length, c.audio])]);
      for (const c of data.calls) state.calls.set(c.id, c);
      // drop calls deleted on the server from the top page window
      if (!reset && data.calls.length) {
        const oldest = data.calls[data.calls.length - 1].created_at;
        const ids = new Set(data.calls.map((c) => c.id));
        for (const [id, c] of state.calls) if (c.created_at >= oldest && !ids.has(id)) state.calls.delete(id);
      } else if (!reset && !data.calls.length && !state.more) state.calls.clear();
      if (reset || sig !== state.sig) { state.sig = sig; render(); }
      if (state.focus && !document.getElementById("call-" + state.focus)) focusMissing();
      state.lastOk = Date.now();
      setStatus(true, "Live · checks every 10 s");
    } catch (e) {
      console.error("refresh failed", e && e.stack ? e.stack : e);
      setStatus(false, navigator.onLine ? "Can't reach the board — retrying" : "Offline — retrying");
    }
  }
  async function loadOlder() {
    const list = [...state.calls.values()];
    if (!list.length) return;
    const oldest = Math.min(...list.map((c) => c.created_at));
    $("#more").disabled = true;
    try {
      const r = await fetch(query({ before: String(oldest) }), { headers: headers(), cache: "no-store" });
      const data = await r.json();
      for (const c of data.calls) { state.calls.set(c.id, c); state.seen.add(c.id); }
      state.more = data.more;
      render();
    } finally { $("#more").disabled = false; }
  }
  async function focusMissing() {
    // a call opened from a notification that is outside the current filter: clear filters
    if (state.q || state.kind || state.agency) { setFilters({ q: "", kind: "", agency: "" }); }
  }

  // ---------- audio ----------
  const player = new Audio();
  player.preload = "none";
  let playSrc = "", playState = "idle";
  const durCache = new Map(); // src -> seconds, so the card can show "0:00 / 0:24" before anyone presses Play
  function syncPlay() {
    document.querySelectorAll("[data-play]").forEach((b) => {
      const mine = b.dataset.play === playSrc;
      const st = mine ? playState : "idle";
      b.classList.toggle("playing", mine && st === "playing");
      b.classList.toggle("loading", mine && st === "loading");
      if (b.classList.contains("pbtn")) {
        const want = st === "playing" ? "pause" : st === "loading" ? "spin" : "play";
        if (b.dataset.ic !== want) { b.innerHTML = earIc(want); b.dataset.ic = want; }
        b.setAttribute("aria-label", st === "playing" ? "Pause" : st === "error" ? "Can't play this recording" : "Play dispatch audio");
        b.classList.toggle("err", st === "error");
      } else b.textContent = st === "playing" ? "❚❚ Pause" : st === "loading" ? "Loading…" : st === "error" ? "Can't play" : "▶ Play";
    });
    document.querySelectorAll("[data-amute]").forEach((b) => { b.innerHTML = ico(player.muted ? "volx" : "vol"); b.setAttribute("aria-label", player.muted ? "Unmute" : "Mute"); b.classList.toggle("on", player.muted); });
    syncProg();
  }
  const fmtT = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  function syncProg() {
    const dur = isFinite(player.duration) ? player.duration : 0, cur = player.currentTime || 0;
    if (dur && playSrc) durCache.set(playSrc, dur);
    document.querySelectorAll("[data-asrc]").forEach((el) => {
      const mine = el.dataset.asrc === playSrc && playState !== "idle" && playState !== "error";
      el.classList.toggle("active", mine);
      const bar = el.querySelector(".abar i"), t = el.querySelector(".atime");
      if (bar) bar.style.width = mine && dur ? Math.min(100, (cur / dur) * 100) + "%" : "0%";
      if (!t) return;
      if (el.classList.contains("sm")) { t.textContent = mine ? fmtT(cur) + (dur ? " / " + fmtT(dur) : "") : ""; return; }
      const d = mine && dur ? dur : durCache.get(el.dataset.asrc);
      t.textContent = (mine ? fmtT(cur) : "0:00") + (d ? " / " + fmtT(d) : "");
    });
  }
  // read each visible recording's length (metadata only, two at a time) so the card shows its duration up front
  const durQ = [], durBusy = new Set();
  function durPump() {
    while (durBusy.size < 2 && durQ.length) {
      const src = durQ.shift();
      if (durCache.has(src) || durBusy.has(src)) continue;
      durBusy.add(src);
      const a = new Audio(); a.preload = "metadata"; a.muted = true;
      let done = false;
      const fin = () => { if (done) return; done = true; clearTimeout(tm); if (isFinite(a.duration) && a.duration > 0) durCache.set(src, a.duration); a.removeAttribute("src"); try { a.load(); } catch (e) {} durBusy.delete(src); syncProg(); durPump(); };
      const tm = setTimeout(fin, 8000);
      a.addEventListener("loadedmetadata", fin); a.addEventListener("error", fin);
      a.src = src;
    }
  }
  const durIO = "IntersectionObserver" in window ? new IntersectionObserver((ents) => {
    for (const e of ents) if (e.isIntersecting) { durIO.unobserve(e.target); const src = e.target.dataset.asrc; if (src && !durCache.has(src)) { durQ.push(src); } }
    durPump();
  }, { rootMargin: "300px 0px" }) : null;
  function watchDurations() {
    if (!durIO) return;
    durIO.disconnect();
    document.querySelectorAll("#list .aplay.big[data-asrc]").forEach((el) => { if (!durCache.has(el.dataset.asrc)) durIO.observe(el); });
  }
  function seekTo(src, ev, bar) {
    if (src !== playSrc || !isFinite(player.duration) || !player.duration) { togglePlay(src); return; }
    const r = bar.getBoundingClientRect();
    player.currentTime = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * player.duration;
    syncProg();
  }
  function setPlay(st) { playState = st; syncPlay(); }
  player.addEventListener("playing", () => setPlay("playing"));
  player.addEventListener("waiting", () => setPlay("loading"));
  player.addEventListener("pause", () => setPlay(player.ended ? "idle" : "paused"));
  player.addEventListener("ended", () => setPlay("idle"));
  player.addEventListener("error", () => setPlay("error"));
  player.addEventListener("timeupdate", syncProg);
  player.addEventListener("loadedmetadata", syncProg);
  function togglePlay(src) {
    if (src === playSrc && !player.paused) { player.pause(); return; }
    if (src !== playSrc) { playSrc = src; player.src = src; }
    setPlay("loading");
    const pr = player.play();
    if (pr && pr.catch) pr.catch(() => setPlay("error"));
  }

  // ---------- photos ----------
  let photoTarget = null;
  function loadImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { res(img); setTimeout(() => URL.revokeObjectURL(url), 1000); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("Couldn't read that photo")); };
      img.src = url;
    });
  }

  // Smart sticker spot: score each corner of a ~160px copy by edge energy + colour variance (+ a little for
  // flame/emergency-red pixels) and put the logo on the emptiest one (sky, road, wall), not on the subject.
  const CORNERS = ["br", "bl", "tr", "tl"];
  function pickCorner(src, sw, sh, opt = {}) {
    try {
      if (!sw || !sh) return "br";
      const W = 160, H = Math.max(24, Math.min(480, Math.round((W * sh) / sw)));
      const cv = document.createElement("canvas");
      cv.width = W; cv.height = H;
      const cx = cv.getContext("2d", { willReadFrequently: true });
      cx.drawImage(src, 0, 0, W, H);
      const d = cx.getImageData(0, 0, W, H).data;
      const n = W * H, L = new Float32Array(n), hot = new Uint8Array(n);
      let lsum = 0;
      for (let i = 0, j = 0; i < n; i++, j += 4) {
        const r = d[j], g = d[j + 1], b = d[j + 2];
        const l = 0.299 * r + 0.587 * g + 0.114 * b;
        L[i] = l; lsum += l;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        // flames, emergency red/orange/yellow paint, light bars: saturated warm or very bright saturated
        if (mx > 120 && (mx - mn) > 0.42 * mx && r >= g && g >= b * 0.6 && r > b + 40) hot[i] = 1;
      }
      if (lsum / n < 3) return opt.blackNull ? null : "br"; // black frame (video not decoded yet)
      const G = new Float32Array(n);
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        const gx = L[i - W + 1] + 2 * L[i + 1] + L[i + W + 1] - L[i - W - 1] - 2 * L[i - 1] - L[i + W - 1];
        const gy = L[i + W - 1] + 2 * L[i + W] + L[i + W + 1] - L[i - W - 1] - 2 * L[i - W] - L[i - W + 1];
        G[i] = Math.min(255, Math.sqrt(gx * gx + gy * gy) / 4);
      }
      const s = W * 0.15, pad = Math.min(W, H) * 0.035;
      const vOff = opt.vOff != null ? opt.vOff * W : pad; // videos: the sticker sits clear of the player controls
      const grow = s * 0.45; // look a bit around the sticker too
      const bias = { br: 0, bl: 1.5, tr: 2.5, tl: 3 };
      let best = "br", bestScore = Infinity;
      for (const c of CORNERS) {
        const left = c[1] === "l", top = c[0] === "t";
        const x0 = Math.max(1, Math.floor((left ? pad : W - pad - s) - grow)), x1 = Math.min(W - 1, Math.ceil((left ? pad + s : W - pad) + grow));
        const y0 = Math.max(1, Math.floor((top ? vOff : H - vOff - s) - grow)), y1 = Math.min(H - 1, Math.ceil((top ? vOff + s : H - vOff) + grow));
        let gs = 0, ls = 0, l2 = 0, hs = 0, k = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const i = y * W + x, l = L[i];
          gs += G[i]; ls += l; l2 += l * l; hs += hot[i]; k++;
        }
        if (!k) continue;
        const mean = ls / k, sd = Math.sqrt(Math.max(0, l2 / k - mean * mean));
        const score = gs / k + 0.35 * sd + 40 * (hs / k) + bias[c];
        if (opt.debug) (opt.scores ||= {})[c] = Math.round(score * 10) / 10;
        if (score < bestScore) { bestScore = score; best = c; }
      }
      return best;
    } catch (e) { return "br"; }
  }
  window.__mbPickCorner = pickCorner; // for the in-browser self-test only

  // Already stickered? Re-shared photos (saved from the app, the WhatsApp group, screenshots) can carry the
  // Monroe Buff sticker already. Look for it anywhere in the frame: colour template match (masked normalised
  // cross-correlation) of the logo at 8–30% of the width, coarse over the whole picture, then refined at higher
  // resolution around the best spots. Only a clear match skips the stamp; anything unsure still gets stamped.
  const STICKER_HIT = 0.62;
  const STK_SCALES = [0.08, 0.09, 0.1, 0.112, 0.125, 0.14, 0.157, 0.176, 0.197, 0.22, 0.247, 0.276, 0.3, 0.33, 0.36];
  // a see-through sticker (Sruly's own, the road showing through it) scores ~0.6 on BOTH looks at the same spot;
  // plain photos never get both looks over 0.5 in one place (test set: ≤0.48 light, ≤0.37 dark)
  const STICKER_PAIR = 0.5;
  const stkTplCache = new Map();
  function stkTpl(logo, d) {
    const key = (logo.__k || (logo.__k = Math.random().toString(36))) + ":" + d;
    if (stkTplCache.has(key)) return stkTplCache.get(key);
    const cv = document.createElement("canvas");
    cv.width = d; cv.height = d;
    const cx = cv.getContext("2d", { willReadFrequently: true });
    cx.imageSmoothingQuality = "high";
    cx.drawImage(logo, 0, 0, d, d);
    const a = cx.getImageData(0, 0, d, d).data;
    let amax = 0;
    for (let j = 3; j < a.length; j += 4) if (a[j] > amax) amax = a[j];
    const r2 = (0.46 * d) * (0.46 * d), c0 = (d - 1) / 2;
    const ox = [], oy = [], vr = [], vg = [], vb = [];
    for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) {
      const j = (y * d + x) * 4;
      if (a[j + 3] < amax * 0.85 || (x - c0) * (x - c0) + (y - c0) * (y - c0) > r2) continue;
      ox.push(x); oy.push(y); vr.push(a[j]); vg.push(a[j + 1]); vb.push(a[j + 2]);
    }
    const n = ox.length, T = new Float32Array(n * 3);
    let nrm = 0;
    for (const [ch, v] of [[0, vr], [1, vg], [2, vb]]) {
      let m = 0; for (let k = 0; k < n; k++) m += v[k]; m /= n || 1;
      for (let k = 0; k < n; k++) { const t = v[k] - m; T[k * 3 + ch] = t; nrm += t * t; }
    }
    const t = { d, n, ox: Int16Array.from(ox), oy: Int16Array.from(oy), T, nrm: Math.sqrt(nrm) };
    stkTplCache.set(key, t);
    return t;
  }
  function stkPixels(src, sw, sh, W) {
    const H = Math.max(8, Math.min(W * 3, Math.round((W * sh) / sw)));
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const cx = cv.getContext("2d", { willReadFrequently: true });
    cx.imageSmoothingQuality = "high";
    cx.drawImage(src, 0, 0, W, H);
    return { d: cx.getImageData(0, 0, W, H).data, W, H };
  }
  function stkNcc(img, t, x0, y0) {
    const { d, W } = img, { n, ox, oy, T } = t;
    let num = 0, s0 = 0, s1 = 0, s2 = 0, q0 = 0, q1 = 0, q2 = 0;
    for (let k = 0; k < n; k++) {
      const j = ((y0 + oy[k]) * W + x0 + ox[k]) * 4, k3 = k * 3;
      const r = d[j], g = d[j + 1], b = d[j + 2];
      num += T[k3] * r + T[k3 + 1] * g + T[k3 + 2] * b;
      s0 += r; s1 += g; s2 += b; q0 += r * r; q1 += g * g; q2 += b * b;
    }
    const v = q0 - (s0 * s0) / n + q1 - (s1 * s1) / n + q2 - (s2 * s2) / n;
    if (v < n * 3 * 16) return 0; // flat patch (sd < 4): nothing to match
    return num / (t.nrm * Math.sqrt(v));
  }
  // → { score 0..1, x, y, size } in source pixels (score ≥ STICKER_HIT means the sticker is already there)
  // the sticker shows up in two looks: the app's own (light ring) and a darker re-rendered one burned into
  // re-shared videos/photos; match either
  let darkLogo = null;
  function findSticker(src, sw, sh, logo) {
    const a = findSticker1(src, sw, sh, logo);
    if (!darkLogo || a.score >= STICKER_HIT) return a;
    const b = findSticker1(src, sw, sh, darkLogo);
    const best = b.score > a.score ? b : a;
    if (best.score < STICKER_HIT && Math.min(a.score, b.score) >= STICKER_PAIR && a.size && b.size) {
      const m = Math.max(a.size, b.size);
      const near = Math.hypot(a.x + a.size / 2 - b.x - b.size / 2, a.y + a.size / 2 - b.y - b.size / 2) <= 0.15 * m;
      if (near && Math.abs(a.size - b.size) <= 0.2 * m) return { ...best, score: STICKER_HIT, pair: [a.score, b.score] };
    }
    return best;
  }
  function findSticker1(src, sw, sh, logo) {
    const out = { score: 0, x: 0, y: 0, size: 0 };
    try {
      if (!sw || !sh || !logo) return out;
      const CW = 128, FW = 384;
      const co = stkPixels(src, sw, sh, CW);
      if (co.H < 8) return out;
      const cands = [];
      for (const f of STK_SCALES) {
        const t = stkTpl(logo, Math.round(f * CW));
        if (t.d >= co.H || t.n < 20) continue;
        const st = t.d > 24 ? 2 : 1;
        let best = -1, bx = 0, by = 0;
        for (let y = 0; y + t.d <= co.H; y += st) for (let x = 0; x + t.d <= CW; x += st) {
          const s = stkNcc(co, t, x, y);
          if (s > best) { best = s; bx = x; by = y; }
        }
        cands.push({ f, s: best, x: bx, y: by });
      }
      cands.sort((a, b) => b.s - a.s);
      const fi = stkPixels(src, sw, sh, FW), k = FW / CW;
      for (const c of cands.slice(0, 4)) {
        for (const m of [0.94, 1, 1.06]) {
          const t = stkTpl(logo, Math.round(c.f * m * FW));
          if (t.d >= fi.H) continue;
          const cx0 = Math.round((c.x + c.f * CW / 2) * k - t.d / 2), cy0 = Math.round((c.y + c.f * CW / 2) * k - t.d / 2);
          for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
            const x = cx0 + dx, y = cy0 + dy;
            if (x < 0 || y < 0 || x + t.d > FW || y + t.d > fi.H) continue;
            const s = stkNcc(fi, t, x, y);
            if (s > out.score) { out.score = s; out.x = Math.round((x * sw) / FW); out.y = Math.round((y * sw) / FW); out.size = Math.round((t.d * sw) / FW); }
          }
        }
      }
    } catch (e) { out.score = 0; }
    out.score = Math.round(out.score * 1000) / 1000;
    return out;
  }
  window.__mbFindSticker = findSticker; // for the in-browser self-test only
  // first useful frame of a picked video (~1 s in) → corner; never blocks the upload for long
  function videoCorner(file) {
    return new Promise((res) => {
      let done = false, url = "", tried = false;
      const v = document.createElement("video");
      const fin = (c) => { if (done) return; done = true; clearTimeout(t); try { v.pause(); v.removeAttribute("src"); v.load(); v.remove(); } catch (e) {} if (url) URL.revokeObjectURL(url); res(c || "br"); };
      const t = setTimeout(() => fin("br"), 8000);
      const logoP = logoImage().catch(() => null);
      const grab = async () => {
        const c = v.videoWidth ? pickCorner(v, v.videoWidth, v.videoHeight, { vOff: 0.15, blackNull: true }) : null;
        if (c) {
          // the frame already shows the Monroe Buff sticker (a re-shared clip): no overlay on this video
          const logo = await Promise.race([logoP, new Promise((r) => setTimeout(() => r(null), 1500))]);
          if (logo && findSticker(v, v.videoWidth, v.videoHeight, logo).score >= STICKER_HIT) return fin("none");
        }
        if (c || tried) return fin(c || "br");
        // some iPhones only paint a frame once it has played: play muted for a moment, then look again
        tried = true;
        Promise.resolve(v.play()).catch(() => {}).then(() => setTimeout(() => { try { v.pause(); } catch (e) {} grab(); }, 350));
      };
      try {
        url = URL.createObjectURL(file);
        v.muted = true; v.defaultMuted = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.setAttribute("muted", ""); v.preload = "auto";
        v.style.cssText = "position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0;pointer-events:none";
        v.onloadedmetadata = () => { try { v.currentTime = Math.min(1, (v.duration || 2) * 0.3); } catch (e) { grab(); } };
        v.onseeked = grab;
        v.onerror = () => fin("br");
        document.body.appendChild(v);
        v.src = url;
        v.load();
      } catch (e) { fin("br"); }
    });
  }
  window.__mbVideoCorner = videoCorner; // for the in-browser self-test only
  let logoPromise;
  function logoImage() {
    const darkP = new Promise((r) => { if (darkLogo) return r(); const dI = new Image(); dI.onload = () => { darkLogo = dI; r(); }; dI.onerror = () => r(); dI.src = "/icons/sticker-dark.png"; });
    return (logoPromise ||= darkP.then(() => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = "/icons/sticker.png"; })));
  }
  async function shrink(file) {
    const img = await loadImage(file);
    const max = 1600;
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    let sticker = "";
    try {
      const logo = await logoImage();
      const had = findSticker(cv, w, h, logo);
      if (had.score >= STICKER_HIT) sticker = "existing"; // already carries the Monroe Buff sticker: no second one
      else {
        // Monroe Buff sticker: ~15% of the photo width (the file itself is ~70% opaque), in the emptiest corner
        const size = Math.round(Math.max(56, w * 0.15));
        const pad = Math.round(Math.min(w, h) * 0.035);
        const c = pickCorner(cv, w, h);
        ctx.drawImage(logo, c[1] === "l" ? pad : w - size - pad, c[0] === "t" ? pad : h - size - pad, size, size);
        sticker = "added";
      }
    } catch (e) {}
    const blob = await new Promise((r) => cv.toBlob(r, "image/jpeg", 0.82));
    if (!blob) throw new Error("Couldn't compress that photo");
    return { blob, w, h, sticker };
  }
  window.__mbShrink = shrink; // for the in-browser self-test only
  async function uploadPhoto(target, file, depts) {
    toast("Uploading photo…", 1800);
    try {
      const { blob, w, h } = await shrink(file);
      const q = new URLSearchParams({ w, h });
      if (Array.isArray(depts)) q.set("depts", depts.join(","));
      const path = typeof target === "object" ? `/api/depts/${encodeURIComponent(target.dept)}/photos?` : `/api/calls/${encodeURIComponent(target)}/photos?`;
      const r = await fetch(path + q, { method: "POST", headers: headers({ "content-type": "image/jpeg" }), body: blob });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "HTTP " + r.status);
      toast("Photo added ✓");
      if (typeof target === "object") { deptOldest = 0; openDept(target.dept); } else { state.sig = ""; refresh(); }
    } catch (e) {
      toast("Photo didn't upload: " + (e.message || e), 4500);
    }
  }

  // ---------- videos ----------
  const VIDEO_MAX = 200 * 1024 * 1024;
  function isVideoFile(f) { return /^video\//.test(f.type || "") || /\.(mov|mp4|m4v|webm|3gp)$/i.test(f.name || ""); }
  function progressToast() {
    const t = document.createElement("div");
    t.className = "toast progress"; document.body.appendChild(t);
    return { set: (s) => { t.textContent = s; }, done: () => t.remove() };
  }
  async function uploadVideo(target, file, depts, cornerP) {
    if (file.size > VIDEO_MAX) { toast(`That video is ${Math.round(file.size / 1048576)} MB — the limit is 200 MB. Trim it in Photos (Edit → drag the ends) and try again.`, 7000); return; }
    const base = typeof target === "object" ? `/api/depts/${encodeURIComponent(target.dept)}/videos` : `/api/calls/${encodeURIComponent(target)}/videos`;
    const pt = progressToast();
    pt.set("Uploading video… 0%");
    let vid = "";
    try {
      const r = await fetch(base + "/start", { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ type: file.type || "", filename: file.name || "", size: file.size, ...(Array.isArray(depts) ? { depts } : {}) }) });
      const s = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(s.error || "HTTP " + r.status);
      vid = s.id;
      const ps = s.part_size, n = s.parts;
      const etags = new Array(n);
      let sent = 0, next = 1;
      const one = async (i) => {
        const blob = file.slice((i - 1) * ps, Math.min(file.size, i * ps));
        for (let tries = 1; ; tries++) {
          try {
            const pr = await fetch(`/api/videos/${encodeURIComponent(vid)}/parts/${i}`, { method: "PUT", headers: headers({ "content-type": "application/octet-stream" }), body: blob });
            const pj = await pr.json().catch(() => ({}));
            if (!pr.ok) throw new Error(pj.error || "HTTP " + pr.status);
            etags[i - 1] = { partNumber: i, etag: pj.etag };
            sent += blob.size;
            pt.set(`Uploading video… ${Math.min(99, Math.round((sent / file.size) * 100))}%`);
            return;
          } catch (e) {
            if (tries >= 4) throw e;
            await new Promise((res) => setTimeout(res, 1500 * tries));
          }
        }
      };
      const lane = async () => { while (next <= n) { const i = next++; await one(i); } };
      await Promise.all([lane(), lane(), lane()].slice(0, Math.min(3, n)));
      pt.set("Finishing…");
      const corner = cornerP ? await Promise.race([cornerP, new Promise((r) => setTimeout(() => r(""), 2000))]) : "";
      const cr = await fetch(`/api/videos/${encodeURIComponent(vid)}/complete`, { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ parts: etags, ...(corner ? { corner } : {}) }) });
      const cj = await cr.json().catch(() => ({}));
      if (!cr.ok) throw new Error(cj.error || "HTTP " + cr.status);
      pt.done();
      toast("Video added ✓");
      if (typeof target === "object") { deptOldest = 0; openDept(target.dept); } else { state.sig = ""; refresh(); }
    } catch (e) {
      pt.done();
      if (vid) fetch(`/api/videos/${encodeURIComponent(vid)}/abort`, { method: "POST", headers: headers() }).catch(() => {});
      toast("Video didn't upload: " + (e.message || e) + (navigator.onLine ? "" : " (no connection)"), 6000);
    }
  }
  function goFullscreen(btn) {
    const v = btn.closest(".vidwrap") && btn.closest(".vidwrap").querySelector("video");
    if (!v) return;
    try {
      if (v.webkitEnterFullscreen) { v.webkitEnterFullscreen(); v.play().catch(() => {}); }
      else if (v.requestFullscreen) { v.requestFullscreen().then(() => v.play().catch(() => {})).catch(() => {}); }
      else v.play().catch(() => {});
    } catch (e) { v.play().catch(() => {}); }
  }
  function wireVideos() {
    document.addEventListener("play", (e) => {
      if (!(e.target instanceof HTMLVideoElement)) return;
      document.querySelectorAll("video").forEach((o) => { if (o !== e.target && !o.paused) o.pause(); });
      if (!player.paused) player.pause();
    }, true);
    const resume = () => { if (renderHeld) setTimeout(() => { if (renderHeld && !videoBusy()) render(); }, 300); };
    document.addEventListener("pause", resume, true);
    document.addEventListener("ended", resume, true);
    document.addEventListener("webkitendfullscreen", resume, true);
    document.addEventListener("fullscreenchange", resume);
    document.addEventListener("click", (e) => { const b = e.target.closest("[data-fs]"); if (b) { e.preventDefault(); e.stopPropagation(); goFullscreen(b); } }, true);
  }
  function openViewer(btn) {
    const v = $("#viewer");
    $("#viewer-img").src = photoUrl(btn.dataset.photo);
    const at = +btn.dataset.at;
    $("#viewer-cap").textContent = (btn.dataset.who ? btn.dataset.who + " · " : "") + (at ? dayLabel(at) + new Date(at).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }) : "");
    v.hidden = false;
  }
  function copyText(text, btn) {
    const done = () => {
      toast("Copied", 1400);
      if (btn) { btn.classList.add("done"); btn.lastChild.textContent = "Copied"; setTimeout(() => { btn.classList.remove("done"); btn.lastChild.textContent = "Copy"; }, 1500); }
    };
    const fallback = () => {
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
      let ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
      ta.remove();
      ok ? done() : toast("Couldn't copy — press and hold the address instead", 3000);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }
  function wirePhotos() {
    const input = $("#photo-input");
    $("#list").addEventListener("click", (e) => {
      const sb = e.target.closest("[data-src]");
      if (sb) { openSource(sb.dataset.call, sb.dataset.src); return; }
      const yi = e.target.closest("[data-yi]");
      if (yi) { const k = yi.dataset.yi; state.yi.has(k) ? state.yi.delete(k) : state.yi.add(k); render(); return; }
      const pl = e.target.closest("[data-play]");
      if (pl) { togglePlay(pl.dataset.play); return; }
      const mu = e.target.closest("[data-amute]");
      if (mu) { player.muted = !player.muted; syncPlay(); return; }
      const sk = e.target.closest("[data-seek]");
      if (sk) { seekTo(sk.dataset.seek, e, sk); return; }
      const cp = e.target.closest("[data-copy]");
      if (cp) { copyText(cp.dataset.copy, cp); return; }
      const add = e.target.closest("[data-add]");
      if (add) { photoTarget = add.dataset.add; input.value = ""; input.click(); return; }
      const th = e.target.closest("[data-photo]");
      if (th) openViewer(th);
    });
    input.addEventListener("change", async () => {
      const f = input.files && input.files[0];
      const target = photoTarget;
      if (!f || !target) return;
      const isVid = isVideoFile(f);
      const cornerP = isVid ? videoCorner(f) : null; // look for the sticker spot while they pick departments
      let depts = null;
      if (typeof target !== "object") {
        const c = state.calls.get(target);
        depts = await chooseDepts({ video: isVid, agency: c ? c.agency : "" });
        if (depts === false) return toast("Not uploaded");
      }
      isVid ? uploadVideo(target, f, depts, cornerP) : uploadPhoto(target, f, depts);
    });
    $("#viewer").addEventListener("click", () => { $("#viewer").hidden = true; $("#viewer-img").removeAttribute("src"); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("#viewer").hidden = true; });
  }

  // ---------- department chooser (which department is in this picture?) ----------
  let deptList = null, deptListAt = 0;
  async function getDeptList() {
    if (deptList && Date.now() - deptListAt < 5 * 60 * 1000) return deptList;
    const r = await fetch("/api/depts?lite=1", { headers: headers(), cache: "no-store" }).then((x) => x.json()).catch(() => null);
    if (r && Array.isArray(r.depts)) { deptList = r.depts; deptListAt = Date.now(); }
    return deptList;
  }
  function deptMatches(d, agency) {
    const a = String(agency || "").toLowerCase();
    return !!a && (d.match || d.name || "").split("|").map((t) => t.trim().toLowerCase()).filter(Boolean).some((t) => a.includes(t));
  }
  // resolves: array of dept ids ([] = none), null = list unavailable (server auto-matches), false = cancelled
  async function chooseDepts({ video = false, agency = "", selected = null, saveLabel = "" } = {}) {
    const list = await getDeptList();
    if (!list || !list.length) return null;
    const sel = new Set(selected ? selected : list.filter((d) => deptMatches(d, agency)).map((d) => d.id));
    return new Promise((res) => {
      const bg = document.createElement("div");
      bg.className = "sheet-bg";
      bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-h">
        <h3 id="sheet-h">Which department is in this ${video ? "video" : "picture"}?</h3>
        <p class="sheet-sub">Tap all that fit. It shows up in those department galleries.</p>
        <div class="dchips">${list.map((d) => `<button type="button" class="dchip" data-d="${esc(d.id)}" aria-pressed="false">${esc(d.name)}</button>`).join("")}</div>
        <button type="button" class="dchip none" data-none aria-pressed="false">None, just the call</button>
        <div class="sheet-btns"><button type="button" class="btn sheet-cancel" data-x>Cancel</button><button type="button" class="btn sheet-ok" data-ok></button></div></div>`;
      const sync = () => {
        bg.querySelectorAll("[data-d]").forEach((b) => { const on = sel.has(b.dataset.d); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
        const none = bg.querySelector("[data-none]"); none.classList.toggle("on", !sel.size); none.setAttribute("aria-pressed", !sel.size ? "true" : "false");
        bg.querySelector("[data-ok]").textContent = saveLabel || (sel.size ? `✓ Upload (${sel.size})` : "✓ Upload to the call only");
      };
      const close = (v) => { bg.remove(); document.body.classList.remove("sheet-open"); res(v); };
      bg.addEventListener("click", (e) => {
        if (e.target === bg || e.target.closest("[data-x]")) return close(false);
        const d = e.target.closest("[data-d]");
        if (d) { sel.has(d.dataset.d) ? sel.delete(d.dataset.d) : sel.add(d.dataset.d); return sync(); }
        if (e.target.closest("[data-none]")) { sel.clear(); return sync(); }
        if (e.target.closest("[data-ok]")) return close([...sel]);
      });
      sync();
      document.body.appendChild(bg);
      document.body.classList.add("sheet-open");
    });
  }
  async function retag(btn) {
    const type = btn.dataset.tag, id = btn.dataset.id;
    const cur = await fetch(`/api/media/${type}/${encodeURIComponent(id)}/depts`, { headers: headers(), cache: "no-store" }).then((x) => x.json()).catch(() => null);
    if (!cur || !Array.isArray(cur.depts)) return toast("Couldn't load its departments");
    const pick = await chooseDepts({ video: type === "video", selected: cur.depts, saveLabel: "✓ Save" });
    if (!Array.isArray(pick)) return;
    const r = await fetch(`/api/media/${type}/${encodeURIComponent(id)}/depts`, { method: "PUT", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ depts: pick }) }).catch(() => null);
    if (!(r && r.ok)) return toast("Couldn't save — try again");
    toast(pick.length ? "Departments saved ✓" : "Now just on the call ✓");
    if (curDept && !$("#dept-gallery").hidden) { deptOldest = 0; openDept(curDept.id); }
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tag]");
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    retag(b);
  }, true);

  // ---------- filters ----------
  function buildAgencyChips() {
    $("#agencies").innerHTML = AGENCIES.map(([label, terms]) => `<button type="button" data-agency="${esc(terms)}">${esc(label)}</button>`).join("");
  }
  function syncChips() {
    document.querySelectorAll("#kinds button").forEach((b) => b.classList.toggle("on", b.dataset.kind === state.kind));
    document.querySelectorAll("#agencies button").forEach((b) => b.classList.toggle("on", b.dataset.agency === state.agency));
    $("#q").value = state.q;
    $("#q-clear").hidden = !state.q;
  }
  function setFilters(f) {
    Object.assign(state, f);
    syncChips();
    state.sig = "";
    refresh(true);
  }
  let qTimer;
  function wireFilters() {
    buildAgencyChips();
    $("#kinds").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setFilters({ kind: b.dataset.kind }); });
    $("#agencies").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      setFilters({ agency: state.agency === b.dataset.agency ? "" : b.dataset.agency });
    });
    $("#q").addEventListener("input", () => {
      clearTimeout(qTimer);
      $("#q-clear").hidden = !$("#q").value;
      qTimer = setTimeout(() => setFilters({ q: $("#q").value.trim() }), 350);
    });
    $("#q").addEventListener("keydown", (e) => { if (e.key === "Enter") { clearTimeout(qTimer); setFilters({ q: $("#q").value.trim() }); $("#q").blur(); } });
    $("#q-clear").addEventListener("click", () => setFilters({ q: "" }));
    const nyToday = () => { const o = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((x) => [x.type, x.value])); return `${o.year}-${o.month}-${o.day}`; };
    const syncDate = () => {
      const d = state.date;
      $("#datebar").hidden = !d;
      $("#date-btn").classList.toggle("on", !!d);
      if (d) {
        const [y, m, dd] = d.split("-").map(Number);
        const label = new Date(Date.UTC(y, m - 1, dd, 12)).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric", year: y === new Date().getFullYear() ? undefined : "numeric" });
        $("#date-text").textContent = "📅 All calls on " + label + (d === nyToday() ? " (today)" : "");
      }
    };
    $("#qdate").max = nyToday();
    const onDate = () => { const v = $("#qdate").value || ""; if (v === state.date) return; state.date = v; syncDate(); setFilters({}); if (v) window.scrollTo({ top: 0 }); };
    $("#qdate").addEventListener("change", onDate);
    $("#qdate").addEventListener("input", onDate);
    $("#date-btn").addEventListener("pointerdown", () => { $("#qdate").max = nyToday(); });
    $("#date-clear").addEventListener("click", () => { $("#qdate").value = ""; state.date = ""; syncDate(); setFilters({}); });
    $("#more").addEventListener("click", loadOlder);
  }

  // ---------- join / approval ----------
  function hideMain() {
    $("#tools").hidden = true; $("#notify").hidden = true;
    $("#bell").hidden = true; $("#mute").hidden = true; $("#dist").hidden = true; $("#bottom").hidden = true;
    showView("calls");
    $("#list").innerHTML = ""; $("#empty").hidden = true; $("#more").hidden = true;
    state.calls.clear(); state.sig = "";
  }
  function showGate(msg) {
    state.needCode = true;
    hideMain();
    $("#waiting").hidden = true;
    $("#gate").hidden = false;
    $("#gate-err").hidden = !msg;
    if (msg) $("#gate-err").textContent = msg;
    setStatus(false, "Locked");
  }
  let waitTimer;
  function showWaiting(name) {
    state.needCode = true;
    hideMain();
    $("#gate").hidden = true;
    $("#waiting").hidden = false;
    $("#waiting-name").textContent = name ? "Hi " + name + "! " : "";
    setStatus(false, "Waiting for approval");
    clearInterval(waitTimer);
    waitTimer = setInterval(checkMe, 5000);
  }
  async function checkMe(depth = 0) {
    if (!state.dev && !(await restoreDev(""))) return showGate();
    let r;
    try { r = await fetch("/api/me", { headers: headers(), cache: "no-store", credentials: "same-origin" }); }
    catch (e) { setStatus(false, "Can't reach the board — retrying"); if (state.needCode) retryMe(); return; }
    if (r.status === 401) {
      const j = await r.json().catch(() => ({}));
      if (j.error === "device_required") {
        const bad = state.dev;
        if (depth < 2 && (await restoreDev(bad))) return checkMe(depth + 1);
        clearDev(); return showGate();
      }
    }
    if (!r.ok) { setStatus(false, "Can't reach the board — retrying"); if (state.needCode) retryMe(); return; }
    const me = await r.json().catch(() => null);
    if (!me) { setStatus(false, "Can't reach the board — retrying"); if (state.needCode) retryMe(); return; }
    clearTimeout(meRetry);
    if (me.status === "approved") {
      clearInterval(waitTimer);
      const was = state.needCode;
      applyMe(me);
      if (was) { $("#waiting").hidden = true; $("#gate").hidden = true; state.needCode = false; unlocked(); }
    } else if (me.status === "pending") {
      if ($("#waiting").hidden) showWaiting(me.name);
    } else if (me.status === "denied" || me.status === "removed") {
      clearInterval(waitTimer);
      clearDev();
      showGate(me.status === "denied" ? "Your request wasn't approved. You can ask again." : "This phone was removed from Monroe Buff. You can ask again.");
    }
  }
  function wireGate() {
    $("#gate-name").value = localStorage.getItem("mb_name") || "";
    $("#gate-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const body = { code: $("#gate-code").value.trim(), name: $("#gate-name").value.trim(), phone: $("#gate-phone").value.trim() };
      if (!body.name) { $("#gate-err").hidden = false; $("#gate-err").textContent = "Please enter your name."; return; }
      const btn = $("#gate-form button"); btn.disabled = true;
      try {
        const r = await fetch("/api/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.token) {
          saveDev(j.token); localStorage.setItem("mb_name", body.name);
          $("#gate-code").value = "";
          if (j.status === "approved") { if (j.admin) toast("👑 Admin mode is on for this phone", 4000); $("#gate").hidden = true; await checkMe(); }
          else showWaiting(body.name);
        } else {
          $("#gate-err").hidden = false;
          $("#gate-err").textContent = j.error === "wrong_code" ? "That code didn't work. Try again." : "Something went wrong. Try again.";
        }
      } catch (e2) {
        $("#gate-err").hidden = false; $("#gate-err").textContent = "Can't reach the board. Check your connection.";
      } finally { btn.disabled = false; }
    });
  }
  function applyMe(me) {
    state.me = Object.assign(state.me || {}, me);
    const m = state.me;
    $("#mute").hidden = false;
    $("#dist").hidden = false;
    $("#mute").innerHTML = m.muted ? ico("belloff") + '<span class="hl">Unmute</span>' : ico("bell") + '<span class="hl">Mute</span>';
    $("#mute").classList.toggle("muted", !!m.muted);
    $("#mute").setAttribute("aria-pressed", m.muted ? "true" : "false");
    $("#nav-admin").hidden = !m.admin;
    setBadge(m.pending);
    if (m.admin && state.view === "admin") loadAdmin();
  }

  // ---------- mute ----------
  async function setMute(patch) {
    const r = await fetch("/api/me/mute", { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify(patch) }).then((x) => x.json()).catch(() => null);
    if (r && r.ok) {
      applyMe({ muted: r.muted, mute_kinds: r.mute_kinds, notify_updates: !!r.notify_updates });
      return r;
    }
    toast("Couldn't change that — try again");
  }
  function wireMute() {
    $("#mute").addEventListener("click", async () => {
      const r = await setMute({ muted: !(state.me && state.me.muted) });
      if (r) toast(r.muted ? "Muted — no notifications until you tap Unmute" : "Unmuted — notifications are back on");
    });
  }

  // ---------- views ----------
  function setBadge(n) { $("#admin-badge").hidden = !n; $("#admin-badge").textContent = n || ""; }
  function showView(v) {
    state.view = v;
    for (const x of ["calls", "depts", "admin"]) $("#view-" + x).hidden = x !== v;
    document.querySelectorAll("#bottom [data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === v));
    if (v === "depts") loadDepts();
    if (v === "admin") loadAdmin();
    window.scrollTo({ top: 0 });
  }
  function wireNav() {
    $("#bottom").addEventListener("click", (e) => { const b = e.target.closest("[data-view]"); if (b) showView(b.dataset.view); });
  }

  // ---------- departments ----------
  let curDept = null, deptMore = false, deptOldest = 0;
  async function loadDepts() {
    $("#dept-gallery").hidden = true; $("#depts-grid").hidden = false; curDept = null;
    const r = await fetch("/api/depts", { headers: headers(), cache: "no-store" }).then((x) => x.json()).catch(() => null);
    if (!r || !r.depts) { $("#depts-grid").innerHTML = '<p class="empty">Couldn\'t load departments.</p>'; return; }
    const adm = !!(state.me && state.me.admin);
    $("#depts-grid").innerHTML = r.depts.map((d) => `<button type="button" class="dtile" data-dept="${esc(d.id)}">${d.cover ? `<img loading="lazy" src="${esc(photoUrl(d.cover))}" alt="">` : ""}<span class="dlabel">${esc(d.name)}<small>${d.photos} photo${d.photos === 1 ? "" : "s"}${d.videos ? ` · ${d.videos} video${d.videos === 1 ? "" : "s"}` : ""}</small></span></button>`).join("") +
      (adm ? `<button type="button" class="dtile add" id="dept-new">＋ Add department</button>` : "");
  }
  async function openDept(id, more) {
    const q = more && deptOldest ? "?before=" + deptOldest : "";
    const r = await fetch(`/api/depts/${encodeURIComponent(id)}/photos${q}`, { headers: headers(), cache: "no-store" }).then((x) => x.json()).catch(() => null);
    if (!r || !r.dept) return toast("Couldn't open that department");
    curDept = r.dept;
    $("#depts-grid").hidden = true; $("#dept-gallery").hidden = false;
    $("#dept-name").textContent = r.dept.name;
    $("#dept-admin").hidden = !(state.me && state.me.admin);
    const adm = !!(state.me && state.me.admin);
    const capOf = (p, icon) => `<div class="cap">${p.call_id ? `<b>${kimg(p.kind)} ${esc(showAgency(p.agency))}</b> · ${esc(p.time || "")} — ${esc((p.text || "").slice(0, 90))}<br>` : ""}${p.name ? icon + " " + esc(p.name) + " · " : ""}${esc(fmtWhen(p.created_at))}</div>`;
    const photoOne = (p) => `<div class="dphoto picwrap"><button type="button" class="pic" data-photo="${esc(p.id)}" data-who="${esc(p.name || "")}" data-at="${p.created_at}"><img loading="lazy" src="${esc(photoUrl(p.id))}" alt=""${p.w && p.h ? ` width="${p.w}" height="${p.h}"` : ""}></button>
      <div class="cap">${p.call_id ? `<b>${kimg(p.kind)} ${esc(showAgency(p.agency))}</b> · ${esc(p.time || "")} — ${esc((p.text || "").slice(0, 90))}<br>` : ""}${p.name ? "📷 " + esc(p.name) + " · " : ""}${esc(fmtWhen(p.created_at))}</div>
      ${adm ? `<button type="button" class="tagbtn" data-tag="photo" data-id="${esc(p.id)}" aria-label="Departments">✏️</button>` : ""}${adm || p.mine ? `<button type="button" class="del" data-del="photo" data-id="${esc(p.id)}" aria-label="Delete photo">🗑</button>` : ""}</div>`;
    const videoOne = (v) => `<div class="dphoto dvideo">${videoHtml(v, adm, " flat")}${capOf(v, "🎥")}</div>`;
    const items = [...r.photos.map((p) => ({ t: p.created_at, h: photoOne(p) })), ...(r.videos || []).map((v) => ({ t: v.created_at, h: videoOne(v) }))].sort((x, y) => y.t - x.t);
    const html = items.map((x) => x.h).join("");
    if (more) $("#dept-photos").insertAdjacentHTML("beforeend", html); else { $("#dept-photos").innerHTML = html; window.scrollTo({ top: 0 }); }
    if (items.length) deptOldest = items[items.length - 1].t;
    deptMore = r.more;
    $("#dept-more").hidden = !deptMore;
    $("#dept-empty").hidden = !!$("#dept-photos").children.length;
  }
  function wireDepts() {
    $("#depts-grid").addEventListener("click", async (e) => {
      if (e.target.closest("#dept-new")) {
        const name = (prompt("New department name") || "").trim();
        if (!name) return;
        const match = (prompt("Words that appear in this department's calls (separate with |), e.g. \"Harriman PD|Harriman Police\"", name) || name).trim();
        const r = await fetch("/api/depts", { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ name, match }) });
        toast(r.ok ? "Added " + name : "Couldn't add it");
        return loadDepts();
      }
      const t = e.target.closest("[data-dept]");
      if (t) { deptOldest = 0; openDept(t.dataset.dept); }
    });
    $("#dept-back").addEventListener("click", loadDepts);
    $("#dept-more").addEventListener("click", () => curDept && openDept(curDept.id, true));
    $("#dept-add-photo").addEventListener("click", () => { if (!curDept) return; photoTarget = { dept: curDept.id }; $("#photo-input").value = ""; $("#photo-input").click(); });
    $("#dept-rename").addEventListener("click", async () => {
      if (!curDept) return;
      const name = (prompt("Rename department", curDept.name) || "").trim();
      if (!name || name === curDept.name) return;
      const r = await fetch("/api/depts/" + encodeURIComponent(curDept.id), { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ name }) });
      toast(r.ok ? "Renamed" : "Couldn't rename"); deptOldest = 0; openDept(curDept.id);
    });
    $("#dept-delete").addEventListener("click", async () => {
      if (!curDept || !confirm(`Delete the department "${curDept.name}"? Photos and videos uploaded straight into it are deleted too (ones from calls stay on their calls).`)) return;
      const r = await fetch("/api/depts/" + encodeURIComponent(curDept.id), { method: "DELETE", headers: headers() });
      toast(r.ok ? "Deleted" : "Couldn't delete"); loadDepts();
    });
    $("#dept-photos").addEventListener("click", async (e) => {
      const d = e.target.closest("[data-del]");
      if (d) {
        const isVid = d.dataset.del === "video";
        if (!confirm(isVid ? "Delete this video?" : "Delete this photo?")) return;
        const r = await fetch((isVid ? "/api/videos/" : "/api/photos/") + encodeURIComponent(d.dataset.id), { method: "DELETE", headers: headers() }).catch(() => null);
        toast(r && r.ok ? "Deleted" : r && r.status === 403 ? "You can only delete your own photos" : "Couldn't delete");
        deptOldest = 0; return openDept(curDept.id);
      }
      const th = e.target.closest("[data-photo]");
      if (th) openViewer(th);
    });
  }


  // ---------- address autocomplete: built-in local street list first (instant, works offline), then the geocoder ----------
  const AC_LONG = { rd: ["road"], st: ["street"], ave: ["avenue"], dr: ["drive"], ln: ["lane"], ct: ["court"], pl: ["place"], blvd: ["boulevard"], ter: ["terrace"], cir: ["circle"], pkwy: ["parkway"], hwy: ["highway"], trl: ["trail"], rt: ["route", "rte"], tpke: ["turnpike"], cr: ["county"], mtn: ["mountain"], mt: ["mount"], n: ["north"], s: ["south"], e: ["east"], w: ["west"], kiryas: ["kj"], joel: ["kj"] };
  let acIndex = null;
  function acBuild() {
    if (acIndex || !window.MB_STREETS) return acIndex;
    acIndex = window.MB_STREETS.map((s, i) => {
      const [name, town] = s.split("|");
      const nw = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean), tw = (town || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
      return { name, town: town || "", nw, tw, i };
    });
    return acIndex;
  }
  const acTokMatch = (tok, word) => word.startsWith(tok) || (AC_LONG[word] || []).some((l) => l.startsWith(tok));
  function acParse(v) {
    v = String(v || "").trim();
    const m = v.match(/^(\d{1,6}[a-zA-Z]?)(?:\s+|$)(.*)$/);
    const num = m ? m[1] : "", rest = m ? m[2] : v;
    const toks = rest.toLowerCase().replace(/\bny\b|\bnew york\b/g, " ").split(/[^a-z0-9]+/).filter(Boolean);
    return { num, toks };
  }
  function acLocal(v, max) {
    const idx = acBuild(); if (!idx) return [];
    const { num, toks } = acParse(v);
    if (!toks.length) return [];
    const out = [];
    for (const e of idx) {
      const all = e.nw.concat(e.tw);
      let ok = true;
      for (const t of toks) if (!all.some((w) => acTokMatch(t, w))) { ok = false; break; }
      if (!ok) continue;
      // rank: name starts with the first typed word, then every word in the street name itself, then list order (busier roads first)
      const starts = acTokMatch(toks[0], e.nw[0]) ? 0 : 1;
      const inName = toks.every((t) => e.nw.some((w) => acTokMatch(t, w))) ? 0 : 1;
      out.push({ score: starts * 2 + inName, e });
      if (out.length > 400) break;
    }
    out.sort((x, y) => x.score - y.score || Math.min(3, x.e.nw.length) - Math.min(3, y.e.nw.length) || x.e.i - y.e.i);
    return out.slice(0, max).map(({ e }) => ({ label: (num ? num + " " : "") + e.name + (e.town ? ", " + e.town : "") + ", NY", main: (num ? num + " " : "") + e.name, sub: (e.town ? e.town + ", " : "") + "NY", src: "local" }));
  }
  const acRemoteCache = new Map();
  function wireAddrAutocomplete(inp, list, onPick) {
    let items = [], sel = -1, timer = 0, ctl = null, seq = 0, lastV = "";
    const hide = () => { list.hidden = true; list.innerHTML = ""; items = []; sel = -1; };
    const draw = () => {
      if (!items.length || document.activeElement !== inp) return hide();
      list.innerHTML = items.map((s, i) => `<div class="acitem${i === sel ? " on" : ""}" role="option" data-i="${i}"><b>${esc(s.main)}</b><small>${esc(s.sub)}</small>${s.src === "geo" && s.type === "house" ? '<i class="acpin">📍</i>' : ""}</div>`).join("");
      list.hidden = false;
    };
    const merge = (v, remote) => {
      const { num } = acParse(v);
      const local = acLocal(v, 8);
      const key = (s) => s.label.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const seen = new Set(), out = [];
      const r = (remote || []).map((x) => {
        const parts = x.label.split(", ");
        return { label: x.label, main: parts[0], sub: parts.slice(1).join(", "), lat: x.lat, lon: x.lon, type: x.type, src: "geo" };
      });
      // a house number typed: exact geocoder hits first; otherwise the local list leads
      const extra = r.filter((x) => x.type !== "house").slice(0, local.length >= 3 ? 2 : 5);
      const order = num ? r.filter((x) => x.type === "house").concat(local, extra) : local.slice(0, 5).concat(r.filter((x) => x.type === "house"), extra, local.slice(5));
      for (const s of order) { const k = key(s); if (seen.has(k)) continue; seen.add(k); out.push(s); if (out.length >= 8) break; }
      return out;
    };
    const update = () => {
      const v = inp.value;
      if (v === lastV && !list.hidden) return;
      lastV = v;
      if (v.trim().length < 2) return hide();
      const ck = v.trim().toLowerCase();
      items = merge(v, acRemoteCache.get(ck)); sel = -1; draw();
      clearTimeout(timer);
      if (acRemoteCache.has(ck) || v.trim().length < 3 || !navigator.onLine) return;
      timer = setTimeout(async () => {
        const my = ++seq;
        try { if (ctl) ctl.abort(); } catch (e) {}
        ctl = new AbortController();
        try {
          const r = await fetch("/api/geo?q=" + encodeURIComponent(v.trim()), { headers: headers(), signal: ctl.signal });
          const j = await r.json();
          acRemoteCache.set(ck, j.results || []);
          if (my === seq && inp.value === v) { items = merge(v, j.results || []); draw(); }
        } catch (e) {}
      }, 180);
    };
    const pick = (i) => {
      const s = items[i]; if (!s) return;
      inp.value = s.label; lastV = s.label;
      hide(); onPick(s);
      inp.blur();
    };
    inp.addEventListener("input", update);
    const sheet = inp.closest(".sheet");
    inp.addEventListener("focus", () => {
      lastV = ""; if (inp.value.trim().length >= 2) update();
      // lift the address box to the top of the sheet so the suggestions sit above the iPhone keyboard
      if (sheet) { sheet.classList.add("acopen"); setTimeout(() => { const fld = inp.closest(".fld") || inp; sheet.scrollTop = sheet.scrollTop + fld.getBoundingClientRect().top - sheet.getBoundingClientRect().top - 8; }, 250); }
    });
    inp.addEventListener("blur", () => setTimeout(() => { hide(); if (sheet && document.activeElement !== inp) sheet.classList.remove("acopen"); }, 250));
    inp.addEventListener("keydown", (e) => {
      if (list.hidden) return;
      if (e.key === "ArrowDown") { sel = Math.min(items.length - 1, sel + 1); draw(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
      else if (e.key === "Enter" && sel >= 0) { pick(sel); e.preventDefault(); }
      else if (e.key === "Escape") hide();
    });
    list.addEventListener("mousedown", (e) => e.preventDefault());
    list.addEventListener("pointerdown", (e) => e.preventDefault());
    list.addEventListener("click", (e) => { const it = e.target.closest("[data-i]"); if (it) pick(+it.dataset.i); });
  }

  // ---------- ＋ Add call (any approved phone; admin calls say "added by", others "reported by") ----------
  const TOWNS = ["South Blooming Grove", "Blooming Grove", "Kiryas Joel", "Central Valley", "Highland Mills", "Salisbury Mills", "Washingtonville", "Harriman", "Monroe", "Chester", "Woodbury", "Goshen", "Warwick", "Tuxedo", "Newburgh", "Middletown", "Cornwall", "Mountainville", "Sugar Loaf", "Florida", "Greenwood Lake", "Walden", "Montgomery"];
  const KLABEL = { fire: "Fire", ems: "EMS", police: "Police" };
  function guessKind(t) {
    t = " " + String(t || "").toLowerCase() + " ";
    const score = (words) => words.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0);
    const f = score(["fire", "smoke", "flame", "burning", "alarm", "brush", "gas leak", "odor of gas", "smell of gas", "wires down", "carbon monoxide", " co ", "explosion", "structure"]);
    const e = score(["injur", "hurt", "fell", " fall", "unconscious", "unresponsive", "breathing", "chest pain", "stroke", "seizure", "bleeding", "sick", "overdose", "ambulance", "cardiac", "pregnan", "labor", "allergic", "diabetic", "ems", "als", "bls", "medical", "crash", "accident", "mva", "rollover", "pedestrian struck", "hit by"]);
    const p = score(["police", "theft", "robbery", "stolen", "suspicious", "fight", "domestic", "shots", " gun", "trespass", "dwi", "drunk", "assault", "burglar", "missing", "harass", "disturbance", "pd "]);
    const best = Math.max(f, e, p);
    if (!best) return "";
    return f === best ? "fire" : e === best ? "ems" : "police";
  }
  function guessAddress(t) {
    t = String(t || "");
    const pats = [
      /\b\d{1,5}[A-Z]?\s+(?:[A-Za-z0-9'.-]+\s+){0,4}?(?:Road|Rd|Street|St|Avenue|Ave|Lane|Ln|Drive|Dr|Court|Ct|Place|Pl|Boulevard|Blvd|Highway|Hwy|Way|Terrace|Ter|Parkway|Pkwy|Circle|Cir|Turnpike|Tpke|Path|Trail|Trl|Loop|Square|Sq)\b\.?/i,
      /\b(?:NYS?\s+)?Thruway\b(?:[^.,;]{0,40}?\b(?:exit|mile(?:\s*marker)?|mm)\s*\d+[A-Z]?)?(?:\s+(?:north|south|east|west)bound)?/i,
      /\b(?:Route|Rt|Rte|State Route|County Route|CR)\.?\s*\d{1,3}[A-Z]?\b(?:[^.,;]{0,25}?\b(?:exit|at|and|&)\s+[A-Za-z0-9 ]{2,30}?(?=[.,;]|$))?/i,
      /\bExit\s*\d+[A-Z]?\b/i,
      /\b(?:[A-Z][a-z]+\s){0,2}(?:Road|Rd|Street|St|Avenue|Ave|Lane|Ln|Drive|Dr)\s+(?:and|&|at|by)\s+(?:[A-Z][a-z]+\s?){1,3}(?:Road|Rd|Street|St|Avenue|Ave|Lane|Ln|Drive|Dr)?\b/,
      /\b(?:on|at|near|by|off)\s+((?:[A-Z][A-Za-z'.-]+\s+){1,3}(?:Road|Rd|Street|St|Avenue|Ave|Lane|Ln|Drive|Dr|Court|Ct|Place|Pl|Boulevard|Blvd|Way|Terrace|Ter|Parkway|Pkwy|Circle|Cir|Turnpike|Tpke|Trail|Highway|Hwy))\b\.?/,
    ];
    let addr = "";
    for (const re of pats) { const m = t.match(re); if (m) { addr = (m[1] || m[0]).trim().replace(/[\s,.;]+$/, ""); break; } }
    const town = TOWNS.find((x) => new RegExp("\\b" + x.replace(/ /g, "\\s+") + "\\b", "i").test(t));
    if (addr && town && !new RegExp(town, "i").test(addr)) addr += ", " + town;
    return { addr, town: town || "" };
  }
  function etParts(ms) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return p;
  }
  function etLocalValue(ms) { const p = etParts(ms); return `${p.year}-${p.month}-${p.day}T${String(+p.hour % 24).padStart(2, "0")}:${p.minute}`; }
  function etLocalToMs(v) {
    const m = String(v || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (!m) return Date.now();
    const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    let t = wall;
    for (let i = 0; i < 2; i++) { const p = etParts(t); const asWall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute); t = t + (wall - asWall); }
    return t;
  }
  async function callForm(edit) {
    const isAdm = !!(state.me && state.me.admin);
    const depts = (await getDeptList()) || [];
    const canRec = !edit && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    const bg = document.createElement("div");
    bg.className = "sheet-bg";
    bg.innerHTML = `<div class="sheet cform" role="dialog" aria-modal="true" aria-label="${edit ? "Edit call" : "Add call"}">
      <h3>${edit ? "✏️ Edit call" : "＋ Add call"}</h3>
      <p class="sheet-sub">${edit ? "Fix anything and tap Save." : isAdm ? "It goes out to everyone right away, with a notification." : ""}</p>
      ${canRec ? `<div class="recrow"><button type="button" class="btn recbtn" data-rec>🎤 Record</button><span class="rectime" data-rectime></span></div>
      <p class="rechint" data-rechint>Tap 🎤 and say what's happening and where. ${isAdm ? "" : "Only Sruly can listen to the recording; everyone else sees the written call."}</p>
      <audio class="recplay" data-recplay controls hidden></audio>` : ""}
      <div class="fld"><span>Type</span><div class="kchips">${["fire", "ems", "police"].map((k) => `<button type="button" class="dchip${edit && edit.kind === k ? " on" : ""}" data-k="${k}">${kimg(k, "kemo kemo-l")} ${KLABEL[k]}</button>`).join("")}</div></div>
      <div class="fld"><span>Department <small class="dmulti">(one or more)</small></span><div class="dpicked" data-dpicked></div><select data-dsel aria-label="Add a department"><option value="">— pick or type below —</option>${depts.map((d) => `<option value="${esc(d.name)}">${esc(d.name)}</option>`).join("")}</select>
        <div class="dtype"><input data-agency maxlength="60" placeholder="or type it (e.g. Monroe FD, Thruway)" enterkeyhint="done"><button type="button" class="btn small" data-dadd>＋ Add</button></div></div>
      <div class="fld"><span>What happened</span><div class="wchips" data-wchips></div><textarea data-text rows="3" maxlength="1000" aria-label="What happened" placeholder="Tap a choice above, or type your own">${esc(edit ? edit.text : "")}</textarea><small class="fhint">or tap the keyboard 🎤 to dictate</small></div>
      <div class="fld addrfld"><div class="addrhead"><span>Address</span><button type="button" class="locbtn" data-loc>📍 Use my location</button></div>
        <div class="acwrap"><input data-addr maxlength="200" placeholder="Start typing, e.g. 12 Forest Rd" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" value="${esc(edit ? edit.address : "")}"><div class="aclist" data-aclist role="listbox" hidden></div></div>
        <small class="fhint" data-lochint hidden></small></div>
      ${edit ? `<label class="kchk addrsure"><input type="checkbox" data-asure${edit.address_sure ? " checked" : ""}> Address is sure</label>
      <label class="fld"><span>Time (NY)</span><input data-etime maxlength="20" placeholder="e.g. 8:14 AM" value="${esc(edit.time || "")}"></label>` : `<label class="fld"><span>Time (NY)</span><input type="datetime-local" data-at value="${etLocalValue(Date.now())}"></label>`}
      <p class="err" data-err hidden></p>
      <div class="sheet-btns"><button type="button" class="btn sheet-cancel" data-cancel>Cancel</button><button type="button" class="btn sheet-ok" data-send>${edit ? "Save" : "Send"}</button></div>
    </div>`;
    document.body.appendChild(bg); document.body.classList.add("sheet-open");
    const q = (s) => bg.querySelector(s);
    let kind = edit ? edit.kind : "", kindAuto = !edit, addrAuto = !edit, blob = null, rec = null, stream = null, timer = 0, startAt = 0, txGen = 0, closed = false, coords = null;
    // quick picks for "What happened": only the chosen Type's list, or all of them when no Type is picked
    const drawWhat = () => {
      const list = WHAT_CHIPS[kind] || [...new Set([].concat(...Object.values(WHAT_CHIPS)))];
      const cur = q("[data-text]").value.trim().toLowerCase();
      q("[data-wchips]").innerHTML = list.map((t) => `<button type="button" class="wchip${cur === t.toLowerCase() ? " on" : ""}" data-w="${esc(t)}"${WHAT_TIPS[t] ? ` title="${esc(WHAT_TIPS[t])}"` : ""}>${esc(t)}</button>`).join("");
    };
    const setKind = (k) => { kind = k; bg.querySelectorAll("[data-k]").forEach((b) => b.classList.toggle("on", b.dataset.k === k)); drawWhat(); };
    // departments picked for this call, in the order picked
    const picked = edit ? splitAgency(edit.agency) : [];
    const drawPicked = () => {
      q("[data-dpicked]").innerHTML = picked.map((n, i) => `<span class="dpick">${esc(n)}<button type="button" data-dx="${i}" aria-label="Remove ${esc(n)}">✕</button></span>`).join("");
      q("[data-dpicked]").hidden = !picked.length;
      q("[data-dsel]").options[0].textContent = picked.length ? "＋ add another department" : "— pick or type below —";
    };
    const addPicked = (n) => { n = String(n || "").replace(/\s+\+\s+/g, " ").trim(); if (n && !picked.some((x) => x.toLowerCase() === n.toLowerCase())) picked.push(n); drawPicked(); };
    drawPicked();
    drawWhat();
    const autofill = () => {
      const t = q("[data-text]").value;
      if (kindAuto) { const k = guessKind(t); if (k) setKind(k); }
      if (addrAuto) { const g = guessAddress(t); if (g.addr) q("[data-addr]").value = g.addr; }
      if (!q("[data-agency]").value && !picked.length) {
        const a = String(t).toLowerCase();
        const d = depts.find((d) => (d.match || d.name || "").split("|").map((x) => x.trim().toLowerCase()).filter((x) => x.length > 2).some((x) => a.includes(x)));
        if (d) addPicked(d.name);
      }
    };
    const stopAll = () => {
      clearInterval(timer);
      try { if (rec && rec.state !== "inactive") rec.stop(); } catch (e) {}
    };
    const close = () => { closed = true; txGen++; stopAll(); if (stream) stream.getTracks().forEach((t) => t.stop()); bg.remove(); document.body.classList.remove("sheet-open"); };
    const recBtn = q("[data-rec]");
    // after Stop: the recording goes up and is written out on the server side; the phone polls for the words
    async function transcribe(b) {
      const gen = ++txGen, h = q("[data-rechint]");
      const setH = (t, cls) => { if (gen !== txGen || closed) return; h.textContent = t; h.classList.toggle("working", cls === "working"); };
      const fail = () => setH("Couldn't write it out this time. The voice note is saved and goes with the call. Type what happened, or tap the keyboard 🎤 to dictate.");
      setH("✍️ Writing it out…", "working");
      let id = "";
      try {
        const r = await fetch("/api/transcribe", { method: "POST", headers: headers({ "content-type": b.type || "audio/mp4" }), body: b });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.id) return fail();
        id = j.id;
      } catch (e) { return fail(); }
      const until = Date.now() + 25000;
      while (Date.now() < until) {
        await new Promise((res) => setTimeout(res, 1200));
        if (gen !== txGen || closed) return;
        try {
          const r = await fetch("/api/transcribe/" + encodeURIComponent(id), { headers: headers() });
          const j = await r.json().catch(() => ({}));
          if (j.status === "done" && j.text) {
            if (gen !== txGen || closed) return;
            const ta = q("[data-text]"), cur = ta.value.trim();
            ta.value = cur ? cur + " " + j.text : j.text;
            autofill();
            return setH("Written out ✓ Check it and fix anything, then tap Send. Tap ▶ to hear the recording.");
          }
          if (j.status === "failed" || (j.status === "done" && !j.text) || r.status === 404) return fail();
        } catch (e) {}
      }
      fail();
    }
    async function startRec() {
      txGen++; q("[data-rechint]").classList.remove("working");
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
      catch (e) { q("[data-rechint]").textContent = "Microphone is blocked. Allow it in Settings, or just type below (the 🎤 on the keyboard also works)."; return; }
      const mime = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || "";
      const chunks = [];
      try { rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); } catch (e) { rec = new MediaRecorder(stream); }
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        blob = chunks.length ? new Blob(chunks, { type: (rec.mimeType || mime || "audio/mp4").split(";")[0] }) : null;
        if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
        recBtn.textContent = blob ? "🎤 Record again" : "🎤 Record"; recBtn.classList.remove("on");
        const pl = q("[data-recplay]");
        if (blob) { pl.src = URL.createObjectURL(blob); pl.hidden = false; }
        const h = q("[data-rechint]");
        if (!blob) { if (h) h.textContent = "Nothing was recorded. Try again, or just type below."; return; }
        transcribe(blob);
      };
      rec.start(1000);
      startAt = Date.now();
      recBtn.textContent = "⏹ Stop"; recBtn.classList.add("on");
      q("[data-recplay]").hidden = true;
      timer = setInterval(() => { const s = Math.round((Date.now() - startAt) / 1000); q("[data-rectime]").textContent = `● ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; if (s >= 120) stopAll(); }, 500);
      q("[data-rechint]").textContent = "Recording… say what happened and where. Tap ⏹ when done.";
    }
    if (recBtn) recBtn.addEventListener("click", () => { if (rec && rec.state === "recording") stopAll(); else startRec(); });
    bg.querySelectorAll("[data-k]").forEach((b) => b.addEventListener("click", () => { kindAuto = false; setKind(b.dataset.k); }));
    q("[data-addr]").addEventListener("input", () => { addrAuto = false; coords = null; });
    wireAddrAutocomplete(q("[data-addr]"), q("[data-aclist]"), (s) => { addrAuto = false; coords = typeof s.lat === "number" ? { lat: s.lat, lon: s.lon } : null; if (coords && q("[data-asure]")) q("[data-asure]").checked = true; });
    q("[data-loc]").addEventListener("click", async () => {
      const b = q("[data-loc]"), hint = q("[data-lochint]");
      hint.hidden = true; b.disabled = true; b.textContent = "📍 Finding you…";
      try {
        const pos = await new Promise((res, rej) => {
          if (!navigator.geolocation) return rej({ code: 2 });
          navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
        });
        const lat = Math.round(pos.coords.latitude * 1e6) / 1e6, lon = Math.round(pos.coords.longitude * 1e6) / 1e6; try { localStorage.setItem("mb_geo_ok", "1"); } catch (e) {}
        coords = { lat, lon }; addrAuto = false; if (q("[data-asure]")) q("[data-asure]").checked = true;
        b.textContent = "📍 Getting the address…";
        const r = await fetch(`/api/geo/reverse?lat=${lat}&lon=${lon}`, { headers: headers() }).catch(() => null);
        const j = r && r.ok ? await r.json().catch(() => ({})) : {};
        q("[data-addr]").value = j.label || `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
        hint.textContent = j.label ? `Your spot (±${Math.round(pos.coords.accuracy || 0)} m). Fix the number if it's off; the Maps link uses your exact spot.` : "Couldn't find the street name, so your exact spot will be used for Maps.";
        hint.hidden = false;
      } catch (e) {
        hint.textContent = e && e.code === 1 ? "Allow location for Monroe Buff in Settings" : "Couldn't get your location. Try again, or type the address.";
        hint.hidden = false;
      } finally { b.disabled = false; b.textContent = "📍 Use my location"; }
    });
    q("[data-text]").addEventListener("input", () => { autofill(); bg.querySelectorAll("[data-w]").forEach((b) => b.classList.toggle("on", q("[data-text]").value.trim().toLowerCase() === b.dataset.w.toLowerCase())); });
    q("[data-wchips]").addEventListener("click", (e) => {
      const b = e.target.closest("[data-w]"); if (!b) return;
      const ta = q("[data-text]");
      ta.value = b.dataset.w;
      autofill(); drawWhat();
    });
    q("[data-dsel]").addEventListener("change", () => { const v = q("[data-dsel]").value; if (v) addPicked(v); q("[data-dsel]").value = ""; });
    const addTyped = () => { const v = q("[data-agency]").value.trim(); if (v) addPicked(v); q("[data-agency]").value = ""; };
    q("[data-dadd]").addEventListener("click", addTyped);
    q("[data-agency]").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addTyped(); } });
    q("[data-dpicked]").addEventListener("click", (e) => { const x = e.target.closest("[data-dx]"); if (!x) return; picked.splice(+x.dataset.dx, 1); drawPicked(); });
    q("[data-cancel]").addEventListener("click", close);
    bg.addEventListener("click", (e) => { if (e.target === bg) close(); });
    q("[data-send]").addEventListener("click", async () => {
      const err = (m) => { q("[data-err]").textContent = m; q("[data-err]").hidden = false; };
      if (rec && rec.state === "recording") { stopAll(); await new Promise((r) => setTimeout(r, 400)); }
      const text = q("[data-text]").value.trim(), address = q("[data-addr]").value.trim();
      if (!kind) return err("Pick Fire, EMS or Police.");
      if (!text && !address) return err("Write what happened or the address.");
      const town = guessAddress(text + " " + address).town;
      addTyped();
      const agency = picked.join(AG_SEP) || (town ? `${town} ${KLABEL[kind]}` : `Reported ${KLABEL[kind]} call`);
      if (agency.length > 120) return err("Too many departments. Remove one.");
      const btn = q("[data-send]"); btn.disabled = true; btn.textContent = edit ? "Saving…" : "Sending…";
      try {
        if (edit) {
          const r = await fetch("/api/calls/" + encodeURIComponent(edit.id), { method: "PATCH", headers: headers({ "content-type": "application/json" }), body: JSON.stringify(Object.assign({ kind, agency, text, address }, q("[data-asure]") ? { address_sure: q("[data-asure]").checked } : {}, q("[data-etime]") && q("[data-etime]").value.trim() ? { time: q("[data-etime]").value.trim() } : {}, coords || {})) });
          if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Couldn't save");
          close(); toast("Saved ✓");
        } else {
          const body = { kind, agency, text, address, at: etLocalToMs(q("[data-at]").value) };
          if (coords) Object.assign(body, coords);
          if (state.testNoPush) body.push = false;
          const r = await fetch("/api/calls", { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify(body) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok || !j.id) throw new Error(j.error || "Couldn't send");
          let voiceOk = true;
          if (blob) {
            btn.textContent = "Sending voice note…";
            const v = await fetch("/api/calls/" + encodeURIComponent(j.id) + "/voice", { method: "POST", headers: headers({ "content-type": blob.type || "audio/mp4" }), body: blob }).catch(() => null);
            voiceOk = !!(v && v.ok);
          }
          close(); toast(voiceOk ? "Call sent ✓" : "Call sent ✓ (voice note didn't upload)", 3500);
        }
        state.sig = ""; refresh();
      } catch (e) { btn.disabled = false; btn.textContent = edit ? "Save" : "Send"; err(String(e.message || e)); }
    });
  }
  function wireAddCall() {
    const b = $("#add-call");
    if (b) b.addEventListener("click", () => callForm(null));
    $("#list").addEventListener("click", async (e) => {
      const ed = e.target.closest("[data-editcall]");
      if (ed) { const c = state.calls.get(ed.dataset.editcall); if (c) callForm(c); return; }
      const up = e.target.closest("[data-addupd]");
      if (up) {
        const text = (prompt("Update for this call (goes out to everyone):") || "").trim();
        if (!text) return;
        const r = await fetch("/api/calls/" + encodeURIComponent(up.dataset.addupd) + "/updates", { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify(state.testNoPush ? { text, push: false } : { text }) }).catch(() => null);
        toast(r && r.ok ? "Update sent ✓" : "Couldn't send the update");
        state.sig = ""; refresh();
      }
    });
  }

  // ---------- admin ----------
  const fmtWhen = (ms) => ms ? dayLabel(ms) + new Date(ms).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }) : "";
  async function loadAdmin() {
    const r = await fetch("/api/admin/devices", { headers: headers(), cache: "no-store" }).then((x) => x.json()).catch(() => null);
    if (!r || !r.devices) { $("#admin-body").innerHTML = "<p>Couldn't load users.</p>"; return; }
    const pend = r.devices.filter((d) => d.status === "pending");
    const appr = r.devices.filter((d) => d.status === "approved");
    const row = (d, btns) => `<li class="urow"><div class="uinfo"><b>${esc(d.name)}</b>${d.admin ? ' <span class="tag">ADMIN</span>' : ""}<span>${d.phone ? esc(d.phone) + " · " : ""}${d.status === "pending" ? "asked " : "since "}${esc(fmtWhen(d.status === "pending" ? d.created_at : d.decided_at || d.created_at))}${d.status === "approved" ? (d.push_subs ? " · 🔔 on" : " · no notifications") + (d.muted ? " · muted" : "") : ""}</span></div><div class="ubtns">${btns}</div></li>`;
    $("#admin-body").innerHTML =
      `<h3>Waiting for approval (${pend.length})</h3>` +
      (pend.length ? `<ul class="ulist">${pend.map((d) => row(d, `<button class="btn approve" data-act="approve" data-id="${esc(d.id)}" data-name="${esc(d.name)}">✓ Approve</button><button class="btn deny" data-act="deny" data-id="${esc(d.id)}" data-name="${esc(d.name)}">✕ Deny</button>`)).join("")}</ul>` : `<p class="mutetext">Nobody waiting.</p>`) +
      `<h3>Approved (${appr.length})</h3><ul class="ulist">${appr.map((d) => row(d, d.id === (state.me && state.me.id) ? "" : `<button class="btn small deny" data-act="remove" data-id="${esc(d.id)}" data-name="${esc(d.name)}">Remove</button>`)).join("")}</ul>`;
    if (state.me) { state.me.pending = pend.length; setBadge(pend.length); }
  }
  function wireAdmin() {
    $("#admin").addEventListener("click", async (e) => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      const act = b.dataset.act, name = b.dataset.name;
      if (act !== "approve" && !confirm((act === "deny" ? "Deny " : "Remove ") + name + "?")) return;
      b.disabled = true;
      const r = await fetch("/api/admin/devices/" + encodeURIComponent(b.dataset.id), { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ action: act }) }).then((x) => x.json()).catch(() => null);
      toast(r && r.ok ? (act === "approve" ? name + " approved ✓" : act === "deny" ? name + " denied" : name + " removed") : "Didn't work — try again");
      loadAdmin();
    });
    $("#list").addEventListener("click", async (e) => {
      const ed = e.target.closest("[data-editupd]");
      if (ed) {
        e.stopPropagation();
        const t = prompt("Edit your update:", ed.dataset.text || "");
        if (t === null || !t.trim() || t.trim() === (ed.dataset.text || "").trim()) return;
        const r = await fetch("/api/updates/" + encodeURIComponent(ed.dataset.editupd), { method: "PATCH", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ text: t.trim() }) }).catch(() => null);
        toast(r && r.ok ? "Update edited ✓" : r && r.status === 403 ? "You can only edit your own updates" : "Couldn't edit — try again");
        if (r && r.ok) { state.sig = ""; refresh(); }
        return;
      }
      const b = e.target.closest("[data-del]"); if (!b) return;
      e.stopPropagation();
      const what = b.dataset.del;
      if (!confirm(what === "call" ? "Delete this whole call (with its updates, photos, videos and audio)?" : what === "update" ? "Delete this update?" : what === "video" ? "Delete this video?" : "Delete this photo?")) return;
      const path = what === "call" ? "/api/calls/" : what === "update" ? "/api/updates/" : what === "video" ? "/api/videos/" : "/api/photos/";
      const r = await fetch(path + encodeURIComponent(b.dataset.id), { method: "DELETE", headers: headers() }).catch(() => null);
      if (r && r.ok) {
        toast("Deleted");
        if (what === "call") state.calls.delete(b.dataset.id);
        state.sig = ""; refresh();
      } else toast(r && r.status === 403 ? "You can only delete your own photos" : "Couldn't delete — try again");
    }, true);
  }

  // ---------- notifications ----------
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const pushSupported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  function b64ToBytes(b) {
    const s = (b + "===".slice((b.length + 3) % 4)).replace(/-/g, "+").replace(/_/g, "/");
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  }
  async function currentSub() {
    if (!pushSupported) return null;
    const reg = await navigator.serviceWorker.ready;
    return reg.pushManager.getSubscription();
  }
  function panel(html) { $("#notify-body").innerHTML = html; $("#notify").hidden = false; }
  async function renderNotify(force) {
    $("#bell").hidden = true;
    if (isIOS && !standalone) {
      if (sessionStorage.getItem("mb_later") && !force) { $("#notify").hidden = true; $("#bell").hidden = false; return; }
      return panel(`<h2>🔔 Get a notification for every call</h2>
        <p>On iPhone, notifications only work once Monroe Buff is on your Home Screen (iOS 16.4 or newer):</p>
        <ol><li>Tap the <b>Share</b> button <span class="share-ico">⬆</span> at the bottom of Safari</li>
        <li>Scroll down, tap <b>Add to Home Screen</b>, then <b>Add</b></li>
        <li>Open <b>Monroe Buff</b> from your Home Screen and tap <b>Turn on notifications</b></li></ol>
        <p>Not in Safari? Open this page in Safari first.</p>
        <button type="button" class="linkbtn" id="btn-later">Not now</button>`);
    }
    if (!pushSupported) {
      return panel(`<h2>Notifications aren't available here</h2><p>This browser can't receive notifications. On iPhone use Safari (iOS 16.4+) and add the app to your Home Screen; on Android use Chrome.</p>`);
    }
    if (Notification.permission === "denied") {
      return panel(`<h2>Notifications are blocked</h2><p>${isIOS ? "Open iPhone <b>Settings → Notifications → Monroe Buff</b> and turn on Allow Notifications, then come back here." : "Allow notifications for this site in your browser's site settings, then reload."}</p>
        <button class="btn primary" type="button" id="btn-on">🔔 Try again</button>`);
    }
    const sub = await currentSub().catch(() => null);
    if (sub && !force) {
      saveSub(sub).catch(() => {});
      $("#notify").hidden = true;
      $("#bell").hidden = false;
      return;
    }
    if (sub && force) {
      const mk = (state.me && state.me.mute_kinds) || [];
      const chk = (k, label) => `<label class="kchk"><input type="checkbox" data-kind-notify="${k}" ${mk.includes(k) ? "" : "checked"}> ${label}</label>`;
      const adm = !!(state.me && state.me.admin);
      const upd = adm || !!(state.me && state.me.notify_updates);
      return panel(`<h2>🔔 Notifications are on</h2><p>This phone gets a notification for every new call${upd ? " and every update" : ""}${state.me && state.me.muted ? " — but it's <b>muted</b> right now" : ""}.</p>
        <p class="ktitle">Notify me for:</p><div class="kchks">${chk("fire", kimg("fire", "kemo kemo-l") + " Fire")}${chk("ems", kimg("ems", "kemo kemo-l") + " EMS")}${chk("police", kimg("police", "kemo kemo-l") + " Police")}</div>
        <div class="kchks"><label class="kchk"><input type="checkbox" data-notify-updates ${upd ? "checked" : ""} ${adm ? "disabled" : ""}> 🔄 Notify me about updates too${adm ? " <small>(always on for admins)</small>" : ""}</label></div>
        <div class="row"><button class="btn small" type="button" id="btn-test">Send a test</button><button class="btn small" type="button" id="btn-off">Turn off</button></div>
        <div class="row"><button class="btn small" type="button" id="btn-close">Close</button></div>`);
    }
    return panel(`<h2>🔔 Get a notification for every call</h2><p>New calls pop up on your phone, even when the app is closed (you can turn on updates too). Tap one to jump straight to it.</p>
      <button class="btn primary" type="button" id="btn-on">🔔 Turn on notifications</button>`);
  }
  async function saveSub(sub) {
    const r = await fetch("/api/subscribe", { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ subscription: sub.toJSON() }) });
    if (!r.ok) throw new Error("subscribe " + r.status);
  }
  async function turnOn() {
    const btn = $("#btn-on"); if (btn) { btn.disabled = true; btn.textContent = "Turning on…"; }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { await renderNotify(); return; }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(state.vapid) });
      await saveSub(sub);
      await fetch("/api/test-push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
      toast("Notifications on ✓ — a test one is on its way");
      await renderNotify();
    } catch (e) {
      toast("Couldn't turn on notifications: " + (e && e.message ? e.message : e), 5000);
      await renderNotify();
    }
  }
  async function turnOff() {
    const sub = await currentSub();
    if (sub) {
      await fetch("/api/unsubscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
    toast("Notifications off on this phone");
    renderNotify();
  }
  async function sendTest() {
    const sub = await currentSub();
    if (!sub) return renderNotify();
    await saveSub(sub).catch(() => {});
    const r = await fetch("/api/test-push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).then((x) => x.json()).catch(() => null);
    toast(r && r.sent ? "Test sent — check your notifications" : "Test didn't go through — try turning notifications off and on");
  }
  function wireNotify() {
    $("#notify").addEventListener("change", async (e) => {
      if (e.target.hasAttribute("data-notify-updates")) {
        const on = !!e.target.checked;
        const r = await setMute({ notify_updates: on });
        if (r) { toast(r.notify_updates ? "You'll get notifications for updates too" : "Updates off — you'll only get new calls"); renderNotify(true); }
        else e.target.checked = !on;
        return;
      }
      if (!e.target.dataset.kindNotify) return;
      const off = [...document.querySelectorAll("[data-kind-notify]")].filter((x) => !x.checked).map((x) => x.dataset.kindNotify);
      const r = await setMute({ mute_kinds: off });
      if (r) toast(off.length ? "No notifications for: " + off.join(", ") : "Notifications for all calls");
    });
    $("#notify").addEventListener("click", (e) => {
      const id = e.target.id;
      if (id === "btn-on") turnOn();
      else if (id === "btn-off") turnOff();
      else if (id === "btn-test") sendTest();
      else if (id === "btn-close") renderNotify();
      else if (id === "btn-later") { sessionStorage.setItem("mb_later", "1"); renderNotify(); }
    });
    $("#bell").addEventListener("click", () => { showView("calls"); renderNotify(true); window.scrollTo({ top: 0, behavior: "smooth" }); });
  }

  // ---------- boot ----------
  function unlocked() {
    state.needCode = false;
    $("#gate").hidden = true; $("#waiting").hidden = true;
    $("#tools").hidden = false;
    $("#bottom").hidden = false;
    renderNotify();
    refresh(true);
    if (location.hash === "#admin" && state.me && state.me.admin) { showView("admin"); history.replaceState(null, "", location.pathname + location.search); }
  }
  async function boot() {
    wireGate(); wireFilters(); wireNotify(); wirePhotos(); wireSource(); wireVideos(); wireMute(); wireAdmin(); wireNav(); wireDepts(); wireAddCall(); wireDist();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
      navigator.serviceWorker.addEventListener("message", (e) => {
        if (!e.data) return;
        if (e.data.type === "open-call") { showView("calls"); state.focus = e.data.id; refresh(); }
        if (e.data.type === "open-admin" && state.me && state.me.admin) showView("admin");
      });
    }
    const params = new URLSearchParams(location.search);
    const adminKey = params.get("admin");
    if (adminKey) {
      try {
        const r = await fetch("/api/admin-claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: adminKey, token: state.dev || undefined, name: localStorage.getItem("mb_name") || "" }) });
        const j = await r.json();
        if (r.ok && j.token) { saveDev(j.token); toast("👑 Admin mode is on for this phone", 4000); }
        else toast("That admin link didn't work", 4000);
      } catch (e) {}
      params.delete("admin");
      history.replaceState(null, "", location.pathname + (params.toString() ? "?" + params : "") + location.hash);
    }
    try {
      const cfg = await fetch("/api/config", { cache: "no-store" }).then((r) => r.json());
      state.vapid = cfg.vapid_public_key;
      $("#gate-code-row").hidden = !cfg.access_code_required;
      $("#gate-code").required = !!cfg.access_code_required;
    } catch (e) { setStatus(false, "Can't reach the board — retrying"); }
    state.needCode = true;
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}
    if (state.dev) idbSetDev(state.dev); // mirror an existing login into IndexedDB
    await checkMe();
    setInterval(() => { if (document.visibilityState === "visible" && !state.needCode) refresh(); }, POLL_MS);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && !state.needCode) refresh(); });
  }
  boot();
})();

(function(){const el=document.getElementById("clock");if(!el)return;
const f=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"numeric",minute:"2-digit",second:"2-digit",hour12:true});
const fd=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",weekday:"short",month:"short",day:"numeric"});
el.innerHTML='<span class="cdate"></span><span class="csep" aria-hidden="true"> · </span><span class="ctime"></span>';
const cd=el.querySelector(".cdate"),ct=el.querySelector(".ctime");
const tick=()=>{const n=new Date();const d=fd.format(n);if(cd.textContent!==d)cd.textContent=d;ct.textContent=f.format(n);};tick();setInterval(tick,1000);})();

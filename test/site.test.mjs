import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.join(here, "..", "site");
const read = (f) => fs.readFileSync(path.join(site, f), "utf8");

test("index has title, viewport, manifest, local assets, no placeholders", () => {
  const html = read("index.html");
  assert.match(html, /<title>Monroe Buff/);
  assert.match(html, /name="viewport" content="width=device-width, initial-scale=1/);
  assert.match(html, /rel="manifest" href="\/manifest.webmanifest"/);
  assert.match(html, /apple-touch-icon/);
  for (const ref of [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1])) {
    assert.ok(fs.existsSync(path.join(site, ref)), "missing asset " + ref);
  }
  assert.doesNotMatch(html + read("app.js"), /lorem|TODO|__TOKEN|__VAPID/i);
});

test("manifest is installable", () => {
  const m = JSON.parse(read("manifest.webmanifest"));
  assert.equal(m.name, "Monroe Buff");
  assert.equal(m.display, "standalone");
  assert.ok(m.icons.some((i) => i.sizes === "512x512"));
  for (const i of m.icons) assert.ok(fs.existsSync(path.join(site, i.src)));
});

test("app has maps, listen, notifications, iOS hint, search, photos", () => {
  const js = read("app.js");
  for (const s of ["https://www.google.com/maps/search/?api=1&query=", "Listen", "Turn on notifications", "Add to Home Screen", "pushManager.subscribe", "/api/subscribe", "Add photo", "x-device", "Departments" === "" ? "" : "loadDepts", "ייִדיש", "/api/join", "/api/me/mute", "data-play"]) {
    assert.ok(js.includes(s), "app.js lacks " + s);
  }
  const html = read("index.html");
  assert.ok(html.includes('type="search"'));
  for (const id of ["view-calls", "view-depts", "view-admin", "waiting", "gate-name", "mute"]) assert.ok(html.includes(`id="${id}"`), "index lacks #" + id);
});

test("worker carries no secrets", () => {
  const w = read("_worker.js");
  assert.doesNotMatch(w, /"d"\s*:/);
  assert.match(w, /const TOKEN_SHA256 = "[0-9a-f]{64}"/);
});

// --- independent decryption of the Worker's aes128gcm push payload (RFC 8291) ---
function hkdf(salt, ikm, info, len) { return Buffer.from(crypto.hkdfSync("sha256", ikm, salt, info, len)); }
test("web push encryption decrypts with an independent implementation, VAPID JWT verifies", async () => {
  const tmp = path.join(here, ".worker-under-test.mjs");
  fs.copyFileSync(path.join(site, "_worker.js"), tmp);
  try {
    const mod = await import(pathToFileURL(tmp).href + "?t=" + Date.now());
    const ua = crypto.createECDH("prime256v1"); ua.generateKeys();
    const uaPub = ua.getPublicKey();
    const auth = crypto.randomBytes(16);
    const msg = JSON.stringify({ title: "🚑 Monroe EMS — 2:41 AM", body: "Bravo response\n11 Ivy Lane" });
    const body = Buffer.from(await mod.encryptPayload(uaPub.toString("base64url"), auth.toString("base64url"), msg));
    const salt = body.subarray(0, 16), rs = body.readUInt32BE(16), idlen = body[20];
    assert.equal(rs, 4096); assert.equal(idlen, 65);
    const asPub = body.subarray(21, 86), ct = body.subarray(86);
    const secret = ua.computeSecret(asPub);
    const ikm = hkdf(auth, secret, Buffer.concat([Buffer.from("WebPush: info\0"), uaPub, asPub]), 32);
    const cek = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
    const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
    const d = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
    d.setAuthTag(ct.subarray(ct.length - 16));
    const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
    assert.equal(plain[plain.length - 1], 2);
    assert.equal(plain.subarray(0, plain.length - 1).toString(), msg);

    const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const key = await crypto.webcrypto.subtle.importKey("jwk", privateKey.export({ format: "jwk" }), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const jwt = await mod.vapidJwt(key, "https://fcm.googleapis.com", "mailto:x@example.com");
    const [h, p, s] = jwt.split(".");
    assert.equal(JSON.parse(Buffer.from(p, "base64url")).aud, "https://fcm.googleapis.com");
    const ok = crypto.verify("sha256", Buffer.from(h + "." + p), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"));
    assert.ok(ok, "JWT signature verifies");
  } finally { fs.rmSync(tmp, { force: true }); }
});

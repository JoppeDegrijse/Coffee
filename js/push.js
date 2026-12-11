// Coffee! – meldingen als Coffee! gesloten is, via Joppes eigen pushdienst (tools/pushdienst/worker.js).
// Coffee! versleutelt de tekst van elke melding HIER, op het toestel, met de sleutel van het ontvangende toestel
// (webpush-standaard RFC 8291, aes128gcm). De pushdienst krijgt enkel: wanneer, het adres van het toestel en een
// versleuteld pakketje. Enkel het ontvangende toestel kan het openen.

const tekst = new TextEncoder();
export function b64url(bytes) { let s = ""; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
export function vanB64url(t) { const s = atob(t.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((t.length + 3) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); }
const samen = (...delen) => { const uit = new Uint8Array(delen.reduce((n, d) => n + d.length, 0)); let i = 0; for (const d of delen) { uit.set(d, i); i += d.length; } return uit; };
async function hmac(sleutel, data) {
  const k = await crypto.subtle.importKey("raw", sleutel, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

export const kan = () => "serviceWorker" in navigator && "PushManager" in window && typeof crypto !== "undefined" && !!crypto.subtle;

// Versleutelen voor één toestel. ontvanger = { p256dh, auth } (base64url, uit de aanmelding van dat toestel).
// test = { salt, prive, publiek } enkel om te controleren met het voorbeeld uit RFC 8291.
export async function versleutel(inhoud, ontvanger, test = null) {
  const uaPubliek = vanB64url(ontvanger.p256dh), authGeheim = vanB64url(ontvanger.auth);
  const ua = await crypto.subtle.importKey("raw", uaPubliek, { name: "ECDH", namedCurve: "P-256" }, false, []);
  let asPrive, asPubliek;
  if (test) {
    asPrive = await crypto.subtle.importKey("jwk", test.prive, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
    asPubliek = vanB64url(test.publiek);
  } else {
    const paar = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    asPrive = paar.privateKey; asPubliek = new Uint8Array(await crypto.subtle.exportKey("raw", paar.publicKey));
  }
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: ua }, asPrive, 256));
  const prkSleutel = await hmac(authGeheim, ecdh);
  const ikm = await hmac(prkSleutel, samen(tekst.encode("WebPush: info\0"), uaPubliek, asPubliek, new Uint8Array([1])));
  const salt = test ? vanB64url(test.salt) : crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, samen(tekst.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, samen(tekst.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const sleutel = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const gewoon = typeof inhoud === "string" ? tekst.encode(inhoud) : inhoud;
  const geheim = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, sleutel, samen(gewoon, new Uint8Array([2]))));
  const kop = new Uint8Array(21 + asPubliek.length);
  kop.set(salt, 0); new DataView(kop.buffer).setUint32(16, 4096); kop[20] = asPubliek.length; kop.set(asPubliek, 21);
  return b64url(samen(kop, geheim));
}

// ---------- Gesprek met de pushdienst ----------
async function vraag(dienst, pad, { methode = "GET", body, geheim } = {}) {
  const r = await fetch(dienst.replace(/\/+$/, "") + pad, {
    method: methode,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(geheim ? { Authorization: "Bearer " + geheim } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  let data = {};
  try { data = await r.json(); } catch (e) { /* leeg */ }
  if (!r.ok) throw new Error(data.fout || ("De pushdienst antwoordde " + r.status));
  return data;
}
export const koppel = (dienst, geheim) => vraag(dienst, "/koppel", { methode: "POST", body: { geheim } });
export const stuurPlan = (dienst, geheim, items) => vraag(dienst, "/plan", { methode: "PUT", body: { items }, geheim });
export const stuurNu = (dienst, geheim, items) => vraag(dienst, "/nu", { methode: "POST", body: { items }, geheim });
export const status = (dienst, geheim) => vraag(dienst, "/status", { geheim });

// Dit toestel aanmelden bij de pushdienst van de browser (Google bij Chrome op Android en pc). → { endpoint, p256dh, auth }
export async function meldToestelAan(dienst) {
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = await vraag(dienst, "/sleutel");
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    const huidige = sub.options && sub.options.applicationServerKey ? b64url(sub.options.applicationServerKey) : null;
    if (huidige && huidige !== publicKey) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vanB64url(publicKey) });
  return vanSub(sub);
}
export async function huidigToestel() {
  if (!kan()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && await reg.pushManager.getSubscription();
  return sub ? vanSub(sub) : null;
}
export async function meldToestelAf() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && await reg.pushManager.getSubscription();
  if (sub) await sub.unsubscribe();
}
function vanSub(sub) {
  const j = sub.toJSON();
  return { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth };
}
// Een korte, vaste naam voor een toestel (uit het adres; zonder iets over de persoon)
export async function toestelId(endpoint) {
  return "pushtoestel-" + b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", tekst.encode(endpoint)))).slice(0, 16);
}

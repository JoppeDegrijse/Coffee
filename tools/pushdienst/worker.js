// Coffee! pushdienst – een Cloudflare Worker in Joppes eigen (gratis) Cloudflare-account.
//
// Wat hij doet: op het juiste moment een seintje sturen naar je gsm of pc (via de pushdienst van Google, Apple of
// Mozilla), zodat je een melding krijgt, ook als Coffee! gesloten is.
//
// Wat hij NIET kan: je herinneringen lezen. Coffee! versleutelt de tekst van elke melding op je toestel met de sleutel van
// het ontvangende toestel (de standaard van webpush, RFC 8291). De dienst bewaart enkel: wanneer, het adres van het
// toestel en een versleuteld pakketje. Geen namen, geen tekst, geen Google-gegevens.
//
// Instellen (eenmalig, in het Cloudflare-dashboard, zie tools/pushdienst/UITLEG.md):
//   - deze code plakken in een nieuwe Worker
//   - een KV-opslag koppelen met de naam  PLAN
//   - een Cron-trigger  * * * * *  (elke minuut)
//
// Verzoeken (enkel van Coffee! zelf, zie TOEGELATEN):
//   GET  /sleutel                        → { publicKey }  openbare VAPID-sleutel (om een toestel aan te melden)
//   POST /koppel   { geheim }            → de eerste keer: dit geheim wordt de sleutel; daarna moet hij kloppen
//   PUT  /plan     (Bearer geheim)       { items: [{ id, wanneer, endpoint, inhoud, ttl? }] } → vervangt de planning
//   POST /nu       (Bearer geheim)       { items: [...] } → meteen versturen (testmelding)
//   GET  /status   (Bearer geheim)       → { gepland, volgende, verlopen: [endpoint] }

const TOEGELATEN = ["https://joppedegrijse.github.io"];
const CONTACT = "https://joppedegrijse.github.io/Coffee/";
const MAX_TE_LAAT = 30 * 60 * 1000;   // meldingen die meer dan een half uur te laat zouden komen, vallen weg

export default {
  async fetch(req, env) {
    const oorsprong = req.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": TOEGELATEN.includes(oorsprong) ? oorsprong : TOEGELATEN[0],
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Max-Age": "86400", "Vary": "Origin"
    };
    const antwoord = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (!TOEGELATEN.includes(oorsprong)) return antwoord({ fout: "niet toegelaten" }, 403);
    const pad = new URL(req.url).pathname.replace(/\/+$/, "");
    try {
      if (pad === "/sleutel" && req.method === "GET") return antwoord({ publicKey: (await vapid(env)).publiek });
      if (pad === "/koppel" && req.method === "POST") {
        const { geheim } = await req.json();
        if (typeof geheim !== "string" || geheim.length < 32) return antwoord({ fout: "geheim te kort" }, 400);
        const bestaand = await env.PLAN.get("eigenaar");
        if (!bestaand) { await env.PLAN.put("eigenaar", await sha256(geheim)); return antwoord({ ok: true, nieuw: true }); }
        return bestaand === await sha256(geheim) ? antwoord({ ok: true }) : antwoord({ fout: "deze pushdienst hoort al bij een ander geheim" }, 403);
      }
      if (!(await magErIn(req, env))) return antwoord({ fout: "geen toegang" }, 401);
      if (pad === "/plan" && req.method === "PUT") {
        const items = geldigeItems((await req.json()).items);
        if (!items) return antwoord({ fout: "ongeldige planning" }, 400);
        await env.PLAN.put("plan", JSON.stringify(items));
        return antwoord({ ok: true, gepland: items.length });
      }
      if (pad === "/nu" && req.method === "POST") {
        const items = geldigeItems((await req.json()).items);
        if (!items) return antwoord({ fout: "ongeldig" }, 400);
        const resultaat = await Promise.all(items.map(x => verstuur(x, env)));
        return antwoord({ ok: true, resultaat });
      }
      if (pad === "/status" && req.method === "GET") {
        const plan = JSON.parse((await env.PLAN.get("plan")) || "[]");
        const verlopen = JSON.parse((await env.PLAN.get("verlopen")) || "[]");
        return antwoord({ gepland: plan.length, volgende: plan.length ? Math.min(...plan.map(x => x.wanneer)) : null, verlopen });
      }
      return antwoord({ fout: "onbekend" }, 404);
    } catch (e) {
      return antwoord({ fout: String(e && e.message || e) }, 500);
    }
  },

  // Elke minuut: wat nu aan de beurt is, versturen
  async scheduled(event, env, ctx) {
    ctx.waitUntil(verstuurWatKlaarStaat(env, Date.now()));
  }
};

export async function verstuurWatKlaarStaat(env, nu) {
  const plan = JSON.parse((await env.PLAN.get("plan")) || "[]");
  const klaar = plan.filter(x => x.wanneer <= nu);
  if (!klaar.length) return [];
  const resultaat = await Promise.all(klaar.filter(x => nu - x.wanneer <= MAX_TE_LAAT).map(x => verstuur(x, env)));
  // opnieuw lezen: Coffee! kan intussen een nieuwe planning gestuurd hebben
  const nieuw = JSON.parse((await env.PLAN.get("plan")) || "[]");
  await env.PLAN.put("plan", JSON.stringify(nieuw.filter(x => x.wanneer > nu)));
  const weg = resultaat.filter(r => r.status === 404 || r.status === 410).map(r => r.endpoint);
  if (weg.length) {
    const verlopen = JSON.parse((await env.PLAN.get("verlopen")) || "[]");
    await env.PLAN.put("verlopen", JSON.stringify([...new Set(verlopen.concat(weg))].slice(-20)));
  }
  return resultaat;
}

function geldigeItems(items) {
  if (!Array.isArray(items) || items.length > 2000) return null;
  const uit = [];
  for (const x of items) {
    if (!x || typeof x.id !== "string" || !Number.isFinite(x.wanneer) || typeof x.inhoud !== "string" || x.inhoud.length > 6000) return null;
    let url;
    try { url = new URL(x.endpoint); } catch (e) { return null; }
    if (url.protocol !== "https:") return null;
    uit.push({ id: x.id.slice(0, 200), wanneer: x.wanneer, endpoint: x.endpoint, inhoud: x.inhoud, ttl: Math.min(Math.max(Number(x.ttl) || 3600, 60), 86400) });
  }
  return uit;
}

async function magErIn(req, env) {
  const kop = req.headers.get("Authorization") || "";
  const geheim = kop.startsWith("Bearer ") ? kop.slice(7) : "";
  const eigenaar = await env.PLAN.get("eigenaar");
  return !!geheim && !!eigenaar && eigenaar === await sha256(geheim);
}

// Eén versleuteld pakketje naar één toestel sturen (de pushdienst van Google/Apple/Mozilla bezorgt het)
async function verstuur(x, env) {
  const url = new URL(x.endpoint);
  const sleutels = await vapid(env);
  const jwt = await maakJwt(sleutels, url.origin);
  try {
    const r = await fetch(x.endpoint, {
      method: "POST",
      headers: {
        "Authorization": "vapid t=" + jwt + ", k=" + sleutels.publiek,
        "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
        "TTL": String(x.ttl || 3600), "Urgency": "high"
      },
      body: vanB64url(x.inhoud)
    });
    return { id: x.id, endpoint: x.endpoint, status: r.status };
  } catch (e) {
    return { id: x.id, endpoint: x.endpoint, status: 0 };
  }
}

// VAPID-sleutelpaar: wordt de eerste keer gemaakt en in de KV-opslag bewaard
async function vapid(env) {
  const bewaard = await env.PLAN.get("vapid");
  if (bewaard) {
    const { jwk, publiek } = JSON.parse(bewaard);
    return { prive: await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]), publiek };
  }
  const paar = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", paar.privateKey);
  const publiek = b64url(new Uint8Array(await crypto.subtle.exportKey("raw", paar.publicKey)));
  await env.PLAN.put("vapid", JSON.stringify({ jwk, publiek }));
  return { prive: paar.privateKey, publiek };
}

async function maakJwt(sleutels, aud) {
  const tekst = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const ongetekend = tekst({ typ: "JWT", alg: "ES256" }) + "." + tekst({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: CONTACT });
  const handtekening = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, sleutels.prive, new TextEncoder().encode(ongetekend));
  return ongetekend + "." + b64url(new Uint8Array(handtekening));
}

async function sha256(t) { return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))); }
function b64url(bytes) { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function vanB64url(t) { const s = atob(t.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((t.length + 3) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); }

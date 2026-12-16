// Coffee! – service worker: bewaart ENKEL de eigen code (html, css, js, lettertypes, iconen) op het toestel,
// zodat Coffee! snel start en als app te installeren is. Verzoeken naar Google (aanmelden, Drive, Docs)
// gaan altijd rechtstreeks naar Google en worden nooit bewaard.
// VERSIE en BESTANDEN worden bijgewerkt met tools/sw_bijwerken.py.
const VERSIE = "e06abaaa7c54";
const BESTANDEN = ["./", "index.html", "manifest.webmanifest", "css/app.css", "css/iconen.css", "css/regenboog.css", "js/app.js", "js/bewerken.js", "js/doelen.js", "js/evaluatie.js", "js/gegevens.js", "js/google.js", "js/gwp.js", "js/huiswerk.js", "js/notities.js", "js/parser.js", "js/push.js", "js/stempels.js", "js/systeemmelding.js", "js/thema-vroeg.js", "js/todo.js", "js/weken.js", "js/vendor/jszip.min.js", "fonts/atkinson-hyperlegible-latin-400-italic.woff2", "fonts/atkinson-hyperlegible-latin-400-normal.woff2", "fonts/atkinson-hyperlegible-latin-700-normal.woff2", "fonts/gabarito-latin-600-normal.woff2", "fonts/gabarito-latin-800-normal.woff2", "icons/apple-touch-icon.png", "icons/badge-96.png", "icons/favicon-64.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/i/afspelen.svg", "icons/i/afvinken.svg", "icons/i/bel.svg", "icons/i/bezem.svg", "icons/i/boek.svg", "icons/i/cadeau.svg", "icons/i/contrast.svg", "icons/i/document.svg", "icons/i/doel.svg", "icons/i/feest.svg", "icons/i/fonkel.svg", "icons/i/golven.svg", "icons/i/grafiek.svg", "icons/i/herhalen.svg", "icons/i/installeren.svg", "icons/i/kalender.svg", "icons/i/klembord.svg", "icons/i/klok.svg", "icons/i/koffie.svg", "icons/i/kruis.svg", "icons/i/leerlingen.svg", "icons/i/lijst.svg", "icons/i/link.svg", "icons/i/maan.svg", "icons/i/map.svg", "icons/i/mappen.svg", "icons/i/menu.svg", "icons/i/naar-buiten.svg", "icons/i/notitie.svg", "icons/i/nummers.svg", "icons/i/ongedaan.svg", "icons/i/palet.svg", "icons/i/paperclip.svg", "icons/i/plus.svg", "icons/i/potlood.svg", "icons/i/presentatie.svg", "icons/i/printer.svg", "icons/i/proef.svg", "icons/i/regenboog.svg", "icons/i/rugzak.svg", "icons/i/scherm.svg", "icons/i/slot.svg", "icons/i/snoep.svg", "icons/i/ster.svg", "icons/i/tandwiel.svg", "icons/i/vink.svg", "icons/i/wekker.svg", "icons/i/zetel.svg", "icons/i/zoeken.svg", "icons/i/zon-wolk.svg", "icons/i/zon.svg", "icons/i/zonsopgang.svg", "icons/werelden/goud.webp", "icons/werelden/ijs.webp", "icons/werelden/jungle.webp", "icons/werelden/lava.webp", "icons/werelden/onderwater.webp", "icons/werelden/paddenstoelen.webp", "icons/werelden/ruimte.webp", "icons/werelden/woestijn.webp"];
const CACHE = "coffee-" + VERSIE;

self.addEventListener("install", (e) => {
  // cache: "reload" = altijd vers van de server, niet uit de browsercache (GitHub Pages laat bestanden 10 min. in de
  // browsercache staan; anders kon een nieuwe versie nog oude bestanden bevatten als je snel na elkaar bijwerkte)
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BESTANDEN.map(b => new Request(b, { cache: "reload" })))));
});

// Een nieuwe versie wacht tot je op "Vernieuwen" klikt
self.addEventListener("message", (e) => { if (e.data === "nu-bijwerken") self.skipWaiting(); });

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then(sleutels => Promise.all(sleutels.filter(k => k.startsWith("coffee-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Seintje van de pushdienst (ook als Coffee! gesloten is). De browser heeft het pakketje al ontsleuteld;
// enkel dit toestel kon dat. Inhoud: { titel, tekst, tag, weergave }.
self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (x) { m = { titel: "Coffee!", tekst: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(m.titel || "Coffee!", {
    body: m.tekst || "", tag: m.tag || undefined, icon: "icons/icon-192.png", badge: "icons/badge-96.png", lang: "nl-BE", data: { weergave: m.weergave || null }
  }));
});

// Klik op een systeemmelding (herinnering, deadline): Coffee! naar voren halen en het juiste scherm tonen
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const weergave = (e.notification.data || {}).weergave || null;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(vensters => {
    const venster = vensters.find(c => "focus" in c);
    if (venster) { if (weergave) venster.postMessage({ soort: "meldingklik", weergave }); return venster.focus(); }
    return self.clients.openWindow("./" + (weergave ? "?scherm=" + encodeURIComponent(weergave) : ""));
  }));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;           // Google & co: niet aankomen
  if (url.pathname.endsWith("/test.html")) return;
  if (url.pathname.includes("/tools/")) return;              // proefpagina's en hulpmiddelen: gewoon van internet
  if (req.mode === "navigate") {
    e.respondWith(caches.match("./index.html").then(r => r || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req)));
});

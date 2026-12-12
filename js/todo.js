// Coffee! – to-do's: model, samenvoegen tussen toestellen, vrije blokken om in te plannen.
//
// todo = { id, tekst, klaar, deadline: "YYYY-MM-DD" | null,
//          gepland: null | { datum: "YYYY-MM-DD", start, eind, soort: "landing"|"perm"|"vrij"|"avond"|"woensdag"|"weekend"|"vrijedag", titel },
//          herhaal?: { soort: "week", weekdag: 0–6 (ma = 0) } | { soort: "dagen", n } | { soort: "maand", dag: 1–31 },
//          reeks?: id van de herhaalreeks (elke keer is een aparte to-do met id reeks + ":" + deadline),
//          volgorde?: getal (zelf gekozen volgorde door te slepen; laag = bovenaan),
//          aangemaakt, gewijzigd, verwijderd? }
// herinnering = { id, tekst, datum: "YYYY-MM-DD", tijd: minuten | null (hele dag), les?: { start, vak }, gewijzigd, verwijderd? }
// gegevens = { versie: 1, todos: [todo], herinneringen: [herinnering], … }

import * as W from "./weken.js";

// Alle lijsten in het gegevensbestand; elk item heeft een id en een tijdstip 'gewijzigd'
export const VERZAMELINGEN = ["todos", "herinneringen", "leerlingen", "toetsen", "notities", "huiswerk", "themas", "instellingen", "stempels", "stempelkaarten"];
export const LEEG = () => ({ versie: 1, todos: [], herinneringen: [], leerlingen: [], toetsen: [], notities: [], huiswerk: [], themas: [], instellingen: [], stempels: [], stempelkaarten: [] });

function nieuwId() {
  return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
}

export function nieuweTodo(tekst, gepland = null, { deadline = null, herhaal = null } = {}) {
  const nu = Date.now();
  const t = { id: nieuwId(), tekst: tekst.trim(), klaar: false, deadline, gepland, aangemaakt: nu, gewijzigd: nu };
  if (herhaal) { t.herhaal = { ...herhaal }; t.reeks = t.id; t.id = t.reeks + ":" + deadline; }
  return t;
}

// ---------- Herhalende to-do's ----------
// Elke keer is een gewone to-do met als deadline de dag waarop hij terugkomt. Vink je hem af, dan maakt Coffee! de
// volgende keer aan (met een vast id: reeks + datum, zodat laptop en gsm geen dubbele maken).
const dagenInMaand = (j, m) => new Date(j, m + 1, 0).getDate();
const isoPlus = (iso, n) => W.isoDatum(W.plusDagen(W.vanIso(iso), n));
// De eerste keer op of na 'vanafIso'
export function eersteKeer(herhaal, vanafIso) {
  const d = W.vanIso(vanafIso);
  if (herhaal.soort === "week") return isoPlus(vanafIso, ((herhaal.weekdag - ((d.getDay() + 6) % 7)) + 7) % 7);
  if (herhaal.soort === "maand") {
    let j = d.getFullYear(), m = d.getMonth();
    for (let i = 0; i < 3; i++) {
      const kand = W.isoDatum(new Date(j, m, Math.min(herhaal.dag, dagenInMaand(j, m))));
      if (kand >= vanafIso) return kand;
      m++; if (m > 11) { m = 0; j++; }
    }
  }
  return vanafIso;   // om de … dagen: begint op de gekozen dag
}
// De keer ná 'vorigeIso'
export function volgendeKeer(herhaal, vorigeIso) {
  if (herhaal.soort === "dagen") return isoPlus(vorigeIso, Math.max(1, Number(herhaal.n) || 1));
  return eersteKeer(herhaal, isoPlus(vorigeIso, 1));
}
// Hoeveel dagen vooraf een herhalende to-do in je lijst verschijnt (de week ervoor, of korter bij een kort ritme)
export function vooraf(herhaal) {
  const interval = herhaal.soort === "week" ? 7 : herhaal.soort === "dagen" ? Math.max(1, Number(herhaal.n) || 1) : 31;
  return Math.min(7, interval - 1);
}
export const zichtbaarVanaf = (t) => t.herhaal && t.deadline ? isoPlus(t.deadline, -vooraf(t.herhaal)) : null;
export const isLater = (t, nu) => { const z = zichtbaarVanaf(t); return !!z && z > W.isoDatum(nu); };
// De volgende keer van een herhalende to-do (bij afvinken of overslaan). Gemiste keren worden overgeslagen.
export function volgendeVan(t, nu) {
  if (!t.herhaal || !t.deadline) return null;
  const vandaag = W.isoDatum(nu);
  let d = volgendeKeer(t.herhaal, t.deadline);
  for (let i = 0; d < vandaag && i < 500; i++) d = volgendeKeer(t.herhaal, d);
  const tijd = Date.now();
  return { id: (t.reeks || t.id) + ":" + d, reeks: t.reeks || t.id, tekst: t.tekst, klaar: false, deadline: d, gepland: null,
           herhaal: { ...t.herhaal }, ...(typeof t.volgorde === "number" ? { volgorde: t.volgorde } : {}), aangemaakt: tijd, gewijzigd: tijd };
}
const WEEKDAG_LANG = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];
export function herhaalTekst(h) {
  if (!h) return "";
  if (h.soort === "week") return "elke " + WEEKDAG_LANG[h.weekdag];
  if (h.soort === "dagen") return Number(h.n) === 1 ? "elke dag" : "om de " + h.n + " dagen";
  return "elke maand op de " + h.dag + (h.dag === 1 || h.dag === 8 || h.dag >= 20 ? "ste" : "de");
}

// ---------- Deadlines ----------
// Open to-do's waarvan de deadline binnen 'dagen' dagen valt (of al voorbij is)
export function deadlineNadert(todos, nu, dagen = 3) {
  const vandaag = W.isoDatum(nu), grens = isoPlus(vandaag, dagen);
  return todos.filter(t => !t.verwijderd && !t.klaar && t.deadline && t.deadline <= grens && !isLater(t, nu))
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.aangemaakt - b.aangemaakt);
}
// Aantal dagen tot de deadline (0 = vandaag, negatief = te laat)
export function dagenTot(deadline, nu) {
  return Math.round((W.vanIso(deadline) - W.middernacht(nu)) / 86400000);
}

// ---------- Herinneringen ----------
export function nieuweHerinnering(tekst, datum, { tijd = null, les = null } = {}) {
  return { id: nieuwId(), tekst: tekst.trim(), datum, tijd: les ? les.start : tijd, les: les ? { start: les.start, vak: les.vak || "" } : null, gewijzigd: Date.now() };
}
export const herinneringen = (g) => (g.herinneringen || []).filter(x => !x.verwijderd)
  .sort((a, b) => a.datum.localeCompare(b.datum) || (a.tijd == null ? -1 : a.tijd) - (b.tijd == null ? -1 : b.tijd));
// Hoort de herinnering bij dit lesuur? (in een les gezet, of een tijdstip binnen dat uur)
export function hoortBijRij(x, iso, rij) {
  if (x.datum !== iso || rij.start == null) return false;
  if (x.les) return x.les.start === rij.start;
  return x.tijd != null && x.tijd >= rij.start && x.tijd < (rij.eind != null ? rij.eind : rij.start + 1);
}

// Twee versies samenvoegen (bv. laptop en gsm): per to-do wint de laatst gewijzigde.
// Verwijderde to-do's blijven als "verwijderd" staan, zodat het verwijderen ook op het andere toestel doorkomt.
export function samenvoegen(a, b) {
  const uit = { ...a, ...b, versie: 1 };
  for (const k of VERZAMELINGEN) {
    const per = new Map();
    for (const t of [...(a[k] || []), ...(b[k] || [])]) {
      const bestaand = per.get(t.id);
      if (!bestaand || (t.gewijzigd || 0) > (bestaand.gewijzigd || 0)) per.set(t.id, t);
    }
    uit[k] = [...per.values()];
  }
  return uit;
}

// Verwijderde to-do's na 60 dagen echt opruimen
export function opruimen(gegevens, nu = Date.now()) {
  const grens = nu - 60 * 24 * 3600 * 1000;
  const uit = { ...gegevens };
  for (const k of VERZAMELINGEN) uit[k] = (gegevens[k] || []).filter(t => !(t.verwijderd && (t.gewijzigd || 0) < grens));
  return uit;
}

export const slotSleutel = (s) => s.datum + "|" + s.start + "|" + s.soort;
const parseTijd = (t) => { const [u, m] = (t || "0:0").split(":").map(Number); return u * 60 + m; };

// Zachte landing: 's ochtends vóór 8.40 u. Staat er een rij "zachte landing" in de agenda, dan gelden die uren.
export const LANDING = { start: 8 * 60, eind: 8 * 60 + 40 };
export function landingVan(dag, datum) {
  const rij = (dag && dag.rijen || []).find(r => r.start != null && /zachte\s*landing/i.test((r.titel || "") + " " + (r.vak || "") + " " + (r.onderwerp || "")));
  return { datum: W.isoDatum(datum), start: rij ? rij.start : LANDING.start, eind: rij ? rij.eind : LANDING.eind, soort: "landing", titel: "Zachte landing" };
}

// Vrije blokken in de komende dagen.
// dagenPerDatum: Map("YYYY-MM-DD" → dag uit de parser), avond = { start: "19:30", eind: "21:00" } of null
export function vrijeBlokken(dagenPerDatum, vanaf, aantalDagen, { zwemweek = null, avond = null, vakantie = () => false } = {}) {
  const uit = [];
  const nuMin = W.minutenVan(vanaf);
  for (let i = 0; i < aantalDagen; i++) {
    const datum = W.plusDagen(W.middernacht(vanaf), i);
    const iso = W.isoDatum(datum);
    const dag = dagenPerDatum.get(iso);
    const vandaag = i === 0;
    if (dag) {
      for (const rij of dag.rijen) {
        if (rij.start == null) continue;
        // ½ P in een zwemweek: geen tijd voor to-do's
        const isPerm = rij.soort === "perm" && !(rij.halfP && W.isZwemweek(zwemweek, datum, vakantie) === true);
        if (!isPerm && rij.soort !== "vrij") continue;
        if (vandaag && rij.eind <= nuMin) continue;
        uit.push({ datum: iso, start: rij.start, eind: rij.eind, soort: rij.soort === "vrij" ? "vrij" : "perm",
                   titel: rij.soort === "vrij" ? "LO (vrij)" : rij.titel });
      }
    }
    const weekdag = (datum.getDay() + 6) % 7;
    // vrije dag of vakantie: de hele dag, zonder uren
    if (dag && dag.bijzonder && (dag.bijzonder.soort === "vrij" || dag.bijzonder.soort === "vakantie") && weekdag < 5) {
      uit.push({ datum: iso, start: 0, eind: 24 * 60, soort: "vrijedag", titel: dag.bijzonder.titel || "Vrije dag" });
      continue;
    }
    // zachte landing op schooldagen (enkel als er die dag les is, dus niet in vakanties)
    if (dag && weekdag < 5 && dag.rijen.some(r => r.start != null) && !(dag.bijzonder && dag.bijzonder.deel !== "nm")) {
      const l = landingVan(dag, datum);
      if (!(vandaag && l.eind <= nuMin)) uit.push(l);
    }
    // woensdagnamiddag: één groot blok van 13 tot 22 u.
    if (weekdag === 2) {
      if (!(vandaag && 22 * 60 <= nuMin)) uit.push({ datum: iso, start: 13 * 60, eind: 22 * 60, soort: "woensdag", titel: "Woensdagnamiddag" });
    }
    // weekend: de hele dag, zonder uren
    if (weekdag >= 5) {
      uit.push({ datum: iso, start: 0, eind: 24 * 60, soort: "weekend", titel: weekdag === 5 ? "Zaterdag" : "Zondag" });
    }
    // avondblok op de andere schooldagen
    if (avond && weekdag < 5 && weekdag !== 2) {
      const s = parseTijd(avond.start), e = parseTijd(avond.eind);
      if (!(vandaag && e <= nuMin)) uit.push({ datum: iso, start: s, eind: e, soort: "avond", titel: "Avond" });
    }
  }
  return uit.sort((a, b) => a.datum.localeCompare(b.datum) || a.start - b.start);
}

// Is een gepland blok al voorbij?
export function isVoorbij(gepland, nu) {
  const iso = W.isoDatum(nu);
  return gepland.datum < iso || (gepland.datum === iso && gepland.eind <= W.minutenVan(nu));
}

// ---------- Zelf gekozen volgorde (slepen) ----------
// To-do's die je versleept hebben, krijgen een 'volgorde' (een getal). Die staan eerst, van laag naar hoog; to-do's zonder
// volgorde (nieuwe, of nog nooit versleept) komen daarna, in de oude volgorde ('rest', bv. op deadline).
export const opVolgorde = (rest) => (a, b) => {
  const va = typeof a.volgorde === "number", vb = typeof b.volgorde === "number";
  if (va && vb) return a.volgorde - b.volgorde || rest(a, b);
  if (va !== vb) return va ? -1 : 1;
  return rest(a, b);
};
// lijst = de to-do's zoals ze nu getoond worden; 'id' gaat naar plaats 'naar'.
// Geeft { id: nieuwe volgorde } terug. Liefst verandert enkel de verplaatste to-do (een getal tussen zijn nieuwe buren),
// zodat laptop en gsm elkaars volgorde niet overschrijven; anders (nog geen getallen, of geen ruimte meer) de hele lijst.
export function nieuweVolgorde(lijst, id, naar) {
  const rest = lijst.filter(t => t.id !== id), wie = lijst.find(t => t.id === id);
  if (!wie) return {};
  naar = Math.max(0, Math.min(naar, rest.length));
  const nieuw = [...rest.slice(0, naar), wie, ...rest.slice(naar)];
  const voor = nieuw[naar - 1], na = nieuw[naar + 1];
  const getal = (t) => !t || typeof t.volgorde === "number";
  if (rest.every(t => typeof t.volgorde === "number") && getal(voor) && getal(na)) {
    let v = null;
    if (voor && na) v = (voor.volgorde + na.volgorde) / 2;
    else if (voor) v = voor.volgorde + 1;
    else if (na) v = na.volgorde - 1;
    if (v != null && (!voor || v > voor.volgorde) && (!na || v < na.volgorde) && Math.abs(v - (voor || na).volgorde) > 1e-6) return { [id]: v };
  }
  const uit = {};
  nieuw.forEach((t, i) => { if (t.volgorde !== i + 1) uit[t.id] = i + 1; });
  return uit;
}

// Indeling voor het to-do-scherm
export function groepeer(todos, nu) {
  const zichtbaar = todos.filter(t => !t.verwijderd);
  const later = zichtbaar.filter(t => !t.klaar && isLater(t, nu)).sort((a, b) => a.deadline.localeCompare(b.deadline));
  const open = zichtbaar.filter(t => !t.klaar && !isLater(t, nu));
  const gemist = open.filter(t => t.gepland && isVoorbij(t.gepland, nu));
  const opDeadline = (a, b) => (a.deadline || "9999").localeCompare(b.deadline || "9999") || a.aangemaakt - b.aangemaakt;
  gemist.sort((a, b) => a.gepland.datum.localeCompare(b.gepland.datum) || a.gepland.start - b.gepland.start || opDeadline(a, b));
  const teplannen = open.filter(t => !t.gepland).sort(opVolgorde(opDeadline));
  const perSlot = new Map();
  for (const t of open.filter(t => t.gepland && !isVoorbij(t.gepland, nu))) {
    const k = slotSleutel(t.gepland);
    if (!perSlot.has(k)) perSlot.set(k, { slot: t.gepland, items: [] });
    perSlot.get(k).items.push(t);
  }
  const gepland = [...perSlot.values()].sort((a, b) => a.slot.datum.localeCompare(b.slot.datum) || a.slot.start - b.slot.start);
  gepland.forEach(g => g.items.sort(opVolgorde((a, b) => a.aangemaakt - b.aangemaakt)));
  const klaar = zichtbaar.filter(t => t.klaar).sort((a, b) => b.gewijzigd - a.gewijzigd);
  return { teplannen, gemist, gepland, klaar, later };
}

// To-do's in één blok (voor het dashboard)
export function inBlok(todos, iso, start, soort) {
  return todos.filter(t => !t.verwijderd && t.gepland && t.gepland.datum === iso && t.gepland.start === start &&
                           (!soort || t.gepland.soort === soort)).sort(opVolgorde((a, b) => a.aangemaakt - b.aangemaakt));
}

export function aantalOpen(todos, nu) {
  const g = groepeer(todos, nu);
  return g.teplannen.length + g.gemist.length;
}

// ---------- Afspraken uit Google Agenda ----------
// Een afspraak met een uur (niet "beschikbaar") blokkeert de vrije momenten waarmee ze overlapt: het blok toont enkel nog
// het grootste vrije stuk (minstens 15 minuten, als vrijVan–vrijTot) of valt weg. Momenten van een hele dag (weekend, vrije dag) blijven,
// maar krijgen de afspraken mee om te tonen.
// afspraken = [{ titel, start: Date, eind: Date, heleDag, vrij }]
export function zonderAfspraken(slots, afspraken, minimum = 15) {
  const uit = [];
  for (const s of slots) {
    const dagStart = W.vanIso(s.datum).getTime();
    const bezet = (afspraken || []).filter(a => !a.heleDag && !a.vrij)
      .map(a => ({ titel: a.titel, s: Math.round((a.start.getTime() - dagStart) / 60000), e: Math.round((a.eind.getTime() - dagStart) / 60000) }))
      .filter(a => a.e > s.start && a.s < s.eind);
    if (!bezet.length) { uit.push(s); continue; }
    const namen = bezet.map(a => a.titel);
    if (s.soort === "weekend" || s.soort === "vrijedag") { uit.push({ ...s, afspraken: namen }); continue; }
    // vrije stukken = het blok min de afspraken
    bezet.sort((a, b) => a.s - b.s);
    const vrij = [];
    let van = s.start;
    for (const a of bezet) { if (a.s > van) vrij.push([van, Math.min(a.s, s.eind)]); van = Math.max(van, a.e); }
    if (van < s.eind) vrij.push([van, s.eind]);
    const best = vrij.filter(([a, b]) => b - a >= minimum).sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0];
    // start en eind blijven (zo blijft het hetzelfde blok voor de to-do's die er al in staan); vrijVan–vrijTot = wat nog vrij is
    if (best) uit.push({ ...s, ingekort: true, vrijVan: best[0], vrijTot: best[1], afspraken: namen });
  }
  return uit;
}

// Coffee! – de app: dashboard "Nu", weekoverzicht en instellingen.
import * as G from "./google.js";
import * as W from "./weken.js";
import * as B from "./bewerken.js";
import * as T from "./todo.js";
import * as D from "./gegevens.js";
import * as E from "./evaluatie.js";
import * as N from "./notities.js";
import * as H from "./huiswerk.js";
import * as L from "./doelen.js";
import * as S from "./stempels.js";
import * as GW from "./gwp.js";
import * as SM from "./systeemmelding.js";
import * as PU from "./push.js";

// ---------- Instellingen (in deze browser) ----------
const INST_SLEUTEL = "coffee_instellingen";

function laadInstellingen() {
  let inst = {};
  try { inst = JSON.parse(localStorage.getItem(INST_SLEUTEL) || "{}"); } catch (e) { /* leeg */ }
  // overnemen van de testpagina
  if (!inst.clientId && localStorage.getItem("lkd_client_id")) inst.clientId = localStorage.getItem("lkd_client_id");
  if (!inst.map) { try { inst.map = JSON.parse(localStorage.getItem("coffee_agendamap") || "null"); } catch (e) { /* leeg */ } }
  // oude themakeuzes omzetten: Latte bestaat niet meer (dec. 2026) en wordt Flat White; licht/donker = Flat White/Espresso
  if (inst.thema === "licht" || inst.thema === "latte") inst.thema = "flatwhite";
  else if (inst.thema === "donker") inst.thema = "espresso";
  delete inst.stijl;
  return inst;
}
function bewaarInstellingen() { localStorage.setItem(INST_SLEUTEL, JSON.stringify(staat.inst)); }

// ---------- Thema: Flat White (licht), Espresso (donker) of volgens je toestel ----------
// Beide gebruiken de opmaak uit css/regenboog.css (data-stijl="regenboog", staat vast op <html>). Latte is weg (dec. 2026).
const THEMA_VOLGORDE = ["auto", "flatwhite", "espresso"];
const THEMA_INFO = { auto: ["contrast", "Thema volgt je toestel (Flat White of Espresso)", "Zoals mijn toestel"],
  flatwhite: ["zon", "Thema Flat White", "Flat White"], espresso: ["maan", "Thema Espresso", "Espresso"] };
function pasThemaToe() {
  const t = THEMA_INFO[staat.inst.thema] ? staat.inst.thema : "auto";
  const html = document.documentElement;
  html.setAttribute("data-stijl", "regenboog");
  if (t === "auto") html.removeAttribute("data-thema"); else html.setAttribute("data-thema", t === "espresso" ? "donker" : "licht");
  const donker = t === "espresso" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", donker ? "#1f1e1d" : "#ffffff");
}
function volgendThema() {
  const i = Math.max(0, THEMA_VOLGORDE.indexOf(staat.inst.thema || "auto"));
  staat.inst.thema = THEMA_VOLGORDE[(i + 1) % THEMA_VOLGORDE.length];
  bewaarInstellingen(); themaWissel();
}
// Ander thema: zachte overgang van het hele scherm (View Transitions; zonder ondersteuning of bij "minder beweging" meteen)
function themaWissel() {
  const doe = () => { pasThemaToe(); toon(); };
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(doe);
  else doe();
}

// ---------- Toestand ----------
const staat = {
  inst: laadInstellingen(),
  gebruiker: null,
  weken: [],              // [{ bestand, maandag }] oplopend
  cache: new Map(),       // bestand.id → Promise<dagen>
  testtijd: null,         // Date of null
  weergave: "nu",
  weekIndex: null,        // gekozen week in het weekoverzicht
  fout: null
};
const nu = () => staat.testtijd ? new Date(staat.testtijd) : new Date();
// Geopend via een klik op een systeemmelding (Coffee! was dicht): meteen het juiste scherm
{
  const scherm = new URLSearchParams(location.search).get("scherm");
  if (["nu", "week", "todo"].includes(scherm)) { staat.weergave = scherm; history.replaceState(history.state, "", location.pathname); }
}

// ---------- Kleine hulpjes ----------
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "html") throw new Error("geen html");
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.appendChild(typeof kid === "string" || typeof kid === "number" ? document.createTextNode(String(kid)) : kid);
  }
  return el;
}
const $ = (id) => document.getElementById(id);
// Minimalistisch icoon (svg in icons/i/, kleurt mee met de tekst). Met label: voor schermlezers, anders verborgen.
function ic(naam, label) {
  return h("span", { class: "ic ic-" + naam, role: label ? "img" : null, "aria-label": label || null, "aria-hidden": label ? null : "true" });
}
const DAGNAAM = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];
const weekdagVan = (d) => (d.getDay() + 6) % 7;
const WEEKDAGNAMEN = ["MAANDAG", "DINSDAG", "WOENSDAG", "DONDERDAG", "VRIJDAG"];
const datumTekst = (d, opties = { weekday: "long", day: "numeric", month: "long" }) => d.toLocaleDateString("nl-BE", opties);

function linkLabel(url) {
  try {
    const u = new URL(url);
    if (/docs\.google\.com|drive\.google\.com/.test(u.hostname)) return "Drive-bestand";
    if (/prowise/.test(u.hostname)) return "Prowise";
    if (/youtu/.test(u.hostname)) return "YouTube";
    return u.hostname.replace(/^www\./, "");
  } catch (e) { return "link"; }
}

function linkIcoon(url) {
  if (/docs\.google\.com\/document/.test(url)) return "document";
  if (/docs\.google\.com\/spreadsheets/.test(url)) return "grafiek";
  if (/docs\.google\.com\/presentation/.test(url)) return "presentatie";
  if (/docs\.google\.com\/forms/.test(url)) return "lijst";
  if (/drive\.google\.com\/drive\/.*folders/.test(url)) return "map";
  if (/drive\.google\.com/.test(url)) return "paperclip";
  if (/youtu/.test(url)) return "afspelen";
  if (/prowise/.test(url)) return "scherm";
  return "link";
}
function linkKnop(url, label) {
  return h("a", { class: "linkchip", href: url, target: "_blank", rel: "noopener", title: url },
    ic(linkIcoon(url)), h("span", {}, label));
}

// Tekst met opmaak (<b>, <i>, <u>) en klikbare links
function metOpmaak(md) {
  return B.opmaakStukken(md).map(st => {
    if (st.url) return linkKnop(st.url, st.tekst === st.url ? linkLabel(st.url) : st.tekst);
    let el = document.createTextNode(st.tekst);
    if (st.u) el = h("u", {}, el);
    if (st.i) el = h("em", {}, el);
    if (st.b) el = h("strong", {}, el);
    return el;
  });
}

// Tekst met klikbare links (als knopjes)
function metLinks(tekst) {
  const delen = [];
  const re = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|https?:\/\/[^\s)]+/g;
  let laatste = 0, m;
  while ((m = re.exec(tekst))) {
    if (m.index > laatste) delen.push(tekst.slice(laatste, m.index));
    const url = m[1] != null ? m[2] : m[0];
    delen.push(linkKnop(url, m[1] != null ? m[1] : linkLabel(url)));
    laatste = m.index + m[0].length;
  }
  if (laatste < tekst.length) delen.push(tekst.slice(laatste));
  return delen;
}

// ---------- Gegevens ----------
async function laadWeken() {
  const bestanden = await G.agendaBestanden(staat.inst.map.id);
  verseWeken.clear();
  const n = nu();
  staat.weken = bestanden
    .map(b => ({ bestand: b, maandag: W.weekUitNaam(b.name, n) }))
    .filter(w => w.maandag)
    .sort((a, b) => a.maandag - b.maandag || (a.bestand.mimeType === G.DOC_TYPE ? 1 : -1));
  // bij dubbele weken (Word + Google Docs) de Google Docs-versie houden
  staat.docWeken = staat.weken.filter((w, i, lijst) => !(lijst[i + 1] && lijst[i + 1].maandag.getTime() === w.maandag.getTime()));
  bouwWeken();
  staat.sjabloon = bestanden.find(b => /sjabloon/i.test(b.name) && b.mimeType === G.DOC_TYPE && b.mapId === staat.inst.map.id)
    || bestanden.find(b => /sjabloon/i.test(b.name) && b.mimeType === G.DOC_TYPE) || null;
}

// ---------- Kalender: vakantieweken en bijzondere dagen ----------
// Bewaard in je gegevensbestand op Drive (niet in je Google Doc, dat blijft onaangeroerd):
// { id: "kalender", vakantieweken: ["YYYY-MM-DD" (maandag)], dagen: { "YYYY-MM-DD": { soort: "vrij"|"speciaal", titel, deel: "dag"|"vm"|"nm" } } }
// Vrij = geen school (feestdag, studiedag): to-do's plannen kan de hele dag. Speciaal = op school, maar geen lessen
// (Sinterklaas, bosdag, schoolreis), de hele dag of enkel de voormiddag/namiddag. Een vakantieweek heeft geen document nodig.
function kalender() {
  const x = (D.data().instellingen || []).find(i => i.id === "kalender" && !i.verwijderd);
  return { vakantieweken: (x && x.vakantieweken) || [], dagen: (x && x.dagen) || {} };
}
function zetKalender(fn) {
  D.wijzig(g => {
    g.instellingen = g.instellingen || [];
    let x = g.instellingen.find(i => i.id === "kalender");
    if (!x) { x = { id: "kalender" }; g.instellingen.push(x); }
    x.vakantieweken = [...(x.vakantieweken || [])]; x.dagen = { ...(x.dagen || {}) };
    fn(x);
    x.gewijzigd = Date.now(); delete x.verwijderd;
  });
  bouwWeken();
}
const MIDDAG = 12 * 60;
// Wat is er bijzonder aan deze dag? null = een gewone dag
function bijzondereDag(datum) {
  if (!datum) return null;
  const k = kalender();
  if (k.vakantieweken.includes(W.isoDatum(W.maandagVan(datum))) && weekdagVan(datum) < 5) return { soort: "vakantie", titel: "Vakantie", deel: "dag" };
  const d = k.dagen[W.isoDatum(datum)] || (staat.docDagen && staat.docDagen.get(W.isoDatum(datum)));
  return d && d.soort !== "gewoon" ? { deel: "dag", ...d } : null;
}
const isVrijeDag = (b) => !!b && (b.soort === "vrij" || b.soort === "vakantie");
const deelTekst = (b) => b.deel === "vm" ? "voormiddag" : b.deel === "nm" ? "namiddag" : "";
// Vervalt dit uur door de bijzondere dag? (voormiddag = alles wat vóór 12 u. begint)
const vervalt = (b, rij) => !!b && (b.deel === "dag" || (rij.start != null && (b.deel === "vm" ? rij.start < MIDDAG : rij.start >= MIDDAG)));
// De dag zoals hij die dag echt is: zonder de uren die vervallen
function echteDag(dag, datum) {
  const b = bijzondereDag(datum);
  if (!b || !dag) return dag;
  return { ...dag, rijen: dag.rijen.filter(r => !vervalt(b, r)), bijzonder: b };
}
// Weken = de weekdocumenten + de vakantieweken (een vakantieweek gaat vóór een document van dezelfde week)
function bouwWeken() {
  const vak = new Set(kalender().vakantieweken);
  const weken = (staat.docWeken || []).filter(w => !vak.has(W.isoDatum(w.maandag)));
  for (const iso of vak) weken.push({ bestand: { id: "vakantie-" + iso, name: "Vakantieweek", vakantie: true }, maandag: W.vanIso(iso), vakantie: true });
  const huidig = staat.weekIndex != null && staat.weken ? staat.weken[staat.weekIndex] : null;
  staat.weken = weken.sort((a, b) => a.maandag - b.maandag);
  if (huidig) { const i = staat.weken.findIndex(w => w.maandag.getTime() === huidig.maandag.getTime()); staat.weekIndex = i >= 0 ? i : null; }
}

// ---------- Om de week: zwemmen (½ P) en poetsen ----------
// Vakantieweken tellen niet mee in het ritme. Een vakantieweek = aangeduid als vakantieweek (+ Nieuwe week),
// een week met vijf vrije dagen, of een week zonder weekdocument tussen het eerste en het laatste weekdocument.
let vakantieGeheugen = null;
function isVakantieweek(maandag) {
  const iso = W.isoDatum(W.maandagVan(maandag));
  const k = kalender();
  if (k.vakantieweken.includes(iso)) return true;
  const ma = W.vanIso(iso);
  if ([0, 1, 2, 3, 4].every(i => { const d = k.dagen[W.isoDatum(W.plusDagen(ma, i))]; return d && d.soort === "vrij"; })) return true;
  const docs = staat.docWeken || [];
  if (!vakantieGeheugen || vakantieGeheugen.docs !== docs) {
    const isos = docs.filter(w => w.maandag && w.dag == null).map(w => W.isoDatum(w.maandag)).sort();
    vakantieGeheugen = { docs, set: new Set(isos), eerste: isos[0], laatste: isos[isos.length - 1] };
  }
  const g = vakantieGeheugen;
  return !g.set.has(iso) && !!g.eerste && iso > g.eerste && iso < g.laatste;
}
const isZwemweek = (datum) => W.isZwemweek(staat.inst.zwemweek, datum, isVakantieweek);
// Is dit het gekozen poetsuur (ongeacht de week)? Een permanentie-uur (P / ½ P) of een vrij uur (LO).
// staat.inst.poets = { dag: 0–4, start: minuten, begin: iso }
const isPoetsRij = (rij, datum = rij && rij.datum) => { const p = staat.inst.poets;
  return !!(p && rij && (rij.soort === "perm" || rij.soort === "vrij") && datum && rij.start === p.start && weekdagVan(datum) === p.dag); };
// Het gekozen poetsuur in een week waarin de poetsvrouw komt
function isPoetsuur(rij, datum = rij && rij.datum) {
  const p = staat.inst.poets;
  if (!p || !p.begin || !isPoetsRij(rij, datum)) return false;
  return W.isWisselweek(p.begin, datum, isVakantieweek) === true;
}

// ---------- Sluimerstand ----------
// Is je Google-sleutel verlopen, dan opent Coffee! meteen met de laatst geladen gegevens van deze en volgende week
// (enkel op dit toestel, gewist bij afmelden). Je eerste klik vernieuwt de verbinding op de achtergrond.
const SLUIMER = "coffee_sluimer";
function sluimerLezen() { try { return JSON.parse(localStorage.getItem(SLUIMER) || "null"); } catch (e) { return null; } }
function sluimerBewaren(week, dagen) {
  const huidig = W.weekVoorDatum(staat.weken, nu());
  const i = staat.weken.indexOf(huidig);
  const relevant = new Set([staat.weken[i], staat.weken[i + 1]].filter(Boolean).map(w => w.bestand.id));
  if (!relevant.has(week.bestand.id)) return;
  const oud = sluimerLezen() || {};
  const bewaard = {};
  for (const [id, d] of Object.entries(oud.dagen || {})) if (relevant.has(id)) bewaard[id] = d;
  bewaard[week.bestand.id] = JSON.parse(JSON.stringify(dagen, (k, v) => (k === "week" || k === "idemVan") ? undefined : v));
  const uit = { gebruiker: staat.gebruiker, weken: (staat.docWeken || staat.weken).map(w => ({ bestand: w.bestand, maandag: W.isoDatum(w.maandag) })), sjabloon: staat.sjabloon, dagen: bewaard };
  try { localStorage.setItem(SLUIMER, JSON.stringify(uit)); } catch (e) { /* vol: dan zonder sluimerstand */ }
}
function sluimerStart() {
  const sl = sluimerLezen();
  if (!sl || !sl.gebruiker || !sl.weken) return false;
  staat.gebruiker = sl.gebruiker;
  staat.docWeken = sl.weken.filter(w => !w.bestand.vakantie).map(w => ({ bestand: w.bestand, maandag: W.vanIso(w.maandag) }));
  staat.weken = staat.docWeken;
  staat.sjabloon = sl.sjabloon || null;
  for (const w of staat.docWeken) {
    const dagen = sl.dagen && sl.dagen[w.bestand.id];
    if (dagen) staat.cache.set(w.bestand.id, Promise.resolve(annoteer(w, dagen)));
  }
  staat.slaapt = true;
  return true;
}
// ---------- Weekgeheugen (sneller zoeken) ----------
// Elke ingelezen week wordt op dit toestel onthouden (IndexedDB), samen met het tijdstip van de laatste wijziging in Drive.
// Zoeken en het GWP halen een week daarna enkel opnieuw bij Google als het document intussen gewijzigd is.
// Enkel voor weken die al voorbij zijn: deze en volgende weken worden altijd vers gelezen. Gewist bij afmelden.
// Verandert wat de parser teruggeeft? Verhoog dan WEEKGEHEUGEN_VERSIE, anders blijven oude uitlezingen staan.
const WEEKGEHEUGEN = "coffee-weken", WEEKGEHEUGEN_VERSIE = 1;
let weekDb = null;
function weekGeheugen() {
  if (!weekDb) weekDb = new Promise((ok, nee) => {
    if (!window.indexedDB) return nee(new Error("geen IndexedDB"));
    const r = indexedDB.open(WEEKGEHEUGEN, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("weken");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => nee(r.error);
  }).catch(e => { console.warn("Weekgeheugen niet beschikbaar", e); return null; });
  return weekDb;
}
async function weekUitGeheugen(bestand) {
  const db = await weekGeheugen();
  if (!db) return null;
  return new Promise(ok => {
    try {
      const r = db.transaction("weken").objectStore("weken").get(bestand.id);
      r.onsuccess = () => { const x = r.result; ok(x && x.v === WEEKGEHEUGEN_VERSIE && x.mt === bestand.modifiedTime ? x.dagen : null); };
      r.onerror = () => ok(null);
    } catch (e) { ok(null); }
  });
}
async function weekInGeheugen(bestand, dagen) {
  if (!bestand.modifiedTime) return;
  let schoon;
  try { schoon = JSON.parse(JSON.stringify(dagen, (k, v) => (k === "week" || k === "idemVan" || k === "plaats" || k === "datum") ? undefined : v)); }
  catch (e) { return; }
  const db = await weekGeheugen();
  if (!db) return;
  try {
    db.transaction("weken", "readwrite").objectStore("weken").put({ v: WEEKGEHEUGEN_VERSIE, mt: bestand.modifiedTime, dagen: schoon }, bestand.id);
  } catch (e) { /* niet erg: dan gewoon opnieuw laden */ }
}
// Na een wijziging in het Doc: niet meer uit het weekgeheugen halen tot de lijst van Drive vernieuwd is
const verseWeken = new Set();
function vergeetWeek(id) { staat.cache.delete(id); verseWeken.add(id); }
async function wisWeekGeheugen() {
  try { const db = await weekGeheugen(); if (db) db.close(); } catch (e) { /* niets */ }
  await new Promise(ok => { try { const r = indexedDB.deleteDatabase(WEEKGEHEUGEN); r.onsuccess = r.onerror = r.onblocked = () => ok(); } catch (e) { ok(); } });
}
// Een week die al voorbij is (vóór de vorige maandag) mag uit het weekgeheugen komen
const uitGeheugenMag = (week) => !verseWeken.has(week.bestand.id) && week.bestand.modifiedTime &&
  week.maandag < W.plusDagen(W.maandagVan(nu()), -7);

// Na het vernieuwen van de sleutel: alles opnieuw ophalen
async function wakker() {
  if (!staat.slaapt) return;
  staat.slaapt = false;
  staat.cache.clear(); staat.extraWeken = null;
  try { await D.laad(); if (staat.inst.map) await laadWeken(); } catch (e) { console.warn(e); }
  toon();
}
// "WOENSDAG 2 DECEMBER" + "- pedagogische studiedag" in het Doc = een vrije dag (ook zonder dat je hem in Coffee! zette)
function registreerDocDagen(week, dagen) {
  staat.docDagen = staat.docDagen || new Map();
  for (const d of dagen) {
    if (d.weekdag < 0 || d.weekdag > 4) continue;
    const iso = W.isoDatum(W.plusDagen(week.maandag, d.weekdag));
    if (d.titelExtra) staat.docDagen.set(iso, { soort: "vrij", titel: hoofdletter(d.titelExtra), deel: "dag", uitDoc: true });
    else staat.docDagen.delete(iso);
  }
}
function annoteer(week, dagen) {
  registreerDocDagen(week, dagen);
  dagen.forEach((d, i) => d.rijen.forEach((r, j) => { r.plaats = { dagIndex: i, rijIndex: j }; r.week = week; r.dagTitel = d.titel;
    r.datum = d.weekdag >= 0 ? W.plusDagen(week.maandag, d.weekdag) : null; }));
  return dagen;
}

function dagenVan(week) {
  if (!week) return Promise.resolve([]);
  if (week.vakantie) {
    if (!staat.cache.has(week.bestand.id)) staat.cache.set(week.bestand.id, Promise.resolve(WEEKDAGNAMEN.map((n, i) => {
      const d = W.plusDagen(week.maandag, i);
      return { titel: n + " " + d.getDate() + " " + d.toLocaleDateString("nl-BE", { month: "long" }).toUpperCase(), weekdag: i, rijen: [] };
    })));
    return staat.cache.get(week.bestand.id);
  }
  if (!staat.cache.has(week.bestand.id)) {
    const p = (uitGeheugenMag(week) ? weekUitGeheugen(week.bestand) : Promise.resolve(null))
      .then(bewaard => bewaard ? { dagen: bewaard, uitGeheugen: true } : G.leesWeekBestand(week.bestand).then(dagen => ({ dagen })))
      .then(({ dagen, uitGeheugen }) => {
        if (!uitGeheugen) weekInGeheugen(week.bestand, dagen);
        // dagdocument van een extra map: alles in dit document hoort bij die ene dag
        if (week.dag != null) {
          const titel = W.plusDagen(week.maandag, week.dag).toLocaleDateString("nl-BE", { weekday: "long", day: "numeric", month: "long" }).toUpperCase();
          if (dagen.length > 1) dagen = [{ ...dagen[0], rijen: dagen.flatMap(d => d.rijen) }];
          for (const d of dagen) { d.weekdag = week.dag; if (d.titel.startsWith("(")) d.titel = titel; }
        }
        try { sluimerBewaren(week, dagen); } catch (e) { /* niet erg */ }
        registreerDocDagen(week, dagen);
        dagen.forEach((d, i) => d.rijen.forEach((r, j) => { r.plaats = { dagIndex: i, rijIndex: j }; r.week = week; r.dagTitel = d.titel;
          r.datum = d.weekdag >= 0 ? W.plusDagen(week.maandag, d.weekdag) : null; }));
        return dagen;
      })
      .catch(e => { staat.cache.delete(week.bestand.id); throw e; });
    staat.cache.set(week.bestand.id, p);
  }
  return staat.cache.get(week.bestand.id);
}

// Alle lessen van de gegeven weken, met datum, chronologisch
async function lessenUit(weken) {
  const uit = [];
  const resultaten = await Promise.allSettled(weken.map(dagenVan));
  resultaten.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    for (const dag of r.value) {
      if (dag.weekdag < 0) continue;
      const datum = W.plusDagen(weken[i].maandag, dag.weekdag);
      const b = bijzondereDag(datum);
      for (const rij of dag.rijen) if (rij.soort === "les" && !vervalt(b, rij)) uit.push({ datum, rij, week: weken[i] });
    }
  });
  return uit.sort((a, b) => a.datum - b.datum || (a.rij.start || 0) - (b.rij.start || 0));
}

function wekenRond(week, terug) {
  const i = staat.weken.indexOf(week);
  return i < 0 ? [] : staat.weken.slice(Math.max(0, i - terug), i + 1);
}

// ---------- Weergave: onderdelen ----------
// Elk vak krijgt een eigen koffietint (enkel in de agenda), zodat je de week sneller scant. De letters blijven altijd staan.
const VAKTINTEN = { t: 1, funct: 1, w: 2, funcw: 2, wo: 3, sova: 4, go: 5, proj: 5, crea: 6, lo: 0, p: 0 };
function vakTint(vak) {
  const s = W.vakSleutel(vak);
  if (s in VAKTINTEN) return VAKTINTEN[s];
  let x = 0; for (const c of s) x = (x * 31 + c.charCodeAt(0)) | 0;
  return 1 + Math.abs(x) % 6;
}
function vakLabel(vak) {
  if (!vak) return h("span", { class: "vak open" }, "+");
  const tint = vakTint(vak);
  return h("span", { class: "vak" + (tint ? " tint-" + tint : "") }, vak);
}

// Afkortingen voluit in zinnen (WO, SOVA, CREA en LO blijven afgekort)
const VAKNAMEN = { t: "taal", funct: "functionele taal", funcw: "functionele wiskunde", go: "godsdienst",
                   p: "permanentie", proj: "project", w: "wiskunde" };
function vakVoluit(vak) { return VAKNAMEN[W.vakSleutel(vak)] || vak; }

// Label vooraan een rij: vak, P / ½ P, LO of niets
function rijLabel(rij) {
  if (rij.soort === "les") return vakLabel(rij.vak);
  if (rij.soort === "perm") return isPoetsuur(rij)
    ? h("span", { class: "vak perm poets", title: "Deze week komt de poetsvrouw tijdens dit uur" }, ic("bezem", "Poetsvrouw komt"), rij.halfP ? "½ P" : "P")
    : h("span", { class: "vak perm" }, rij.halfP ? "½ P" : "P");
  if (rij.soort === "vrij") {
    const label = vakLabel("LO");
    if (isPoetsuur(rij)) { label.classList.add("poets"); label.title = "Deze week komt de poetsvrouw tijdens dit uur"; label.prepend(ic("bezem", "Poetsvrouw komt")); }
    return label;
  }
  return h("span", { class: "vak leeg" }, "");
}
const rijKlasse = (rij) => rij.soort + (rij.bewaking ? " bewaking" : "") + rijTint(rij);
// koffietint / regenboogkleur van het vak (enkel lessen); gebruikt door de opmaak
function rijTint(rij) { if (rij.soort !== "les" || !rij.vak) return ""; const t = vakTint(rij.vak); return t ? " tint-" + t : ""; }
const duurStijl = (rij) => rij.start != null && rij.eind != null ? "--duur:" + Math.max(10, rij.eind - rij.start) : null;

function chips(rij) {
  return h("div", { class: "chips" },
    rij.groen.map(t => h("span", { class: "chip groen", title: "Therapie / afwezig" }, "● " + t.replace(/^\(|\)$/g, ""))),
    rij.rood.map(t => h("span", { class: "chip rood" }, h("span", { class: "stip rood", "aria-hidden": "true" }, "!"), t)),
    eigenVoorRij(rij).map(x => h("button", { type: "button", class: "chip rood eigen", title: "Je herinnering uit Coffee! (klik om aan te passen)",
      onclick: (e) => { e.stopPropagation(); openHerinneringVenster(x); } }, ic("bel"), x.tekst))
  );
}

function regelsWeergave(rij) {
  const wrap = h("div", { class: "regels" });
  const gekleurd = rij.groen.concat(rij.rood).filter(Boolean);
  for (const r of rij.regels || []) {
    let t = (r.md != null ? r.md : r.tekst).replace(/\s+/g, " ").trim();
    if (/^Lesonderwerp:/i.test(t)) continue;                  // staat al in de titel
    // therapie en herinneringen staan al als label bovenaan: niet herhalen
    let rest = t;
    for (const g of gekleurd) rest = rest.replace(g, "");
    if (rest !== t) {
      if (!rest.replace(/[\s\-–:,.()!]/g, "")) continue;
      t = rest.replace(/[\s\-–:,]+$/, "").trim();
    }
    if (!t) { wrap.appendChild(h("div", { class: "witruimte" })); continue; }
    const kleur = "";
    const kop = t.match(/^(Doelen|Verloop):\s*(.*)$/i);
    if (kop) { wrap.appendChild(h("div", { class: "kop" + kleur }, h("strong", {}, kop[1] + ":"), " ", ...metLinks(kop[2]))); continue; }
    if (/^(Inl|Kern|Slot)\b\.?$/i.test(t)) { wrap.appendChild(h("div", { class: "fase" }, t)); continue; }
    // met opmaak (vet, cursief, onderlijnd) als de regel niet ingekort werd
    const ongewijzigd = t === (r.md != null ? r.md : r.tekst).replace(/\s+/g, " ").trim();
    const inhoud = r.mdOpmaak && ongewijzigd ? metOpmaak(r.mdOpmaak.replace(/\s+/g, " ").trim()) : metLinks(t);
    if (r.niveau >= 0) {
      wrap.appendChild(h("div", { class: "punt" + kleur, style: "--niveau:" + r.niveau }, ...inhoud));
    } else {
      wrap.appendChild(h("div", { class: "tekst" + kleur }, ...inhoud));
    }
  }
  return wrap;
}

function materiaalWeergave(rij) {
  const items = rij.materiaal.filter(m => m && m !== "•");
  const losseLinks = rij.links.filter(l => !items.some(m => m.includes(l)));
  if (!items.length && !losseLinks.length) return null;
  return h("div", { class: "materiaal" },
    h("h4", {}, ic("rugzak"), "Materiaal"),
    items.length ? h("ul", {}, items.map(m => h("li", {}, h("span", { class: "mat-inhoud" }, ...metLinks(m))))) : null,
    losseLinks.length ? h("div", { class: "knoppen" },
      losseLinks.map(l => linkKnop(l, linkLabel(l)))) : null
  );
}

// IDEM-les: toon de inhoud van de vorige les van hetzelfde vak (zonder de gekleurde regels van die dag)
function weergaveRij(rij) {
  const bron = rij.idem && rij.idemVan;
  if (!bron) return rij;
  return {
    ...rij,
    onderwerp: bron.rij.onderwerp,
    doelen: bron.rij.doelen,
    regels: bron.rij.regels.filter(r => !r.kleur),
    materiaal: rij.materiaalIdem ? bron.rij.materiaal : rij.materiaal,
    links: [...new Set(rij.materiaalIdem ? bron.rij.links : rij.links.concat(bron.rij.links))]
  };
}

function lesTitel(rij) {
  const t = weergaveRij(rij);
  return t.onderwerp ? t.onderwerp + (rij.idem && rij.idemVan ? " (idem)" : "") : "Nog in te vullen";
}

function lesKaart(rij, opties = {}) {
  const kanBewerken = !opties.voorbeeld && !opties.geenBewerkKnop && rij.bron && rij.week && rij.week.bestand.mimeType === G.DOC_TYPE;
  const t = opties.voorbeeld ? rij : weergaveRij(rij);
  const idemChip = !opties.voorbeeld && rij.idem
    ? h("span", { class: "chip idem" }, rij.idemVan
        ? "↺ IDEM, zoals " + datumTekst(rij.idemVan.datum, { weekday: "short", day: "numeric", month: "short" })
        : "↺ IDEM, vorige les niet gevonden")
    : null;
  return h("article", { class: "kaart les" + (opties.groot ? " groot" : "") + rijTint(rij) },
    h("header", {},
      h("div", { class: "tijd" }, rij.uur),
      vakLabel(rij.vak),
      h("h3", { class: t.onderwerp ? "" : "open" }, t.onderwerp || "Nog in te vullen"),
      kanBewerken ? h("button", { class: "knop klein secundair bewerk", onclick: (e) => { e.stopPropagation(); openBewerker(rij); } }, ic("potlood"), "Bewerken") : null
    ),
    h("div", { class: "chips" }, idemChip, chips(t).childNodes.length ? [...chips(t).childNodes] : null, opties.voorbeeld ? null : toetsKnop(rij)),
    h("div", { class: "lesinhoud" }, regelsWeergave(t), materiaalWeergave(t))
  );
}

// IDEM-lessen koppelen aan de vorige les van hetzelfde vak
async function koppelIdem(week) {
  if (!week) return;
  const lessen = await lessenUit(wekenRond(week, 4));
  for (const l of lessen) {
    if (l.rij.idem && !l.rij.idemVan) { const v = W.vorigeLes(lessen, l); if (v) l.rij.idemVan = v; }
  }
}

// Komt de poetsvrouw deze week tijdens dit uur? Dan zorg je op voorhand dat alles proper en opgeruimd is.
function poetsTekst(rij, datum) {
  return isPoetsuur(rij, datum)
    ? h("p", { class: "nadruk" }, ic("bezem"), "Deze week komt de poetsvrouw tijdens dit uur. Zorg op voorhand dat alles proper en opgeruimd is.")
    : h("p", { class: "klein" }, "Deze week komt de poetsvrouw niet.");
}
function blokKaart(rij, datum, opties = {}) {
  let extra = null;
  if (rij.soort === "vrij") {
    extra = h("div", {}, h("p", { class: "nadruk" }, "Je bent vrij en hoeft niet op school te zijn."),
        isPoetsRij(rij, datum) ? poetsTekst(rij, datum) : null,
        todoBlok({ datum: W.isoDatum(datum), start: rij.start, eind: rij.eind, soort: "vrij", titel: "LO (vrij)" }));
  } else if (rij.soort === "perm") {
    let zwem = null;
    if (rij.halfP) {
      const z = isZwemweek(datum);
      zwem = z === null
        ? h("p", { class: "klein" }, "½ P: stel bij Instellingen in welke week je meegaat zwemmen.")
        : h("p", { class: "nadruk" }, z ? [ic("golven"), "Deze week ga je mee zwemmen."] : [ic("koffie"), "Deze week heb je permanentie."]);
    }
    const poets = isPoetsRij(rij, datum) ? poetsTekst(rij, datum) : null;
    const echtePerm = !rij.halfP || isZwemweek(datum) === false;
    extra = h("div", {}, zwem, poets,
      echtePerm ? todoBlok({ datum: W.isoDatum(datum), start: rij.start, eind: rij.eind, soort: "perm", titel: rij.titel }) : null);
  }
  return h("article", { class: "kaart blok " + rijKlasse(rij) + (opties.groot ? " groot" : "") },
    h("header", {},
      h("div", { class: "tijd" }, rij.uur),
      rij.soort === "blok" ? null : rijLabel(rij),
      h("h3", {}, rij.soort === "vrij" ? "Vrij" : rij.titel)
    ),
    chips(rij),
    rij.regels.length ? regelsWeergave(rij) : null,
    extra
  );
}

const hoofdletter = (t) => t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
// Een les of blok groot bekijken (alleen lezen), met een knop om te bewerken.
// reeks = de uren in volgorde (bv. de hele week): dan kun je met de pijltjes (of ← →) naar de vorige/volgende les.
function openLesVenster(rij, datum, reeks) {
  reeks = reeks || [];
  const sluit = () => { venster.sluit(); document.removeEventListener("keydown", opToets); };
  const naast = (stap) => {
    const i = reeks.findIndex(x => x.rij === rij);
    if (i < 0) return null;
    for (let j = i + stap; j >= 0 && j < reeks.length; j += stap) if (reeks[j].rij.soort === "les") return reeks[j];
    return null;
  };
  const ga = (x) => {
    if (!x) return;
    const richting = reeks.indexOf(x) > reeks.findIndex(y => y.rij === rij) ? 1 : -1;
    rij = x.rij; datum = x.datum; teken();
    schuifIn(vak.querySelector(".venster-kop + *"), 24 * richting, 0, 200);
  };
  const opToets = (e) => {
    if (document.querySelectorAll(".venster").length !== 1) return;
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || "")) {
      const x = naast(e.key === "ArrowLeft" ? -1 : 1);
      if (x) { e.preventDefault(); ga(x); }
    }
  };
  document.addEventListener("keydown", opToets);
  const pijlKnop = (x, stap) => {
    const wat = stap < 0 ? "Vorige les" : "Volgende les";
    const uitleg = x ? wat + ": " + (vakVoluit(x.rij.vak) || "les") + ", " + datumTekst(x.datum, { weekday: "short", day: "numeric", month: "short" }) + " " + W.tijdTekst(x.rij.start) : "Geen " + wat.toLowerCase();
    return h("button", { type: "button", class: "knop secundair pijl", disabled: !x, title: uitleg, "aria-label": uitleg, onclick: () => ga(x) }, stap < 0 ? "←" : "→");
  };
  const inhoudVoor = () => {
    const kanBewerken = rij.soort === "les" && rij.bron && rij.week && !rij.week.extra && rij.week.bestand.mimeType === G.DOC_TYPE;
    const kaart = rijKaart(rij, datum, { groot: true, geenBewerkKnop: true });
    if (rij.week && rij.week.extra) kaart.prepend(h("p", { class: "klein extra-bron" }, ic("map"), "Uit " + rij.week.extra + " (enkel om te zoeken)"));
    const nt = lesNotities(rij, datum);
    const inhoud = kaart.querySelector(".lesinhoud");
    if (nt && inhoud) inhoud.before(nt);
    const dagNaam = datumTekst(datum, { weekday: "long", day: "numeric", month: "long", year: ander(datum) ? "numeric" : undefined });
    const metPijlen = reeks.some(x => x.rij.soort === "les" && x.rij !== rij);
    const deRij = rij;
    return [
      h("header", { class: "venster-kop" },
        h("div", {}, h("h2", {}, rij.soort === "les" ? hoofdletter(vakVoluit(rij.vak)) || "Les" : rij.soort === "vrij" ? "Vrij" : rij.titel),
          h("div", { class: "klein" }, dagNaam.charAt(0).toUpperCase() + dagNaam.slice(1) + ", " + rij.uur)),
        h("div", { class: "knoppen" },
          metPijlen ? h("div", { class: "les-pijlen" }, pijlKnop(naast(-1), -1), pijlKnop(naast(1), 1)) : null,
          rij.start != null && datum && rij.soort !== "blok" ? h("button", { class: "knop secundair", title: "Herinnering zetten bij dit lesuur",
            "aria-label": "Herinnering", onclick: () => openHerinneringVenster(null, { les: { ...deRij, datum } }) }, ic("bel"), h("span", { class: "tekst-pc" }, "Herinnering")) : null,
          h("button", { class: "knop secundair", "aria-label": "Sluiten", onclick: sluit }, h("span", { class: "tekst-gsm", "aria-hidden": "true" }, "✕"), h("span", { class: "tekst-pc" }, "Sluiten")),
          kanBewerken ? h("button", { class: "knop bewerk-knop", onclick: () => { sluit(); openBewerker(deRij); } }, ic("potlood"), "Bewerken") : null)),
      kaart
    ];
  };
  const venster = sluitbaarVenster(inhoudVoor(), { lezen: true });
  const vak = venster.element.querySelector(".venster-inhoud");
  const focusKnop = () => { const k = venster.element.querySelector(".venster-kop .bewerk-knop") || venster.element.querySelector(".venster-kop .knop:not(.pijl)"); if (k) k.focus(); };
  function teken() {
    const actief = document.activeElement && document.activeElement.classList.contains("pijl") ? document.activeElement.textContent : null;
    vak.replaceChildren(...inhoudVoor());
    vak.scrollTop = 0; venster.element.scrollTop = 0;
    // de focus blijft op hetzelfde pijltje (zo kun je blijven klikken of Enter drukken)
    const pijl = actief && [...vak.querySelectorAll(".les-pijlen .pijl")].find(k => k.textContent === actief && !k.disabled);
    if (pijl) pijl.focus(); else focusKnop();
  }
  venster.element.terug = sluit;
  setTimeout(focusKnop, 0);
  // herinnering gezet of aangepast (of ongedaan gemaakt): meteen tonen
  let vorigeRood = roodVan(rij).join("|");
  const stop = D.opWijziging(() => {
    if (!venster.element.isConnected) { stop(); return; }
    const r = roodVan(rij).join("|");
    if (r !== vorigeRood) { vorigeRood = r; teken(); }
  });
}

function rijKaart(rij, datum, opties) { return rij.soort === "les" ? lesKaart(rij, opties) : blokKaart(rij, datum, opties); }

function dagLijst(dag, datum, nuMin, opties = {}) {
  const lijst = h("div", { class: "daglijst" });
  if (opties.reeks) for (const rij of dag.rijen) opties.reeks.push({ rij, datum });
  for (const rij of dag.rijen) {
    const bezig = nuMin != null && rij.start != null && nuMin >= rij.start && nuMin < rij.eind;
    const voorbij = nuMin != null && rij.eind != null && nuMin >= rij.eind;
    const titel = rij.soort === "les" ? lesTitel(rij) : rij.soort === "vrij" ? "Vrij" : rij.titel;
    if (opties.compact) {
      // weekoverzicht: een klik opent de les groot in een venster
      lijst.appendChild(h("button", { type: "button", class: "rij compact " + rijKlasse(rij) + (bezig ? " bezig" : "") + (voorbij ? " voorbij" : ""),
        onclick: () => openLesVenster(rij, datum, opties.reeks) },
        h("span", { class: "tijd" }, W.tijdTekst(rij.start)),
        rijLabel(rij),
        // geen bolletjes voor therapie of uitroeptekens in het weekoverzicht (rustiger); ze staan in het leesvenster
        h("span", { class: "titel" + (rij.soort === "les" && !weergaveRij(rij).onderwerp ? " open" : "") }, titel)));
      continue;
    }
    const det = h("details", { class: "rij " + rijKlasse(rij) + (bezig ? " bezig" : "") + (voorbij ? " voorbij" : "") },
      h("summary", {},
        h("span", { class: "tijd" }, W.tijdTekst(rij.start)),
        rijLabel(rij),
        h("span", { class: "titel" }, titel),
        rij.groen.length ? h("span", { class: "stip groen", title: rij.groen.join(", "), "aria-label": "Therapie of afwezig: " + rij.groen.join(", ") }, "●") : null,
        roodVan(rij).length ? h("span", { class: "stip rood", title: roodVan(rij).join(", "), "aria-label": "Herinnering: " + roodVan(rij).join(", ") }, "!") : null
      ),
      rijKaart(rij, datum)
    );
    lijst.appendChild(det);
  }
  return lijst;
}

function grootMetNotitie(rij, datum) {
  const kaart = rijKaart(rij, datum, { groot: true });
  const nt = lesNotities(rij, datum);
  const inhoud = kaart.querySelector(".lesinhoud");
  if (nt && inhoud) inhoud.before(nt);
  return kaart;
}

// ---------- Weergave: Nu ----------
async function toonNu(doel) {
  const n = nu();
  const week = W.weekVoorDatum(staat.weken, n);
  const kop = h("div", { class: "nu-kop" },
    h("h2", {}, datumTekst(n)),
    h("div", { class: "klok" }, W.tijdTekst(W.minutenVan(n)))
  );
  doel.replaceChildren(kop);

  if (!week) {
    doel.appendChild(h("div", { class: "kaart" },
      h("h3", {}, "Geen weekdocument voor deze week"),
      h("p", {}, "Ik vond geen document \"Week …\" voor de week van " + datumTekst(W.maandagVan(n), { day: "numeric", month: "long" }) + " in je agendamap."),
      volgendeSchooldagKnop(n)));
    doel.appendChild(herinneringKaart(null, n)); await afsprakenErbij(doel, n); doel.appendChild(deadlineKaart());
    if (weekdagVan(n) >= 5) { doel.appendChild(todoVandaagKaart()); doel.appendChild(vrijeTijdKaart(n, "Weekend")); }
    return;
  }

  doel.appendChild(h("p", { class: "laden" }, "Je agenda wordt geladen…"));
  const dagen = await dagenVan(week);
  await koppelIdem(week);
  doel.querySelector(".laden").remove();
  const bijzonder = bijzondereDag(n);
  const dag = echteDag(dagen.find(d => d.weekdag === weekdagVan(n)), n);
  const nuMin = W.minutenVan(n);
  // vakantie of vrije dag: geen lessen, wel to-do's
  if (isVrijeDag(bijzonder)) {
    doel.appendChild(herinneringKaart(null, n)); await afsprakenErbij(doel, n); doel.appendChild(deadlineKaart());
    doel.appendChild(todoVandaagKaart());
    doel.appendChild(vrijeTijdKaart(n, bijzonder.titel, bijzonder.soort === "vakantie" ? "zon" : "zetel"));
    await toonVolgendeSchooldag(doel, n);
    return;
  }
  // speciale dag (hele dag): een tegel en je to-do's
  if (bijzonder && bijzonder.deel === "dag") {
    doel.appendChild(h("div", { class: "kaart dag-bijzonder" }, h("h3", {}, ic("ster"), bijzonder.titel), h("p", { class: "klein" }, "Vandaag geen lessen.")));
    doel.appendChild(herinneringKaart(null, n)); await afsprakenErbij(doel, n); doel.appendChild(deadlineKaart());
    doel.appendChild(todoVandaagKaart());
    await toonVolgendeSchooldag(doel, n);
    return;
  }

  if (!dag || !dag.rijen.length) {
    doel.appendChild(herinneringKaart(dag, n)); await afsprakenErbij(doel, n); doel.appendChild(deadlineKaart());
    doel.appendChild(todoVandaagKaart());
    doel.appendChild(vrijeTijdKaart(n, weekdagVan(n) >= 5 ? "Weekend" : "Geen lessen vandaag"));
    await toonVolgendeSchooldag(doel, n);
    return;
  }

  const { huidig, volgende } = W.huidigBlok(dag, nuMin);
  const eerste = dag.rijen.find(r => r.start != null);
  const laatste = [...dag.rijen].reverse().find(r => r.eind != null);

  // Indeling: op pc links de les, rechts de dag als tijdlijn + to-do's; op gsm alles onder elkaar
  const links = h("div", { class: "nu-links" }), rechts = h("aside", { class: "nu-rechts", "aria-label": "Je dag" });
  doel.appendChild(h("div", { class: "nu-raster" }, links, rechts));

  // speciale voormiddag of namiddag
  if (bijzonder) links.appendChild(h("div", { class: "kaart dag-bijzonder" }, h("h3", {}, ic("ster"), bijzonder.titel,
    h("span", { class: "klein" }, " · " + deelTekst(bijzonder))), h("p", { class: "klein" }, "De lessen van de " + deelTekst(bijzonder) + " vallen weg.")));
  // herinneringen van vandaag (uit je agenda en je eigen), afspraken uit Google Agenda en deadlines die naderen
  links.appendChild(herinneringKaart(dag, n));
  const afspraken = await laadAfspraken();
  const ak0 = afsprakenKaart(afspraken, n); if (ak0) links.appendChild(ak0);
  links.appendChild(deadlineKaart());

  const eersteLes = dag.rijen.find(r => r.soort === "les" && r.start != null);
  const landing = landingVoorDag(dag, n);
  if (landing && nuMin < landing.eind) {
    const bezig = nuMin >= landing.start;
    links.appendChild(h("div", { class: "kaart landing" },
      h("h4", {}, ic("zonsopgang"), "Zachte landing " + (bezig ? "· nog " + (landing.eind - nuMin) + " min" : W.tijdTekst(landing.start) + "–" + W.tijdTekst(landing.eind)) + (landing.wie ? " · " + landing.wie : "")),
      todoBlok(landing)));
  }
  if (eersteLes && nuMin < eersteLes.start) { const ak = afdrukKaart(dag, n); if (ak) links.appendChild(ak); }
  const tv = todoVandaagKaart();
  tv.classList.add("nu-todo");
  rechts.appendChild(tv);
  rechts.appendChild(h("section", { class: "kaart nu-tijdlijn" }, h("h3", {}, "Vandaag"), dagTijdlijn(dag, n, nuMin, afsprakenOp(afspraken, W.isoDatum(n))),
    h("p", { class: "klein" }, h("a", { href: week.bestand.webViewLink || "#", target: "_blank", rel: "noopener" }, "Weekagenda openen in Google Docs ↗"))));
  const hoofd = h("section", { class: "hoofd" });
  links.appendChild(hoofd);

  if (huidig) {
    hoofd.appendChild(h("div", { class: "label-boven" }, "Nu bezig, nog " + (huidig.eind - nuMin) + " min"));
    const kaart = rijKaart(huidig, n, { groot: true });
    // voortgangsbalk: hoe ver het lesuur al gevorderd is
    const procent = Math.max(0, Math.min(100, Math.round((nuMin - huidig.start) / Math.max(1, huidig.eind - huidig.start) * 100)));
    const kop = kaart.querySelector("header");
    if (kop) kop.after(h("div", { class: "voortgang", role: "progressbar", "aria-valuenow": procent, "aria-valuemin": 0, "aria-valuemax": 100,
      "aria-label": "Verloop van dit lesuur" }, h("span", { style: "width:" + procent + "%" })));
    const notities = lesNotities(huidig, n, { invoer: true });
    if (notities) kaart.querySelector(".lesinhoud").before(notities);
    hoofd.appendChild(kaart);
    if (huidig.soort === "les" && !huidig.idem) {
      const vorigeVak = h("div", { class: "vorige" }, h("p", { class: "klein" }, "Vorige les zoeken…"));
      hoofd.appendChild(vorigeVak);
      toonVorigeLes(vorigeVak, week, { datum: W.middernacht(n), rij: huidig });
    }
    // speeltijd of middagpauze: de volgende les al groot tonen
    if (huidig.soort === "blok" && volgende) {
      hoofd.appendChild(h("div", { class: "label-boven" }, "Hierna om " + W.tijdTekst(volgende.start)));
      hoofd.appendChild(grootMetNotitie(volgende, n));
      if (volgende.soort === "les" && !volgende.idem) {
        const vorigeVak = h("div", { class: "vorige" });
        hoofd.appendChild(vorigeVak);
        toonVorigeLes(vorigeVak, week, { datum: W.middernacht(n), rij: volgende });
      }
    }
  } else if (eerste && nuMin < eerste.start) {
    hoofd.appendChild(h("div", { class: "label-boven" }, "Straks om " + W.tijdTekst(eerste.start)));
    hoofd.appendChild(grootMetNotitie(eerste, n));
    if (eerste.soort === "les" && !eerste.idem) {
      const vorigeVak = h("div", { class: "vorige" });
      hoofd.appendChild(vorigeVak);
      toonVorigeLes(vorigeVak, week, { datum: W.middernacht(n), rij: eerste });
    }
  } else if (laatste && nuMin >= laatste.eind) {
    hoofd.appendChild(vrijeTijdKaart(n, "De lesdag zit erop", "feest"));
  }

  if (volgende && volgende !== eerste && !(huidig && huidig.soort === "blok")) {
    hoofd.appendChild(h("div", { class: "label-boven" }, "Daarna om " + W.tijdTekst(volgende.start)));
    const kort = h("details", { class: "rij " + rijKlasse(volgende) },
      h("summary", {}, h("span", { class: "tijd" }, W.tijdTekst(volgende.start)),
        rijLabel(volgende),
        h("span", { class: "titel" }, volgende.soort === "les" ? lesTitel(volgende) : volgende.soort === "vrij" ? "Vrij" : volgende.titel)),
      rijKaart(volgende, n));
    hoofd.appendChild(kort);
    const nt = lesNotities(volgende, n);
    if (nt) hoofd.appendChild(nt);
  }

  if (laatste && nuMin >= laatste.eind) await toonVolgendeSchooldag(links, n);
}

// De dag als smalle tijdlijn: voorbije uren gedimd, het lopende uur met voortgang, een streepje voor "nu"
function dagTijdlijn(dag, datum, nuMin, afspraken = []) {
  const lijst = h("ol", { class: "tijdlijn" });
  // afspraken uit Google Agenda: hele dag bovenaan, de andere op hun uur tussen de lessen
  const iso = W.isoDatum(datum);
  for (const a of afspraken.filter(a => a.heleDag)) lijst.appendChild(afspraakItem(a, iso, nuMin));
  const wachtend = afspraken.filter(a => !a.heleDag).sort((a, b) => afspraakMin(a, iso) - afspraakMin(b, iso));
  const zetAfsprakenTot = (min) => { while (wachtend.length && afspraakMin(wachtend[0], iso) < min) lijst.appendChild(afspraakItem(wachtend.shift(), iso, nuMin)); };
  const reeks = dag.rijen.map(rij => ({ rij, datum }));
  let streepGezet = false;
  const streep = () => h("li", { class: "nu-streep", "aria-label": "Nu, " + W.tijdTekst(nuMin) }, h("span", {}, W.tijdTekst(nuMin)));
  const l = landingVoorDag(dag, datum);
  if (l && !dag.rijen.some(r => /zachte\s*landing/i.test((r.titel || "") + " " + (r.onderwerp || "")))) {
    const bezig = nuMin >= l.start && nuMin < l.eind, voorbij = nuMin >= l.eind;
    if (nuMin < l.start) { lijst.appendChild(streep()); streepGezet = true; }
    const knop = landingKnop(l);
    knop.classList.toggle("voorbij", voorbij); knop.classList.toggle("bezig", bezig);
    lijst.appendChild(h("li", { class: "tijdlijn-item" + (bezig ? " bezig" : "") + (voorbij ? " voorbij" : "") }, knop));
    if (bezig) streepGezet = true;
  }
  for (const rij of dag.rijen) {
    if (rij.start == null) continue;
    zetAfsprakenTot(rij.start);
    const bezig = nuMin >= rij.start && nuMin < rij.eind;
    const voorbij = nuMin >= rij.eind;
    if (!streepGezet && !bezig && nuMin < rij.start) { lijst.appendChild(streep()); streepGezet = true; }
    const titel = rij.soort === "les" ? lesTitel(rij) : rij.soort === "vrij" ? "Vrij" : rij.titel;
    const procent = bezig ? Math.round((nuMin - rij.start) / Math.max(1, rij.eind - rij.start) * 100) : 0;
    lijst.appendChild(h("li", { class: "tijdlijn-item" + (bezig ? " bezig" : "") + (voorbij ? " voorbij" : "") },
      h("button", { type: "button", class: "rij compact " + rijKlasse(rij) + (bezig ? " bezig" : "") + (voorbij ? " voorbij" : ""),
        style: duurStijl(rij), "aria-current": bezig ? "time" : null, onclick: () => openLesVenster(rij, datum, reeks) },
        h("span", { class: "tijd" }, W.tijdTekst(rij.start)),
        rijLabel(rij),
        h("span", { class: "titel" + (rij.soort === "les" && !weergaveRij(rij).onderwerp ? " open" : "") }, titel),
        rij.groen.length ? h("span", { class: "stip groen", title: rij.groen.join(", "), "aria-label": "Therapie of afwezig: " + rij.groen.join(", ") }, "●") : null,
        roodVan(rij).length ? h("span", { class: "stip rood", title: roodVan(rij).join(", "), "aria-label": "Herinnering: " + roodVan(rij).join(", ") }, "!") : null),
      bezig ? h("span", { class: "tijdlijn-voortgang", "aria-hidden": "true" }, h("span", { style: "width:" + procent + "%" })) : null));
    if (bezig) streepGezet = true;
  }
  if (!streepGezet && dag.rijen.length) lijst.appendChild(streep());
  zetAfsprakenTot(Infinity);
  return lijst;
}
function afspraakItem(a, iso, nuMin) {
  const bezig = !a.heleDag && afspraakMin(a, iso) <= nuMin && nuMin < afspraakEindMin(a, iso);
  const voorbij = !a.heleDag && afspraakEindMin(a, iso) <= nuMin;
  return h("li", { class: "tijdlijn-item afspraak" + (bezig ? " bezig" : "") + (voorbij ? " voorbij" : "") },
    h("button", { type: "button", class: "rij compact afspraak-rij" + (voorbij ? " voorbij" : ""), title: "Uit je Google Agenda", onclick: () => openAfspraak(a, iso) },
      h("span", { class: "tijd" }, a.heleDag ? "dag" : W.tijdTekst(afspraakMin(a, iso))),
      h("span", { class: "vak afspraak-label" }, ic("kalender", "Google Agenda")),
      h("span", { class: "titel" }, a.titel, a.heleDag ? null : h("span", { class: "klein afspraak-tot" }, " tot " + W.tijdTekst(afspraakEindMin(a, iso))))));
}

async function toonVorigeLes(vak, week, huidige) {
  try {
    const lessen = await lessenUit(wekenRond(week, 4));
    const vorige = W.vorigeLes(lessen, huidige);
    vak.replaceChildren();
    if (!vorige) { vak.appendChild(h("p", { class: "klein" }, "Geen vorige les " + vakVoluit(huidige.rij.vak) + " gevonden in de laatste weken.")); return; }
    vak.appendChild(h("details", { class: "rij les" },
      h("summary", {},
        h("span", { class: "label-inline" }, vorige.zelfdeReeks ? "Vorige les in deze reeks" : "Vorige les " + vakVoluit(vorige.rij.vak)),
        h("span", { class: "titel" }, h("span", { class: "wanneer" }, datumTekst(vorige.datum, { weekday: "short", day: "numeric", month: "short" })), lesTitel(vorige.rij))),
      lesKaart(vorige.rij)));
  } catch (e) {
    vak.replaceChildren(h("p", { class: "klein" }, "Vorige les kon niet geladen worden."));
  }
}

async function toonVolgendeSchooldag(doel, n) {
  for (let i = 1; i <= 14; i++) {
    const d = W.plusDagen(W.middernacht(n), i);
    const week = W.weekVoorDatum(staat.weken, d);
    if (!week) continue;
    let dagen;
    try { dagen = await dagenVan(week); await koppelIdem(week); } catch (e) { continue; }
    const dagRuw = dagen.find(x => x.weekdag === weekdagVan(d));
    const dag = echteDag(dagRuw, d);
    const b = dag && dag.bijzonder;
    // een speciale dag (ook een hele dag, bv. Sinterklaas) is een schooldag; een vrije dag niet
    if (dag && (dag.rijen.some(r => r.soort === "les") || (b && b.soort === "speciaal"))) {
      doel.appendChild(h("h3", { class: "sectie" }, "Volgende schooldag: " + datumTekst(d)));
      const lijst = dagLijst(dag, d, null);
      if (b) { const tegel = bijzondereTegel(b, d, dagRuw, week, dagen.indexOf(dagRuw)); if (b.deel === "nm") lijst.append(tegel); else lijst.prepend(tegel); }
      doel.appendChild(lijst);
      return;
    }
  }
}

function volgendeSchooldagKnop(n) {
  const vak = h("div");
  toonVolgendeSchooldag(vak, n);
  return vak;
}

// ---------- Weergave: Week ----------
async function toonWeek(doel) {
  if (!staat.weken.length) { doel.replaceChildren(h("p", {}, "Geen weekdocumenten gevonden.")); return; }
  const n = nu();
  // in het weekend telt de komende week als "deze week" (als die al bestaat)
  const dagNr = n.getDay();
  const huidigeWeek = (dagNr === 6 || dagNr === 0 ? W.weekVoorDatum(staat.weken, W.plusDagen(n, dagNr === 6 ? 2 : 1)) : null)
    || W.weekVoorDatum(staat.weken, n);
  if (staat.weekIndex == null) staat.weekIndex = huidigeWeek ? staat.weken.indexOf(huidigeWeek) : staat.weken.length - 1;
  const week = staat.weken[staat.weekIndex];
  const zoekbalk = lessenZoekbalk();
  const navigatie = h("div", { class: "weeknav" },
    h("button", { class: "knop secundair pijl", disabled: staat.weekIndex === 0, "aria-label": "Vorige week", title: "Vorige week", onclick: () => { staat.weekIndex--; staat.weekRichting = -1; toon(); } }, "←"),
    h("div", {}, h("h2", {}, "Week van " + datumTekst(week.maandag, { day: "numeric", month: "long" })),
      week.vakantie
        ? h("span", { class: "klein vakantie-sub" }, ic("zon"), "Vakantieweek · ",
            h("button", { type: "button", class: "linkknop", onclick: () => {
              if (!confirm("Deze week is dan geen vakantieweek meer. Doorgaan?")) return;
              const iso = W.isoDatum(week.maandag); zetKalender(k => { k.vakantieweken = k.vakantieweken.filter(x => x !== iso); }); toon(); } }, "toch geen vakantie"))
        : h("a", { class: "klein", href: week.bestand.webViewLink || "#", target: "_blank", rel: "noopener" }, week.bestand.name + " ↗")),
    h("button", { class: "knop secundair pijl", disabled: staat.weekIndex === staat.weken.length - 1, "aria-label": "Volgende week", title: "Volgende week", onclick: () => { staat.weekIndex++; staat.weekRichting = 1; toon(); } }, "→")
  );
  const naarNu = huidigeWeek && huidigeWeek !== week
    ? h("div", { class: "naar-vandaag" }, h("button", { class: "knop klein secundair", onclick: () => { const i = staat.weken.indexOf(huidigeWeek); staat.weekRichting = i < staat.weekIndex ? -1 : 1; staat.weekIndex = i; toon(); } }, "↩ Naar deze week")) : null;
  // "Naar deze week" staat bovenaan links in de kop (naast het vergrootglas), zodat de week niet verschuift
  const weekdeel = h("div", { class: "weekdeel" }, h("div", { class: "weekkop" }, naarNu, navigatie, nieuweWeekKnop()), h("p", { class: "laden" }, "Week wordt geladen…"));
  doel.replaceChildren(zoekbalk.element, zoekbalk.resultaten, weekdeel);
  doel.classList.add("met-zoekknop");
  zoekbalk.opZoeken = (actief) => { weekdeel.hidden = actief; };
  zoekbalk.start();
  const dagen = await dagenVan(week);
  await koppelIdem(week);
  weekdeel.querySelector(".laden").remove();
  const raster = h("div", { class: "weekraster" });
  const reeks = []; // alle uren van de week, voor de pijltjes in het leesvenster
  for (const dagRuw of dagen) {
    const datum = W.plusDagen(week.maandag, Math.max(0, dagRuw.weekdag));
    const vandaag = W.middernacht(n).getTime() === datum.getTime();
    const dag = dagRuw.weekdag >= 0 ? echteDag(dagRuw, datum) : dagRuw;
    const b = dag.bijzonder || null;
    const titel = dag.titel.charAt(0) + dag.titel.slice(1).toLowerCase();
    raster.appendChild(h("section", { class: "weekdag" + (vandaag ? " vandaag" : "") + (b ? " bijzonder " + b.soort : ""), "aria-current": vandaag ? "date" : null },
      h("div", { class: "weekdag-kop" },
        h("h3", {}, titel, vandaag ? h("span", { class: "vandaag-label" }, "Vandaag") : null),
        !week.vakantie && dagRuw.weekdag >= 0 && dagRuw.weekdag < 5 ? h("button", { type: "button", class: "dagmenu-knop", title: "Speciale of vrije dag",
          "aria-label": "Soort dag kiezen voor " + titel, onclick: () => openDagMenu(dagRuw, datum, week, dagen.indexOf(dagRuw)) }, "⋯") : null),
      (() => {
        const lijst = dagLijst(dag, datum, vandaag ? W.minutenVan(n) : null, { compact: true, reeks });
        const l = !b || b.deel === "nm" ? landingVoorDag(dag, datum) : null;
        if (l && !dag.rijen.some(r => /zachte\s*landing/i.test((r.titel || "") + " " + (r.onderwerp || "")))) lijst.prepend(landingKnop(l));
        if (b) { const tegel = bijzondereTegel(b, datum, dagRuw, week, dagen.indexOf(dagRuw)); if (b.deel === "nm") lijst.append(tegel); else lijst.prepend(tegel); }
        return lijst; })()));
  }
  weekdeel.appendChild(raster);
  // de nieuwe week schuift een klein stukje in vanuit de richting waarin je klikte
  if (staat.weekRichting) { schuifIn(raster, 32 * staat.weekRichting, 0, 220); staat.weekRichting = 0; }
  schaalWeek();
  if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(schaalWeek);
  setTimeout(schaalWeek, 400); // wat er bovenaan nog bijkomt (zoekbalk, knoppen) kan de week wat lager duwen
}

// Pc: de lessen in het weekoverzicht worden zo hoog dat de langste dag (ongeveer) tot onderaan het scherm reikt
// (keuze Joppe, dec. 2026). Elke les krijgt evenveel extra ruimte; pauzes blijven dunne regeltjes.
const WEEK_PC = window.matchMedia("(min-width: 1100px)");
function schaalWeek() {
  const raster = document.querySelector("main.weergave-week .weekraster");
  if (!raster || !raster.isConnected) return;
  raster.style.setProperty("--les-extra", "0px");
  if (!WEEK_PC.matches) return;
  // Per dag: hoe ver komt de inhoud (niet het kader: een vrije dag of vakantiedag rekt zijn kader tot onderaan uit)
  // en hoeveel lessen kunnen meegroeien. De dag die het eerst onderaan botst, bepaalt de extra hoogte.
  const grens = document.documentElement.clientHeight - 24; // zichtbare hoogte (zonder schuifbalk), 24 px marge onderaan
  const dagen = [...raster.querySelectorAll(".daglijst")].map(l => ({ l, lessen: l.querySelectorAll("button.rij.compact:not(.blok):not(.dag-tegel)").length }))
    .filter(d => d.lessen && d.l.lastElementChild);
  // onderkant van de inhoud, plus de rand van het kader van vandaag (die steekt onder de lessen uit)
  const onder = (d) => d.l.lastElementChild.getBoundingClientRect().bottom + window.scrollY + (d.l.closest(".weekdag.vandaag") ? 12 : 0);
  if (!dagen.length || Math.max(...dagen.map(d => d.lessen)) < 3) return; // bv. een vakantieweek: niets uitrekken
  let extra = Math.min(...dagen.map(d => (grens - onder(d)) / d.lessen));
  extra = Math.max(0, Math.min(80, Math.floor(extra)));
  raster.style.setProperty("--les-extra", extra + "px");
  // nameten: rekt iets anders mee (afronding, tekst die anders afbreekt), dan een beetje terug tot alles past
  for (let i = 0; i < 4 && extra > 0; i++) {
    const teveel = Math.max(...dagen.map(d => (onder(d) - grens) / d.lessen));
    if (teveel <= 0) break;
    extra = Math.max(0, extra - Math.ceil(teveel));
    raster.style.setProperty("--les-extra", extra + "px");
  }
}
let weekSchaalWacht = 0;
window.addEventListener("resize", () => { clearTimeout(weekSchaalWacht); weekSchaalWacht = setTimeout(schaalWeek, 120); });

// Een vakantiedag, vrije of speciale dag in het weekoverzicht: één tegel, een klik opent de to-do's van die dag
function bijzondereTegel(b, datum, dagRuw, week, dagIndex) {
  const iso = W.isoDatum(datum);
  const vrij = isVrijeDag(b);
  const aantal = vrij ? todos().filter(t => !t.verwijderd && !t.klaar && t.gepland && t.gepland.datum === iso).length : 0;
  return h("button", { type: "button", class: "rij compact dag-tegel " + b.soort,
    onclick: () => vrij ? openVrijeDag(b, datum) : (dagRuw.weekdag >= 0 && !b.soort.startsWith("vak") ? openDagMenu(dagRuw, datum, week, dagIndex) : null) },
    ic(b.soort === "vakantie" ? "zon" : vrij ? "zetel" : "ster"),
    h("span", { class: "titel" }, h("strong", {}, b.titel), b.deel !== "dag" ? h("span", { class: "klein" }, " · " + deelTekst(b)) : null,
      vrij ? h("span", { class: "klein dag-tegel-sub" }, aantal ? aantal + (aantal === 1 ? " to-do gepland" : " to-do's gepland") : "To-do's plannen") : null));
}
function openVrijeDag(b, datum) {
  const slot = { datum: W.isoDatum(datum), start: 0, eind: 24 * 60, soort: "vrijedag", titel: b.titel };
  const dagNaam = hoofdletter(datumTekst(datum));
  const venster = sluitbaarVenster([
    h("header", { class: "venster-kop" }, h("div", {}, h("h2", {}, ic(b.soort === "vakantie" ? "zon" : "zetel"), b.titel), h("div", { class: "klein" }, dagNaam)),
      h("div", { class: "knoppen" }, h("button", { class: "knop secundair", onclick: () => { venster.sluit(); toon(); } }, "Sluiten"))),
    h("div", { class: "kaart" }, todoBlok(slot))
  ], { klein: true });
}

// Een weekdag omzetten: gewone dag, speciale dag (op school, geen lessen) of vrije dag (geen school, to-do's mogelijk)
const DAG_VOORSTELLEN = { speciaal: ["Sinterklaas", "Bosdag", "Schoolreis", "Sportdag"], vrij: ["Feestdag", "Pedagogische studiedag", "Facultatieve vrije dag"] };
function openDagMenu(dagRuw, datum, week, dagIndex) {
  const iso = W.isoDatum(datum);
  const uitDoc = staat.docDagen && staat.docDagen.get(iso);
  const eigen = kalender().dagen[iso];
  const huidig = eigen && eigen.soort !== "gewoon" ? eigen : !eigen && uitDoc ? uitDoc : null;
  const kanDoc = !!(week && !week.vakantie && week.bestand.mimeType === G.DOC_TYPE && dagIndex >= 0);
  const docVink = h("input", { type: "checkbox", checked: kanDoc });
  docVink.addEventListener("change", () => teken());
  const keuze = { soort: huidig ? huidig.soort : "gewoon", titel: huidig ? huidig.titel : "", deel: huidig && huidig.deel ? huidig.deel : "dag" };
  const lessen = dagRuw.rijen.filter(r => r.soort === "les" && (weergaveRij(r).onderwerp || "").trim()).length;
  const naamVeld = h("input", { type: "text", value: keuze.titel, placeholder: "Naam van de dag", "aria-label": "Naam van de dag" });
  naamVeld.addEventListener("input", () => { keuze.titel = naamVeld.value; });
  const vak = h("div", { class: "dagmenu-detail" });
  const soortKnop = (id, icoon, naam, uitleg) => h("button", { type: "button", class: "dagsoort" + (keuze.soort === id ? " gekozen" : ""), "aria-pressed": keuze.soort === id ? "true" : "false",
    onclick: () => { if (keuze.soort !== id && DAG_VOORSTELLEN[keuze.soort] && DAG_VOORSTELLEN[keuze.soort].includes(keuze.titel)) keuze.titel = ""; keuze.soort = id; teken(); } },
    ic(icoon), h("span", {}, h("strong", {}, naam), h("span", { class: "klein" }, uitleg)));
  const teken = () => {
    soorten.replaceChildren(
      soortKnop("gewoon", "kalender", "Gewone schooldag", "zoals in je weekagenda"),
      soortKnop("speciaal", "ster", "Speciale dag", "op school, maar geen lessen"),
      soortKnop("vrij", "zetel", "Vrije dag", "geen school; to-do's plannen kan"));
    if (keuze.soort === "gewoon") { vak.replaceChildren(); return; }
    naamVeld.value = keuze.titel;
    vak.replaceChildren(...[
      h("label", {}, "Naam"), naamVeld,
      h("div", { class: "voorstellen" }, DAG_VOORSTELLEN[keuze.soort].map(t => h("button", { type: "button", class: "filterknop" + (keuze.titel === t ? " actief" : ""),
        onclick: () => { keuze.titel = t; teken(); } }, t))),
      keuze.soort === "speciaal" ? [h("label", {}, "Wanneer"), h("div", { class: "voorstellen" }, [["dag", "Hele dag"], ["vm", "Voormiddag"], ["nm", "Namiddag"]].map(([id, t]) =>
        h("button", { type: "button", class: "filterknop" + (keuze.deel === id ? " actief" : ""), "aria-pressed": keuze.deel === id ? "true" : "false",
          onclick: () => { keuze.deel = id; teken(); } }, t)))] : null,
      docUitleg()
    ].flat().filter(Boolean));
  };
  // Wat er in het Google Doc gebeurt
  const metInhoud = (deel) => dagRuw.rijen.filter(r => r.soort === "les" && (deel === "dag" || (r.start != null && (deel === "vm" ? r.start < MIDDAG : r.start >= MIDDAG))) &&
    ((weergaveRij(r).onderwerp || "").trim() || (r.regels || []).some(x => x.tekst.trim() && !/^(lesonderwerp|doelen|verloop):?$/i.test(x.tekst.trim())))).length;
  const docUitleg = () => {
    if (!kanDoc) return keuze.soort === "gewoon" ? null : h("p", { class: "klein" }, "Coffee! toont deze dag zo; je weekagenda blijft zoals ze is.");
    const deelNaam = keuze.deel === "vm" ? "de voormiddag" : keuze.deel === "nm" ? "de namiddag" : "de hele dag";
    const n = keuze.soort === "speciaal" ? metInhoud(keuze.deel) : 0;
    const wat = keuze.soort === "vrij" ? "De dagtitel krijgt een tweede regel \u201c- " + (keuze.titel.trim().toLowerCase() || "…") + "\u201d. De lessen blijven staan."
      : keuze.soort === "speciaal" ? "De uren van " + deelNaam + " worden één grijze rij \u201c" + (keuze.titel.trim().toUpperCase() || "…") + "\u201d (zachte landing en middagpauze blijven)."
      : huidig && huidig.soort === "vrij" ? "De tweede regel onder de dagtitel verdwijnt." : huidig && huidig.soort === "speciaal" ? "Lessen die al uit je Doc verdwenen, komen niet vanzelf terug." : null;
    if (!wat) return null;
    return [h("label", { class: "doc-vink" }, docVink, h("span", {}, h("strong", {}, "Ook aanpassen in mijn Google Doc"), h("span", { class: "klein" }, " " + wat))),
      docVink.checked && n ? h("p", { class: "melding fout" }, "Let op: " + n + (n === 1 ? " les met inhoud verdwijnt" : " lessen met inhoud verdwijnen") + " dan uit je Google Doc.") : null];
  };
  const soorten = h("div", { class: "dagsoorten" });
  const melding = h("div", { class: "melding" });
  const bewaar = h("button", { class: "knop", onclick: async () => {
    if (keuze.soort !== "gewoon" && !keuze.titel.trim()) { melding.className = "melding fout"; melding.textContent = "Geef de dag een naam, bv. " + DAG_VOORSTELLEN[keuze.soort][0] + "."; naamVeld.focus(); return; }
    const inDoc = kanDoc && docVink.checked && docUitleg() != null;
    zetKalender(k => {
      // staat de vrije dag in het Doc en pas je dat niet aan, dan onthoudt Coffee! dat het toch een gewone dag is
      if (keuze.soort === "gewoon") { if (uitDoc && !inDoc) k.dagen[iso] = { soort: "gewoon" }; else delete k.dagen[iso]; }
      else k.dagen[iso] = { soort: keuze.soort, titel: keuze.titel.trim(), ...(keuze.soort === "speciaal" && keuze.deel !== "dag" ? { deel: keuze.deel } : {}) };
    });
    if (inDoc) {
      bewaar.disabled = true; bewaar.textContent = "Bezig met je Google Doc…";
      try {
        await G.zetBijzondereDag(week.bestand, dagIndex, dagRuw.weekdag, keuze);
        vergeetWeek(week.bestand.id);
      } catch (e) {
        bewaar.disabled = false; bewaar.textContent = "Bewaren";
        melding.className = "melding fout"; melding.textContent = "In Coffee! is de dag aangepast, maar je Google Doc niet: " + (e.message || e);
        return;
      }
    }
    venster.sluit(); toon();
  } }, "Bewaren");
  const venster = sluitbaarVenster([
    h("h2", {}, hoofdletter(datumTekst(datum))),
    soorten, vak, melding,
    h("div", { class: "knoppen" }, bewaar, h("button", { class: "knop secundair", onclick: () => venster.sluit() }, "Annuleren"))
  ], { klein: true, bewaren: true });
  teken();
}

// ---------- Zoeken in alle lesvoorbereidingen van dit schooljaar ----------
const lz = { zoek: "", toon: 30, aantalWeken: 0 };

// ---------- Extra lessenmappen (enkel om te zoeken) ----------
// Bv. de agendamap van vorig schooljaar. Bewaard in je gegevensbestand op Drive (niet in de code):
// { id: "zoekmappen", mappen: [{ id, pad, schooljaar }] } – schooljaar = beginjaar (2025 = 2025–2026).
// Deze weken verschijnen enkel in de zoekresultaten, nooit in Nu, Week of bij de to-do's.
function zoekMappen() {
  const x = (D.data().instellingen || []).find(i => i.id === "zoekmappen" && !i.verwijderd);
  return x && Array.isArray(x.mappen) ? x.mappen : [];
}
function zetZoekMappen(mappen) {
  D.wijzig(g => {
    g.instellingen = g.instellingen || [];
    const x = g.instellingen.find(i => i.id === "zoekmappen");
    if (x) { x.mappen = mappen; x.gewijzigd = Date.now(); delete x.verwijderd; }
    else g.instellingen.push({ id: "zoekmappen", mappen, gewijzigd: Date.now() });
  });
  staat.extraWeken = null;
}
const schooljaarTekst = (j) => j + "–" + (j + 1);
// valt een datum in een ander schooljaar dan vandaag? (dan tonen we het jaartal)
const ander = (d) => d && W.schooljaarVan(d) !== W.schooljaarVan(nu());

// De weekdocumenten van de extra mappen (lijst enkel in het geheugen van dit tabblad)
function extraWeken() {
  const eigen = staat.inst.map && staat.inst.map.id;
  const mappen = zoekMappen().filter(m => m.id && m.id !== eigen && m.schooljaar);
  const sleutel = mappen.map(m => m.id + ":" + m.schooljaar).join("|");
  if (staat.extraWeken && staat.extraWeken.sleutel === sleutel) return staat.extraWeken.p;
  let fout = false;
  const p = Promise.all(mappen.map(async (m) => {
    try {
      const bestanden = await G.agendaBestandenDiep(m.id);
      // weekdocumenten ("Week 17 november") én dagdocumenten ("1 september", "Maandag 1 september")
      const weken = bestanden.map(b => {
        const ma = W.weekUitNaamInSchooljaar(b.name, m.schooljaar);
        if (ma) return { bestand: b, maandag: ma, extra: m.pad, sleutel: ma.getTime() };
        const d = W.dagUitNaamInSchooljaar(b.name, m.schooljaar);
        return d ? { bestand: b, maandag: W.maandagVan(d), dag: weekdagVan(d), extra: m.pad, sleutel: d.getTime() + 1 } : null;
      }).filter(Boolean)
        .sort((a, b) => a.sleutel - b.sleutel || (a.bestand.mimeType === G.DOC_TYPE ? 1 : -1));
      // bij dubbele documenten (Word + Google Docs) de Google Docs-versie houden
      return weken.filter((w, i, l) => !(l[i + 1] && l[i + 1].sleutel === w.sleutel));
    } catch (e) { console.warn("Map niet geladen", m.pad, e); fout = true; return []; }
  })).then(lijsten => {
    const eigenIds = new Set(staat.weken.map(w => w.bestand.id));
    const uit = lijsten.flat().filter(w => !eigenIds.has(w.bestand.id));
    if (fout && staat.extraWeken && staat.extraWeken.p === p) staat.extraWeken = null;   // volgende keer opnieuw proberen
    return uit;
  });
  staat.extraWeken = { sleutel, p };
  return p;
}

// Alle weken laden (4 tegelijk, enkel wat nog niet in het geheugen zit), met voortgang
async function alleLessen(voortgang) {
  const extra = await extraWeken();
  const weken = extra.concat(staat.weken);
  const nodig = weken.filter(w => !staat.cache.has(w.bestand.id));
  if (nodig.length) {
    let klaar = weken.length - nodig.length;
    const rij = nodig.slice();
    const werker = async () => { while (rij.length) { const w = rij.shift(); try { await dagenVan(w); } catch (e) { console.warn("Week niet geladen", w.bestand.name, e); } klaar++; voortgang && voortgang(klaar, weken.length); } };
    await Promise.all([werker(), werker(), werker(), werker()]);
  }
  const lessen = await lessenUit(weken);
  for (const l of lessen) if (l.rij.idem && !l.rij.idemVan) { const v = W.vorigeLes(lessen, l); if (v) l.rij.idemVan = v; }
  lz.aantalWeken = staat.weken.length; lz.aantalExtra = extra.length;
  return lessen;
}

// Lessen waarin alle zoekwoorden voorkomen, nieuwste eerst
async function zoekLessen(termen, voortgang) {
  const lessen = await alleLessen(voortgang);
  return lessen.filter(l => !(l.rij.idem && !l.rij.idemVan)).filter(l => {
    const tekst = L.normaal(zoekTekstLes(l.rij));
    return termen.every(w => L.bevat(tekst, w));
  }).reverse();
}
const nogTeLaden = () => staat.weken.some(w => !staat.cache.has(w.bestand.id)) || (zoekMappen().length > 0 && !staat.extraWeken);
function zoekBereik() {
  const t = lz.aantalWeken + (lz.aantalWeken === 1 ? " week" : " weken") + " dit schooljaar";
  return lz.aantalExtra ? t + " + " + lz.aantalExtra + (lz.aantalExtra === 1 ? " document" : " documenten") + " uit andere mappen" : t;
}

function zoekTekstLes(rij) {
  const t = weergaveRij(rij);
  return [rij.vak, vakVoluit(rij.vak), t.onderwerp, ...(t.doelen || []), ...(t.regels || []).map(r => r.tekst), ...(t.materiaal || [])].join(" \n ");
}

function lessenZoekbalk() {
  const veld = h("input", { type: "search", class: "lessen-zoek", value: lz.zoek, placeholder: zoekMappen().length ? "Zoek in al je lesvoorbereidingen (ook je extra mappen), bv. breuken, kern 7, Pater Damiaan…" : "Zoek in al je lesvoorbereidingen van dit schooljaar, bv. breuken, kern 7, Pater Damiaan…",
    "aria-label": "Zoek in alle lesvoorbereidingen" });
  const status = h("p", { class: "klein lessen-status", role: "status" });
  const lijst = h("div", { class: "lessen-resultaten" });
  const resultaten = h("section", { class: "lessen-zoekvak", hidden: true }, status, lijst);
  // standaard enkel een vergrootglas; een klik opent het zoekveld
  const knop = h("button", { class: "zoekknop", "aria-label": "Zoeken in alle lesvoorbereidingen", title: "Zoeken in alle lessen", "aria-expanded": "false" }, ic("zoeken"));
  const sluit = h("button", { class: "linkknop zoek-sluit", "aria-label": "Zoeken sluiten", title: "Sluiten" }, "×");
  const balk = h("div", { class: "lessen-zoekbalk" }, knop, h("div", { class: "zoekveld-wrap", hidden: true }, veld, sluit));
  const open = (aan) => {
    balk.classList.toggle("open", aan);
    knop.hidden = aan; knop.setAttribute("aria-expanded", aan ? "true" : "false");
    balk.querySelector(".zoekveld-wrap").hidden = !aan;
    if (aan) setTimeout(() => veld.focus(), 0);
    else { veld.value = ""; zoek(); knop.focus(); }
  };
  knop.addEventListener("click", () => open(true));
  sluit.addEventListener("click", () => open(false));
  const zb = { element: balk, resultaten, opZoeken: () => {}, start: () => { if (lz.zoek) { open(true); zoek(); } } };
  let timer, teller = 0;
  const zoek = async () => {
    lz.zoek = veld.value;
    const termen = L.zoektermen(lz.zoek);
    const actief = termen.length > 0;
    resultaten.hidden = !actief; zb.opZoeken(actief);
    if (!actief) { lijst.replaceChildren(); status.textContent = ""; return; }
    const mijn = ++teller;
    if (nogTeLaden()) status.textContent = "Weken laden…";
    const treffers = await zoekLessen(termen, (k, n) => { if (mijn === teller) status.textContent = "Weken laden… " + k + "/" + n; });
    if (mijn !== teller) return;
    status.textContent = treffers.length ? treffers.length + (treffers.length === 1 ? " les gevonden" : " lessen gevonden") + " in " + zoekBereik() : "Niets gevonden in " + zoekBereik() + ".";
    lijst.replaceChildren(...treffers.slice(0, lz.toon).map(l => zoekResultaat(l, termen)),
      treffers.length > lz.toon ? h("button", { class: "knop secundair", onclick: () => { lz.toon += 30; zoek(); } }, "Meer tonen (" + (treffers.length - lz.toon) + ")") : "");
  };
  veld.addEventListener("input", () => { clearTimeout(timer); lz.toon = 30; timer = setTimeout(zoek, 200); });
  veld.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); open(false); } });
  return zb;
}

function zoekResultaat(l, termen, bijKlik) {
  const t = weergaveRij(l.rij);
  const n = nu();
  // de eerste regels waarin een zoekwoord voorkomt (behalve het onderwerp zelf)
  const regels = [...new Set([...(t.doelen || []), ...(t.regels || []).map(r => r.tekst), ...(t.materiaal || [])])]
    .filter(x => x && x !== t.onderwerp && termen.some(w => L.bevat(L.normaal(x), w))).slice(0, 2);
  const dag = datumTekst(l.datum, { weekday: "short", day: "numeric", month: "short", year: ander(l.datum) ? "numeric" : undefined });
  const toekomst = l.datum > W.middernacht(n);
  return h("button", { class: "lesresultaat" + (l.week && l.week.extra ? " extra" : ""), type: "button", onclick: () => bijKlik ? bijKlik(l) : openLesVenster(l.rij, l.datum) },
    h("span", { class: "lesresultaat-wanneer" }, h("span", { class: "lesresultaat-dag" }, dag), h("span", { class: "tijd" }, W.tijdTekst(l.rij.start)), toekomst ? h("span", { class: "klein" }, "gepland") : null),
    h("span", { class: "lesresultaat-inhoud" },
      h("span", { class: "lesresultaat-kop" }, vakLabel(l.rij.vak), h("span", { class: "lesresultaat-titel" }, ...markeer(t.onderwerp || "Nog in te vullen", termen), l.rij.idem ? " (idem)" : "")),
      regels.map(r => h("span", { class: "lesresultaat-regel" }, ...markeer(r.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1"), termen)))));
}

// ---------- Weergave: Instellingen ----------
function toonInstellingen(doel) {
  const inst = staat.inst;
  const melding = h("div", { class: "melding" });
  // bevestiging verschijnt als melding onderaan het scherm (je bent vaak ver naar beneden gescrold); fouten ook bovenaan
  const zeg = (soort, tekst) => {
    melding.className = "melding " + soort; melding.textContent = soort === "ok" ? "" : tekst;
    if (soort === "ok") toast("✓ " + tekst);
    else melding.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  const clientVeld = h("input", { type: "text", value: inst.clientId || "", placeholder: "…apps.googleusercontent.com" });
  const padVeld = h("input", { type: "text", value: (inst.map && inst.map.pad) || "", placeholder: "bv. Schoolnaam / SCHOOLJAAR 26 - 27 / AGENDA / MIJN MAP", "aria-label": "Pad van je agendamap" });
  const zwemVeld = h("input", { type: "date", value: inst.zwemweek || "", "aria-label": "Een dag in een zwemweek" });
  const testVeld = h("input", { type: "datetime-local", value: staat.testtijd ? lokaal(staat.testtijd) : "", "aria-label": "Testtijd" });

  doel.replaceChildren(
    h("h2", {}, "Instellingen"),
    melding,
    h("section", { class: "kaart" },
      h("h3", {}, "Google-koppeling"),
      h("label", {}, "Client-ID van je Google Cloud-project"), clientVeld,
      h("button", { class: "knop", onclick: () => {
        const id = clientVeld.value.trim();
        if (!/\.apps\.googleusercontent\.com$/.test(id)) return zeg("fout", "Dit lijkt geen geldige client-ID.");
        inst.clientId = id; bewaarInstellingen(); location.reload();
      } }, "Opslaan"),
      staat.gebruiker ? h("p", { class: "klein" }, "Aangemeld als " + staat.gebruiker.displayName + " (" + staat.gebruiker.emailAddress + "). ",
        h("a", { href: "#", onclick: (e) => { e.preventDefault(); afmelden(); } }, "Afmelden")) : null
    ),
    installeerKaart(),
    h("section", { class: "kaart" },
      h("h3", {}, "Privacy"),
      h("ul", { class: "privacy" },
        h("li", {}, "Coffee! praat enkel met Google: je agenda in Google Docs en het bestand \u201cCoffee! gegevens.json\u201d in de map Coffee! van je eigen Drive. Er is geen andere server en geen AI."),
        h("li", {}, "De code staat op GitHub, maar bevat geen enkele naam of score. Lettertypes en hulpprogramma's zitten in Coffee! zelf."),
        h("li", {}, "De browser mag van Coffee! nergens anders gegevens naartoe sturen dan naar Google (veiligheidsregel in de pagina)."),
        h("li", {}, "Op dit toestel bewaart Coffee! een kopie om snel te starten. Afmelden wist die kopie; je Drive blijft ongemoeid. Gebruik je een gedeelde computer, meld dan altijd af."),
        h("li", {}, "Als app bewaart Coffee! enkel zijn eigen code (pagina's, lettertypes, iconen) op het toestel, nooit je agenda of gegevens van Google.")),
      staat.gebruiker ? h("button", { class: "knop secundair", onclick: afmelden }, "Afmelden en dit toestel wissen") : null
    ),
    h("section", { class: "kaart" },
      h("h3", {}, "Agendamap"),
      h("p", { class: "klein" }, "De map met je weekdocumenten (en de maandmappen eronder). Elk schooljaar pas je dit aan."),
      padVeld,
      h("button", { class: "knop", onclick: async () => {
        zeg("info", "Bezig met zoeken…");
        try {
          inst.map = await G.zoekPad(padVeld.value); bewaarInstellingen();
          staat.cache.clear(); await laadWeken();
          zeg("ok", "Gevonden: " + inst.map.pad + " (" + staat.weken.length + " weken).");
        } catch (e) { zeg("fout", e.message); }
      } }, "Zoek deze map")
    ),
    zoekMappenKaart(),
    h("section", { class: "kaart" },
      h("h3", {}, "Thema"),
      h("p", { class: "klein" }, "Flat White: licht, met een zachte kleur per vak. Espresso: donker, met heldere accenten. " +
        "Of laat Coffee! je toestel volgen: overdag Flat White, in de donkere stand Espresso."),
      h("div", { class: "knoppen" }, THEMA_VOLGORDE.map(t => {
        const gekozen = (THEMA_INFO[inst.thema] ? inst.thema : "auto") === t;
        return h("button", { class: "knop" + (gekozen ? "" : " secundair"), "aria-pressed": gekozen ? "true" : "false",
          onclick: () => { inst.thema = t; bewaarInstellingen(); themaWissel(); } },
          ic(THEMA_INFO[t][0]), THEMA_INFO[t][2]);
      }))
    ),
    h("section", { class: "kaart" },
      h("h3", {}, "Zwemmen (½ P)"),
      h("p", { class: "klein" }, "Kies een dag in een week waarin je meegaat zwemmen. Coffee! wisselt vanaf dan elke schoolweek af tussen zwemmen en permanentie. Vakantieweken tellen niet mee."),
      zwemVeld,
      h("button", { class: "knop", onclick: () => { inst.zwemweek = zwemVeld.value || null; bewaarInstellingen(); zeg("ok", "Zwemritme opgeslagen."); } }, "Opslaan")
    ),
    poetsKaart(zeg),
    h("section", { class: "kaart" },
      h("h3", {}, "Zachte landing"),
      h("p", { class: "klein" }, "Wie doet de zachte landing (8.00–8.40 u.)? Typ \u201cik\u201d voor jezelf. Dit staat in je weekoverzicht; inplannen kan elke schooldag, wie het ook doet. Bewaard in je gegevensbestand op Drive."),
      (() => {
        const namen = landingNamen();
        const velden = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"].map((d, i) => h("input", { type: "text", value: namen[i] || "", placeholder: "naam of ik", "aria-label": "Zachte landing " + d }));
        return [h("div", { class: "landing-namen" }, ["Ma", "Di", "Wo", "Do", "Vr"].map((d, i) => h("label", {}, d, velden[i]))),
          h("button", { class: "knop", onclick: () => { zetLandingNamen(velden.map(v => v.value.trim())); zeg("ok", "Zachte landing opgeslagen."); } }, "Opslaan")];
      })()
    ),
    h("section", { class: "kaart" },
      h("h3", {}, "Avondblok"),
      h("p", { class: "klein" }, "Het moment 's avonds (maandag tot vrijdag) waarin je to-do's kunt plannen."),
      (() => {
        const av = avondInstelling();
        const s = h("input", { type: "time", value: av.start }), e = h("input", { type: "time", value: av.eind });
        return h("div", { class: "rij-tijden" }, h("label", {}, "Van", s), h("label", {}, "Tot", e),
          h("button", { class: "knop", onclick: () => { if (s.value && e.value && s.value < e.value) { inst.avond = { start: s.value, eind: e.value }; bewaarInstellingen(); zeg("ok", "Avondblok opgeslagen."); } else zeg("fout", "Kies een begin- en einduur."); } }, "Opslaan"));
      })()
    ),
    h("section", { class: "kaart" },
      h("h3", {}, "Deadlines"),
      h("p", { class: "klein" }, "Hoeveel dagen vooraf wil je herinnerd worden aan een to-do met een deadline? Je ziet ze dan in Nu (kaart “Deadline nadert”), met een wekkertje bij je to-do's, en één keer per dag als melding."),
      (() => {
        const veld = h("input", { type: "number", min: "0", max: "30", value: String(deadlineDagen()), class: "getal-kort" });
        return h("div", { class: "rij-tijden" }, h("label", {}, "Dagen vooraf", veld),
          h("button", { class: "knop", onclick: () => { const v = Math.round(Number(veld.value)); if (!(v >= 0 && v <= 30)) return zeg("fout", "Kies een getal van 0 tot 30."); inst.deadlineDagen = v; bewaarInstellingen(); zeg("ok", "Opgeslagen."); } }, "Opslaan"));
      })()
    ),
    systeemMeldingKaart(zeg),
    agendaKaart(zeg),
    h("section", { class: "kaart" },
      h("h3", {}, "Evaluatie: grenzen"),
      h("p", { class: "klein" }, "Vanaf welk percentage is een resultaat sterk, goed of aandacht? Daaronder is het zorg."),
      (() => {
        const gr = grenzen();
        const veld = (w) => h("input", { type: "text", inputmode: "numeric", value: String(w), class: "grensveld" });
        const s1 = veld(gr.sterk), s2 = veld(gr.goed), s3 = veld(gr.aandacht);
        return h("div", { class: "rij-tijden" },
          h("label", {}, "★ Sterk vanaf", s1), h("label", {}, "✓ Goed vanaf", s2), h("label", {}, "⚠ Aandacht vanaf", s3),
          h("button", { class: "knop", onclick: () => {
            const [a, b, c] = [s1, s2, s3].map(x => Number(x.value));
            if (![a, b, c].every(x => Number.isFinite(x) && x > 0 && x <= 100) || !(a > b && b > c)) return zeg("fout", "Kies drie percentages van hoog naar laag, bv. 80, 65 en 50.");
            inst.grenzen = { sterk: a, goed: b, aandacht: c }; bewaarInstellingen(); zeg("ok", "Grenzen opgeslagen.");
          } }, "Opslaan"),
          h("button", { class: "knop secundair", onclick: () => { delete inst.grenzen; bewaarInstellingen(); s1.value = 80; s2.value = 65; s3.value = 50; zeg("ok", "Standaardgrenzen (80, 65, 50) hersteld."); } }, "Standaard"));
      })()
    ),
    h("section", { class: "kaart" },
      h("h3", {}, "Woordleestoets: grenzen"),
      h("p", { class: "klein" }, "Een leerling wordt vergeleken met het gemiddelde van de toets in standaardafwijkingen (z-score). Hoe dichter bij 0, hoe strenger."),
      (() => {
        const gr = E.huidigeZGrenzen();
        const veld = (w) => h("input", { type: "text", inputmode: "decimal", value: String(w).replace(".", ","), class: "grensveld" });
        const a = veld(gr.boven), b = veld(gr.onder), c = veld(gr.verOnder);
        const getal = (x) => Number(String(x.value).replace(",", ".").replace("−", "-"));
        return h("div", { class: "rij-tijden" },
          h("label", {}, "▲ Boven vanaf z", a), h("label", {}, "▼ Onder vanaf z", b), h("label", {}, "! Ver onder vanaf z", c),
          h("button", { class: "knop", onclick: () => {
            const [x, y, w] = [a, b, c].map(getal);
            if (![x, y, w].every(Number.isFinite) || !(x > 0 && y < 0 && w < y)) return zeg("fout", "Kies bv. 0,5 / −0,5 / −1: boven positief, onder negatief, ver onder nog lager.");
            inst.zGrenzen = { boven: x, onder: y, verOnder: w }; bewaarInstellingen(); E.zetZGrenzen(inst.zGrenzen); zeg("ok", "Grenzen opgeslagen.");
          } }, "Opslaan"),
          h("button", { class: "knop secundair", onclick: () => { delete inst.zGrenzen; bewaarInstellingen(); E.zetZGrenzen(null); a.value = "0,5"; b.value = "-0,5"; c.value = "-1"; zeg("ok", "Standaardgrenzen hersteld."); } }, "Standaard"));
      })()
    ),
    h("section", { class: "kaart" },
      h("h3", {}, "Huiswerk"),
      h("p", { class: "klein" }, "Elke maandag een kolom voor de huistaak taal, elke donderdag een voor rekenen, in weken met een weekagenda. Vanaf welke datum?"),
      (() => {
        const veld = h("input", { type: "date", value: huiswerkVanaf() });
        return h("div", { class: "rij-tijden" }, h("label", {}, "Bijhouden vanaf", veld),
          h("button", { class: "knop", onclick: () => { if (!veld.value) return; inst.huiswerkVanaf = veld.value; bewaarInstellingen(); zeg("ok", "Opgeslagen."); } }, "Opslaan"));
      })()
    ),
    meldingenKaart(),
    wereldenProefKaart(),
    h("section", { class: "kaart" },
      h("h3", {}, "Testtijd"),
      h("p", { class: "klein" }, "Doe alsof het een ander moment is, om het dashboard 's avonds of in het weekend uit te proberen."),
      testVeld,
      h("div", { class: "knoppen" },
        h("button", { class: "knop", onclick: () => { if (testVeld.value) { staat.testtijd = new Date(testVeld.value); staat.weergave = "nu"; toon(); } } }, "Gebruik deze tijd"),
        h("button", { class: "knop secundair", onclick: () => { staat.testtijd = null; staat.weergave = "nu"; toon(); } }, "Terug naar echte tijd"))
    ),
    h("p", { class: "klein" }, h("a", { href: "test.html" }, "Verbindingstest openen"))
  );
  groepeerInstellingen(doel);
}

// Instellingen → Uitproberen: elke wereld van de stempelkaart vooraf bekijken (niets wordt bewaard)
function wereldenProefKaart() {
  return h("section", { class: "kaart" },
    h("h3", {}, "Stempelkaart-werelden"),
    h("p", { class: "klein" }, "Om de " + S.KAARTEN_PER_WERELD + " volle kaarten reist een leerling naar een nieuwe wereld. Je ziet de wereld enkel op de grote kaart van de leerling zelf. Bekijk hier elke wereld vooraf (er wordt niets bewaard)."),
    h("div", { class: "sk-proefknoppen" }, S.WERELDEN.map((w, i) => h("button", { class: "knop klein secundair", onclick: () => openWereldProef(i) },
      w.emoji + " " + w.kort + " · kaart " + S.eersteKaart(i) + (i < S.WERELDEN.length - 1 ? "–" + (S.eersteKaart(i) + S.KAARTEN_PER_WERELD - 1) : "+")))));
}
function openWereldProef(index) {
  const proefPion = { pion: "🦊", kleur: "#f39c32" };
  const bord = maakBord(proefPion, 23, index);
  let bezig = false;
  const titel = h("h2", {}, S.WERELDEN[index].emoji + " " + S.WERELDEN[index].kort);
  const feest = h("button", { class: "knop", onclick: async () => {
    if (bezig || index === 0) return;
    bezig = true; feest.disabled = true;
    zetWereld(bord, index - 1); vulTot(bord, S.VAKJES); zetPion(bord, S.VAKJES, false);
    await wacht(600);
    await wereldFeest(bord, null, index);
    zetPion(bord, 1, true); bord.vakjes[0].classList.add("gevuld", "nieuw");
    bezig = false; feest.disabled = false;
    if (S.nieuwePionnen(index).length) pionnenFeest(null, index);
  } }, "Feest van de nieuwe wereld afspelen");
  const venster = sluitbaarVenster([titel,
    h("div", { class: "sk-proefbord" }, bord.el),
    h("div", { class: "knoppen" }, index ? feest : null, h("button", { class: "knop secundair", onclick: () => venster.sluit() }, "Sluiten"))]);
}

// Google Agenda aan/uit en welke agenda's
// Systeemmeldingen (per toestel): herinneringen en deadlines als melding van je computer of gsm zelf
function systeemMeldingKaart(zeg) {
  const inst = staat.inst;
  const kaart = h("section", { class: "kaart" });
  const teken = () => {
    const recht = SM.toestemming(), aan = systeemAan();
    const zetAan = async () => {
      const antwoord = await SM.vraagToestemming();
      if (antwoord === "granted") {
        inst.systeemMeldingen = true; bewaarInstellingen(); teken();
        SM.toon("Meldingen staan aan", "Zo ziet een melding van Coffee! eruit.", { tag: "coffee-test" });
        zeg("ok", "Meldingen staan aan.");
      } else { teken(); zeg("fout", antwoord === "denied" ? "Je browser blokkeert meldingen van Coffee!. Zie de uitleg in de kaart Meldingen." : "Je gaf (nog) geen toestemming."); }
    };
    kaart.replaceChildren(h("h3", {}, "Meldingen op dit toestel"),
      h("p", { class: "klein" }, "Een melding van je computer of gsm zelf wanneer een herinnering valt (op het tijdstip, bij het begin van de les, of om 7 uur " +
        "voor een herinnering voor de hele dag) en één keer per dag als de deadline van een to-do nadert. Je krijgt ze als je niet naar Coffee! kijkt: " +
        "een ander venster, geminimaliseerd, of je gsm op slot. Coffee! moet daarvoor open staan (op de achtergrond mag), " +
        "tenzij je hieronder je eigen pushdienst koppelt."),
      ...(aan ? [h("p", { class: "klein" }, "✓ Meldingen staan aan op dit toestel."),
          h("div", { class: "knoppen" },
            h("button", { class: "knop", onclick: async () => { zeg("ok", (await SM.toon("Testmelding van Coffee!", "Zo ziet een herinnering eruit.", { tag: "coffee-test", weergave: "nu" })) ? "Testmelding verstuurd." : "De melding kon niet getoond worden."); } }, ic("bel"), "Testmelding"),
            h("button", { class: "knop secundair", onclick: () => { inst.systeemMeldingen = false; bewaarInstellingen(); teken(); zeg("ok", "Meldingen staan uit op dit toestel."); } }, "Uitzetten")),
          meldSoortenKeuze(),
          PU.kan() ? pushSectie(zeg) : null]
      : recht === "niet" ? [h("p", { class: "klein" }, SM.isIos() && !isGeinstalleerd()
          ? "Op iPhone of iPad: zet Coffee! eerst op je beginscherm (zie “Coffee! als app”), open het via dat icoon en zet de meldingen daar aan."
          : "Deze browser kan geen meldingen tonen. Probeer Chrome, Edge of Safari.")]
      : recht === "denied" ? [h("p", { class: "klein" }, "Je browser blokkeert meldingen van Coffee!. Op de pc: klik op het icoontje links van het adres " +
          "en zet Meldingen op Toestaan. Op Android: houd het icoon van Coffee! ingedrukt → App-info → Meldingen. Kom daarna hier terug.")]
      : [h("button", { class: "knop", onclick: zetAan }, ic("bel"), "Meldingen aanzetten")]));
  };
  teken();
  return kaart;
}
// Schakelaars per soort melding (gelden voor al je toestellen)
function meldSoortenKeuze() {
  return h("fieldset", { class: "meldsoorten" }, h("legend", {}, "Welke meldingen?"),
    h("p", { class: "klein" }, "Herinneringen en deadlines krijg je altijd. Deze kan je apart aan- of uitzetten (geldt voor al je toestellen):"),
    ...MELDSOORTEN.map(m => {
      const vink = h("input", { type: "checkbox", checked: meldSoortAan(m.k) || null });
      vink.addEventListener("change", () => { zetMeldSoort(m.k, vink.checked); toast("✓ Opgeslagen"); });
      return h("label", { class: "meldsoort" }, vink, h("span", {}, h("strong", {}, m.naam), h("span", { class: "klein" }, m.uitleg)));
    }));
}
// ---------- Meldingen als Coffee! gesloten is (pushdienst) ----------
// Je eigen pushdienst (Cloudflare Worker, tools/pushdienst/) verstuurt op het juiste moment een versleuteld seintje.
// In je gegevensbestand: instellingen → { id: "pushdienst", url, geheim } en per toestel { id: "pushtoestel-…", soort: "pushtoestel",
// endpoint, p256dh, auth, naam }. Elk open toestel stuurt de planning van de komende 14 dagen door, per toestel versleuteld.
const pushDienst = () => (D.data().instellingen || []).find(i => i.id === "pushdienst" && !i.verwijderd && i.url && i.geheim) || null;
const pushToestellen = () => (D.data().instellingen || []).filter(i => i.soort === "pushtoestel" && !i.verwijderd && i.endpoint);
let ditPushToestel = null;            // { endpoint, … } als dit toestel aangemeld is
const pushBedientDitToestel = () => !!(pushDienst() && ditPushToestel && pushToestellen().some(t => t.endpoint === ditPushToestel.endpoint) && pushStaat.ok);
const pushStaat = { ok: false, laatste: 0, fout: null, gepland: null };
function toestelNaam() {
  const ua = navigator.userAgent;
  const soort = /Android/i.test(ua) ? "Android-gsm" : /iPhone|iPad/i.test(ua) ? "iPhone of iPad" : /Windows/i.test(ua) ? "Windows-computer" : /Mac/i.test(ua) ? "Mac" : "Computer";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  return soort + (browser ? " (" + browser + ")" : "");
}
function pushSectie(zeg) {
  const vak = h("div", { class: "push-sectie" });
  const teken = async () => {
    const dienst = pushDienst();
    const kop = h("h4", {}, "Ook als Coffee! gesloten is");
    if (!dienst) {
      const veld = h("input", { type: "url", placeholder: "https://coffee-push.….workers.dev", "aria-label": "Adres van je pushdienst", class: "breed" });
      vak.replaceChildren(kop,
        h("p", { class: "klein" }, "Met je eigen pushdienst krijg je meldingen zoals bij elke andere app, ook als Coffee! dicht is. " +
          "De tekst van elke melding wordt op dit toestel versleuteld: de pushdienst ziet enkel wanneer hij een seintje moet sturen. " +
          "Hoe je hem maakt, staat in de uitleg in Coffee! op GitHub (tools/pushdienst/UITLEG.md)."),
        h("div", { class: "rij-tijden" }, h("label", {}, "Adres van je pushdienst", veld),
          h("button", { class: "knop", onclick: async () => {
            const url = veld.value.trim().replace(/\/+$/, "");
            if (!/^https:\/\/[^/]+$/.test(url)) return zeg("fout", "Plak het adres van je pushdienst, bv. https://coffee-push.jouwnaam.workers.dev");
            const geheim = PU.b64url(crypto.getRandomValues(new Uint8Array(32)));
            try { await PU.koppel(url, geheim); }
            catch (e) { return zeg("fout", "Koppelen lukte niet: " + (e.message || e) + ". Klopt het adres?"); }
            D.wijzig(g => { g.instellingen = g.instellingen || []; const x = g.instellingen.find(i => i.id === "pushdienst");
              if (x) Object.assign(x, { url, geheim, verwijderd: false, gewijzigd: Date.now() }); else g.instellingen.push({ id: "pushdienst", url, geheim, gewijzigd: Date.now() }); },
              { label: "pushdienst gekoppeld" });
            zeg("ok", "Pushdienst gekoppeld. Meld nu dit toestel aan.");
            teken();
          } }, "Koppelen")));
      return;
    }
    const toestellen = pushToestellen();
    const hier = ditPushToestel && toestellen.find(t => t.endpoint === ditPushToestel.endpoint);
    vak.replaceChildren(...[kop,
      h("p", { class: "klein" }, hier ? "✓ Dit toestel krijgt meldingen, ook als Coffee! gesloten is." :
        "Meld dit toestel aan om meldingen te krijgen als Coffee! gesloten is. Doe dat op elk toestel waarop je meldingen wil (gsm en pc)."),
      toestellen.length ? h("ul", { class: "push-toestellen" }, toestellen.map(t => h("li", {},
        ic("scherm"), " ", t.naam || "Toestel", t === hier ? h("span", { class: "minichip" }, "dit toestel") : null,
        h("button", { type: "button", class: "minichip uit-blok", title: "Toestel verwijderen", "aria-label": "Toestel verwijderen", onclick: async () => {
          if (t === hier) { try { await PU.meldToestelAf(); } catch (e) { /* niets */ } ditPushToestel = null; }
          D.wijzig(g => { const x = g.instellingen.find(i => i.id === t.id); if (x) { x.verwijderd = true; x.gewijzigd = Date.now(); } }, { label: "toestel verwijderd" });
          teken();
        } }, "✕")))) : null,
      pushStaat.fout ? h("p", { class: "melding fout" }, "Laatste keer doorsturen mislukte: " + pushStaat.fout) :
        pushStaat.laatste ? h("p", { class: "klein" }, "Planning doorgestuurd om " + new Date(pushStaat.laatste).toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit" }) +
          (pushStaat.gepland != null ? " (" + pushStaat.gepland + (pushStaat.gepland === 1 ? " melding" : " meldingen") + " gepland)" : "") + ".") : null,
      h("div", { class: "knoppen" },
        hier ? h("button", { class: "knop", onclick: async () => {
          try {
            const inhoud = await PU.versleutel(JSON.stringify({ titel: "Testmelding via je pushdienst", tekst: "Zo komen je herinneringen ook binnen als Coffee! gesloten is.", tag: "coffee-pushtest", weergave: "nu" }), hier);
            const r = await PU.stuurNu(dienst.url, dienst.geheim, [{ id: "test-" + Date.now(), wanneer: Date.now(), endpoint: hier.endpoint, inhoud, ttl: 300 }]);
            const st = r.resultaat && r.resultaat[0] && r.resultaat[0].status;
            zeg(st >= 200 && st < 300 ? "ok" : "fout", st >= 200 && st < 300 ? "Testmelding verstuurd: ze verschijnt binnen enkele seconden." : "De pushdienst kon de melding niet bezorgen (code " + st + "). Meld dit toestel opnieuw aan.");
          } catch (e) { zeg("fout", "Testmelding lukte niet: " + (e.message || e)); }
        } }, ic("bel"), "Testmelding via pushdienst")
        : h("button", { class: "knop", onclick: async () => {
          try { await meldDitToestelAan(dienst); zeg("ok", "Dit toestel is aangemeld."); }
          catch (e) { zeg("fout", "Aanmelden lukte niet: " + (e.message || e)); }
          teken();
        } }, ic("bel"), "Dit toestel aanmelden"),
        h("button", { class: "knop secundair", onclick: () => {
          D.wijzig(g => { const x = g.instellingen.find(i => i.id === "pushdienst"); if (x) { x.verwijderd = true; x.gewijzigd = Date.now(); } }, { label: "pushdienst ontkoppeld" });
          teken();
        } }, "Pushdienst ontkoppelen"))].filter(Boolean));
  };
  vak.replaceChildren(h("h4", {}, "Ook als Coffee! gesloten is"), h("p", { class: "klein" }, "Laden…"));
  // Hoe staat het bij de pushdienst zelf? Een melding die al minuten klaarstaat = de pushdienst kijkt niet elke minuut (Cron Trigger ontbreekt)
  const dienstStaat = async () => {
    const dienst = pushDienst();
    if (!dienst) return;
    let regel;
    try {
      const st = await PU.status(dienst.url, dienst.geheim);
      const achter = st.volgende != null && Date.now() - st.volgende > 3 * 60000;
      regel = achter
        ? h("p", { class: "melding fout" }, "Je pushdienst verstuurt niets op tijd. Zet in Cloudflare bij je worker de Cron Trigger aan: " +
            "Settings → Trigger Events → Add → Cron Triggers, vul * * * * * in (vijf sterretjes met een spatie ertussen) en bewaar.")
        : h("p", { class: "klein" }, "Bij je pushdienst: " + (st.gepland === 1 ? "1 melding" : st.gepland + " meldingen") + " klaar" +
            (st.volgende ? ", de eerste op " + new Date(st.volgende).toLocaleString("nl-BE", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "") + ".");
    } catch (e) { regel = h("p", { class: "melding fout" }, "Je pushdienst antwoordt niet: " + (e.message || e)); }
    vak.querySelector(".dienst-staat")?.remove();
    regel.classList.add("dienst-staat");
    vak.querySelector(".knoppen")?.before(regel);
  };
  PU.huidigToestel().then(t => { ditPushToestel = t; }).catch(() => {}).finally(async () => { await teken(); await stuurPushPlan().catch(() => {}); dienstStaat(); });
  return vak;
}
async function meldDitToestelAan(dienst) {
  const t = await PU.meldToestelAan(dienst.url);
  const id = await PU.toestelId(t.endpoint);
  ditPushToestel = t;
  D.wijzig(g => {
    g.instellingen = g.instellingen || [];
    const x = g.instellingen.find(i => i.id === id);
    const nieuw = { id, soort: "pushtoestel", ...t, naam: toestelNaam(), verwijderd: false, gewijzigd: Date.now() };
    if (x) Object.assign(x, nieuw); else g.instellingen.push(nieuw);
  }, { label: "toestel aangemeld" });
  await stuurPushPlan(true);
}

// De meldingen van de komende 14 dagen: [{ id, wanneer (ms), titel, tekst, tag, weergave }]
const PUSH_DAGEN = 14, PUSH_OCHTEND = 7 * 60;
// ---------- Extra meldingen (dec. 2026, keuze Joppe: elk apart aan/uit) ----------
// ochtend = 7.15 u. op een schooldag: wat vandaag speciaal is (poetsvrouw, zwemmen, huiswerkdag, toets, speciale dag)
// avond   = 19.30 u. de avond vóór een schooldag: lessen van morgen die nog leeg zijn + to-do's van vandaag die nog open staan
// todo    = bij de start van een ingepland moment: welke to-do's je dan wilde doen
// Gedeeld via het gegevensbestand (instellingen → { id: "meldsoorten", ochtend, avond, todo }), want de planning voor de
// pushdienst wordt gemaakt door het toestel dat open staat, voor al je toestellen samen. Nooit namen van leerlingen in een melding.
const MELDSOORTEN = [
  { k: "ochtend", naam: "Ochtendmelding", uitleg: "Op schooldagen om 7.15 u.: wat vandaag speciaal is (poetsvrouw, zwemmen, huiswerkdag, toets of dictee, speciale dag)." },
  { k: "avond", naam: "Avondmelding", uitleg: "De avond vóór een schooldag om 19.30 u.: lessen van morgen die nog leeg zijn en to-do's van vandaag die nog niet afgevinkt zijn." },
  { k: "todo", naam: "Tijd voor je to-do", uitleg: "Bij het begin van een moment waarin je een to-do ingepland hebt." }
];
const OCHTEND_MIN = 7 * 60 + 15, AVOND_MIN = 19 * 60 + 30, STIL_VANAF = 21 * 60 + 30, STIL_TOT = 7 * 60;
function meldSoorten() { return (D.data().instellingen || []).find(i => i.id === "meldsoorten" && !i.verwijderd) || {}; }
const meldSoortAan = (k) => meldSoorten()[k] !== false;
function zetMeldSoort(k, aan) {
  D.wijzig(g => {
    g.instellingen = g.instellingen || [];
    let x = g.instellingen.find(i => i.id === "meldsoorten");
    if (!x) { x = { id: "meldsoorten" }; g.instellingen.push(x); }
    x[k] = !!aan; x.gewijzigd = Date.now(); delete x.verwijderd;
  }, { label: "meldingen aangepast" });
}
// Een schooldag: maandag–vrijdag, met een weekdocument, geen vakantieweek en geen vrije dag. Geeft de dag (zonder vervallen uren) of null.
async function schooldag(d) {
  if (weekdagVan(d) > 4) return null;
  const week = W.weekVoorDatum(staat.weken, d);
  if (!week || week.vakantie || isVakantieweek(d) || isVrijeDag(bijzondereDag(d))) return null;
  try { return echteDag((await dagenVan(week)).find(x => x.weekdag === weekdagVan(d)), d) || null; } catch (e) { return null; }
}
const legeLes = (r) => r.soort === "les" && !r.idem && !weergaveRij(r).onderwerp;
async function extraMeldingen(aantal = PUSH_DAGEN) {
  const uit = [], start = W.middernacht(nu());
  const op = (d, min) => { const x = new Date(d); x.setHours(0, min, 0, 0); return x.getTime(); };
  const open = todos().filter(t => !t.klaar && !t.verwijderd);
  for (let i = 0; i < aantal; i++) {
    const d = W.plusDagen(start, i), iso = W.isoDatum(d);
    const dag = await schooldag(d);
    if (dag && meldSoortAan("ochtend")) {
      const delen = [], rijen = dag.rijen || [];
      const b = bijzondereDag(d);
      if (b && b.soort === "speciaal") delen.push(b.titel + (deelTekst(b) ? " (" + deelTekst(b) + ")" : ""));
      for (const r of rijen) if (isPoetsuur(r, d)) delen.push("Poetsvrouw om " + W.tijdTekst(r.start) + ": alles op voorhand opruimen");
      for (const r of rijen) if (r.halfP && isZwemweek(d) === true) delen.push("Zwemmen om " + W.tijdTekst(r.start));
      if (weekdagVan(d) === 0) delen.push("Huiswerkdag taal");
      if (weekdagVan(d) === 3) delen.push("Huiswerkdag rekenen");
      for (const r of rijen) if (isToetsLes(r)) delen.push((/dictee/i.test(toetsTekst(r)) ? "Dictee" : "Toets") + " " + vakVoluit(r.vak) + " om " + W.tijdTekst(r.start));
      if (delen.length) uit.push({ id: "ochtend-" + iso + "-" + delen.join("|"), wanneer: op(d, OCHTEND_MIN), tag: "coffee-ochtend-" + iso, weergave: "nu",
        titel: delen.length === 1 ? "Vandaag: " + delen[0] : "Vandaag op school", tekst: delen.length === 1 ? "Fijne dag!" : delen.join(" · ") });
    }
    if (meldSoortAan("avond") && await schooldag(W.plusDagen(d, 1))) {
      const morgen = await schooldag(W.plusDagen(d, 1));
      const leeg = (morgen.rijen || []).filter(legeLes).length;
      const nogOpen = open.filter(t => t.gepland && t.gepland.datum === iso && t.gepland.start < AVOND_MIN).length;
      const delen = [];
      if (leeg) delen.push(leeg === 1 ? "Morgen is 1 les nog leeg" : "Morgen zijn " + leeg + " lessen nog leeg");
      if (nogOpen) delen.push(nogOpen === 1 ? "1 to-do van vandaag is nog niet afgevinkt" : nogOpen + " to-do's van vandaag zijn nog niet afgevinkt");
      if (delen.length) uit.push({ id: "avond-" + iso + "-" + leeg + "-" + nogOpen, wanneer: op(d, AVOND_MIN), tag: "coffee-avond-" + iso,
        weergave: leeg ? "week" : "todo", titel: delen[0], tekst: delen[1] || (leeg ? "Bekijk ze in Week" : "Bekijk ze bij je to-do's") });
    }
    if (meldSoortAan("todo")) {
      const perSlot = new Map();
      for (const t of open.filter(t => t.gepland && t.gepland.datum === iso)) {
        const k = t.gepland.start;
        if (!perSlot.has(k)) perSlot.set(k, []);
        perSlot.get(k).push(t);
      }
      for (const [min, lijst] of perSlot) {
        if (min < STIL_TOT || min >= STIL_VANAF) continue;
        const g = lijst[0].gepland, rest = T.opVolgorde((a, b) => a.aangemaakt - b.aangemaakt);
        const gesorteerd = lijst.slice().sort(rest);
        uit.push({ id: "todo-" + iso + "-" + min + "-" + gesorteerd.map(t => t.id).join(","), wanneer: op(d, min), tag: "coffee-todo-" + iso + "-" + min, weergave: "todo",
          titel: gesorteerd.length === 1 ? "Tijd voor: " + gesorteerd[0].tekst : "Tijd voor " + gesorteerd.length + " to-do's",
          tekst: (g.titel ? g.titel + ", " : "") + W.tijdTekst(min) + (gesorteerd.length > 1 ? ": " + gesorteerd.map(t => t.tekst).join(" · ") : "") });
      }
    }
  }
  return uit;
}
// Terwijl Coffee! open staat: de extra meldingen van vandaag op hun moment (tot 15 min. te laat)
async function controleerExtraMeldingen() {
  if (staat.testtijd || !staat.gebruiker || !staat.weken) return;
  const t = nu().getTime(), iso = W.isoDatum(nu());
  const gehad = gemeld();
  const nieuw = (await extraMeldingen(1)).filter(x => x.wanneer <= t && t - x.wanneer < 15 * 60000 && !gehad[x.tag]);
  if (!nieuw.length) return;
  for (const x of nieuw) gehad[x.tag] = iso;
  bewaarGemeld(gehad, iso);
  for (const x of nieuw) meld(x.titel, x.tekst, { tag: x.tag, weergave: x.weergave,
    actie: staat.weergave === x.weergave ? null : { tekst: "Bekijken", doe: () => { staat.weergave = x.weergave; toon(); } } });
}

async function bouwPushPlan() {
  const n = nu(), vanaf = n.getTime() + 30000, uit = [];
  const op = (iso, min) => { const d = W.vanIso(iso); d.setHours(0, min, 0, 0); return d.getTime(); };
  const vandaag = W.isoDatum(n), grens = W.isoDatum(W.plusDagen(n, PUSH_DAGEN - 1));
  const eigen = eigenHerinneringen().filter(x => x.datum >= vandaag && x.datum <= grens);
  for (const x of eigen.filter(x => x.tijd != null))
    uit.push({ id: "h-" + x.id + "-" + x.datum + "-" + x.tijd, wanneer: op(x.datum, x.tijd), titel: "Niet vergeten: " + x.tekst, tekst: herinneringTijd(x), tag: "coffee-h-" + x.id, weergave: "nu" });
  const heleDag = new Map();
  for (const x of eigen.filter(x => x.tijd == null)) { if (!heleDag.has(x.datum)) heleDag.set(x.datum, []); heleDag.get(x.datum).push(x); }
  for (const [iso, lijst] of heleDag)
    uit.push({ id: "heledag-" + iso + "-" + lijst.map(x => x.id).join(","), wanneer: op(iso, PUSH_OCHTEND), tag: "coffee-heledag-" + iso, weergave: "nu",
      titel: lijst.length === 1 ? "Vandaag niet vergeten: " + lijst[0].tekst : "Vandaag niet vergeten", tekst: lijst.length === 1 ? "Herinnering voor vandaag" : lijst.map(x => x.tekst).join(" · ") });
  // rode regels uit je weekagenda, bij het begin van het lesuur
  const perUur = new Map();
  for (const x of await komendeHerinneringen(PUSH_DAGEN)) {
    const k = x.datum + "|" + x.tijd;
    if (x.tijd == null) continue;
    if (!perUur.has(k)) perUur.set(k, []);
    perUur.get(k).push(x);
  }
  for (const [k, lijst] of perUur) {
    const [iso, tijd] = k.split("|"), rij = lijst[0].rij;
    const wanneer = W.tijdTekst(Number(tijd)) + (rij && rij.soort === "les" ? " " + hoofdletter(vakVoluit(rij.vak)) : "");
    uit.push({ id: "agenda-" + k, wanneer: op(iso, Number(tijd)), tag: "coffee-agenda-" + iso + "-" + tijd, weergave: "nu",
      titel: lijst.length === 1 ? "Niet vergeten: " + lijst[0].tekst : "Niet vergeten", tekst: lijst.length === 1 ? wanneer : wanneer + ": " + lijst.map(x => x.tekst).join(" · ") });
  }
  // deadlines: elke ochtend dat er een deadline nadert
  for (let i = 0; i < PUSH_DAGEN; i++) {
    const iso = W.isoDatum(W.plusDagen(n, i)), moment = new Date(op(iso, PUSH_OCHTEND));
    const lijst = T.deadlineNadert(todos(), moment, deadlineDagen());
    if (!lijst.length) continue;
    const laat = lijst.filter(t => T.dagenTot(t.deadline, moment) <= 0).length;
    uit.push({ id: "deadline-" + iso, wanneer: moment.getTime(), tag: "coffee-deadline-" + iso, weergave: "todo",
      titel: lijst.length === 1 ? "Deadline nadert: " + lijst[0].tekst : lijst.length + " to-do's met een deadline die nadert",
      tekst: laat ? (laat === 1 ? "1 ervan is vandaag of al te laat" : laat + " ervan zijn vandaag of al te laat") : "Binnen " + deadlineDagen() + " dagen" });
  }
  uit.push(...await extraMeldingen());
  return uit.filter(x => x.wanneer > vanaf).sort((a, b) => a.wanneer - b.wanneer);
}

// De planning versleutelen (per toestel) en naar je pushdienst sturen. Enkel als er iets veranderde (of na 6 uur).
const PUSH_VORIGE = "coffee_push_plan";
let pushBezig = null, pushTimer = null;
function planPushSturen(ms = 3000) { clearTimeout(pushTimer); pushTimer = setTimeout(() => { pushTimer = null; stuurPushPlan(); }, ms); }
// Coffee! gaat naar de achtergrond of dicht (gsm op slot, andere app) terwijl er nog een wijziging moet vertrekken: meteen doorsturen
function pushNuAlsNodig() { if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; stuurPushPlan(); } }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") pushNuAlsNodig(); });
window.addEventListener("pagehide", pushNuAlsNodig);
async function stuurPushPlan(altijd = false) {
  if (pushBezig) return pushBezig;
  pushBezig = (async () => {
    const dienst = pushDienst();
    if (!dienst || staat.testtijd || !staat.gebruiker) return;
    try {
      if (!ditPushToestel) ditPushToestel = await PU.huidigToestel().catch(() => null);
      let toestellen = pushToestellen();
      if (!toestellen.length) return;
      const plan = await bouwPushPlan();
      const vingerafdruk = JSON.stringify([dienst.url, toestellen.map(t => t.endpoint), plan]);
      let vorige = {};
      try { vorige = JSON.parse(localStorage.getItem(PUSH_VORIGE) || "{}"); } catch (e) { /* niets */ }
      if (!altijd && vorige.v === vingerafdruk && Date.now() - vorige.t < 6 * 3600e3) { pushStaat.ok = true; return; }
      // toestellen die de pushdienst als "verlopen" meldde (bv. Coffee! verwijderd van de gsm): niet meer gebruiken
      try {
        const st = await PU.status(dienst.url, dienst.geheim);
        const weg = toestellen.filter(t => (st.verlopen || []).includes(t.endpoint));
        if (weg.length) {
          D.wijzig(g => weg.forEach(t => { const x = g.instellingen.find(i => i.id === t.id); if (x) { x.verwijderd = true; x.gewijzigd = Date.now(); } }), { label: "verlopen toestel verwijderd" });
          toestellen = pushToestellen();
        }
      } catch (e) { /* status is niet nodig om door te sturen */ }
      const items = [];
      for (const x of plan) for (const t of toestellen) {
        items.push({ id: x.id + "@" + t.id, wanneer: x.wanneer, endpoint: t.endpoint, ttl: 3600,
          inhoud: await PU.versleutel(JSON.stringify({ titel: x.titel, tekst: x.tekst, tag: x.tag, weergave: x.weergave }), t) });
      }
      const r = await PU.stuurPlan(dienst.url, dienst.geheim, items);
      try { localStorage.setItem(PUSH_VORIGE, JSON.stringify({ v: vingerafdruk, t: Date.now() })); } catch (e) { /* niets */ }
      Object.assign(pushStaat, { ok: true, laatste: Date.now(), fout: null, gepland: plan.length });
    } catch (e) {
      Object.assign(pushStaat, { ok: false, fout: e.message || String(e) });
      console.warn("Planning naar de pushdienst mislukt", e);
    }
  })().finally(() => { pushBezig = null; });
  return pushBezig;
}
D.opWijziging((wat) => { if (wat === "gewijzigd" || wat === "geladen") planPushSturen(); });
setInterval(() => stuurPushPlan(), 30 * 60 * 1000);

function agendaKaart(zeg) {
  const inst = staat.inst;
  const kaart = h("section", { class: "kaart" }, h("h3", {}, "Google Agenda"));
  const uitleg = h("p", { class: "klein" }, "Je afspraken (vergaderingen, MDO's, oudercontacten …) verschijnen in Nu en in de tijdlijn van de dag, " +
    "en blokkeren de momenten waarop je to-do's inplant. Coffee! leest je agenda enkel (het kan er niets in veranderen) en bewaart je afspraken nergens: " +
    "ze staan alleen in het geheugen van dit tabblad. Afspraken die in Google Agenda op “beschikbaar” staan, blokkeren niets.");
  const teken = async () => {
    const delen = [uitleg];
    if (!G.agendaAan()) {
      delen.push(h("button", { class: "knop", onclick: async () => {
        G.zetAgenda(true);
        try {
          await G.meldAan();
          if (G.agendaWerdGeweigerd() || !G.agendaToegestaan()) { G.zetAgenda(false); zeg("fout", "Google gaf geen toegang tot je agenda. Vink in het venstertje van Google ook “Agenda's bekijken” aan."); }
          else { afsprakenStaat.promise = null; zeg("ok", "Google Agenda staat aan."); }
        } catch (e) { G.zetAgenda(false); zeg("fout", e.message || "Toestemming niet gekregen."); }
        teken();
      } }, ic("kalender"), "Google Agenda koppelen"),
      h("p", { class: "klein" }, "Google vraagt dan één keer extra toestemming (“Agenda's bekijken”)."));
    } else if (!G.agendaToegestaan()) {
      delen.push(h("p", { class: "klein" }, "Nog geen toestemming van Google."),
        h("button", { class: "knop", onclick: async () => { try { await G.meldAan(); } catch (e) { /* hieronder */ } if (!G.agendaToegestaan()) { G.zetAgenda(false); zeg("fout", "Geen toegang tot je agenda gekregen."); } else { afsprakenStaat.promise = null; zeg("ok", "Google Agenda staat aan."); } teken(); } }, "Toestemming geven"),
        h("button", { class: "knop secundair", onclick: () => { G.zetAgenda(false); teken(); } }, "Uitzetten"));
    } else {
      delen.push(h("p", { class: "klein" }, "✓ Gekoppeld. Welke agenda's toont Coffee!?"));
      const lijst = h("div", { class: "agenda-keuze" }, h("p", { class: "laden" }, "Agenda's laden…"));
      delen.push(lijst, h("button", { class: "knop secundair", onclick: () => { G.zetAgenda(false); afsprakenStaat.promise = null; zeg("ok", "Google Agenda staat uit."); teken(); } }, "Uitzetten"));
      G.agendaKalenders().then(ks => {
        const gekozen = new Set(agendaKalenderIds());
        const isGekozen = (k) => gekozen.has(k.id) || (k.primair && gekozen.has("primary"));
        lijst.replaceChildren(...ks.map(k => {
          const vink = h("input", { type: "checkbox", checked: isGekozen(k) || null });
          vink.addEventListener("change", () => {
            const ids = ks.filter(x => x === k ? vink.checked : isGekozen(x)).map(x => x.id);
            inst.agendaKalenders = ids.length ? ids : ["primary"]; bewaarInstellingen();
            gekozen.clear(); agendaKalenderIds().forEach(i => gekozen.add(i));
            afsprakenStaat.promise = null; toast("✓ Opgeslagen");
          });
          return h("label", { class: "agenda-kalender" }, vink, k.kleur ? h("span", { class: "kalender-kleur", style: "background:" + k.kleur, "aria-hidden": "true" }) : null, " " + k.naam + (k.primair ? " (je eigen agenda)" : ""));
        }));
      }).catch(e => lijst.replaceChildren(h("p", { class: "melding fout" }, "Je agenda's konden niet geladen worden: " + (e.message || e) +
        (/not been used|disabled/i.test(e.message || "") ? " Zet in je Google Cloud-project de “Google Calendar API” aan (API's en services → Bibliotheek)." : ""))));
    }
    kaart.replaceChildren(kaart.firstChild, ...delen);
  };
  teken();
  return kaart;
}

// Instellingen in groepen, met bovenaan snelkoppelingen. Kaarten die niet in de lijst staan, komen bij "Andere".
const INSTEL_GROEPEN = [
  ["agenda", "kalender", "Agenda", ["Agendamap", "Extra lessenmappen (zoeken)", "Zwemmen (½ P)", "Poetsvrouw", "Zachte landing"]],
  ["planning", "afvinken", "To-do's plannen", ["Avondblok", "Deadlines", "Meldingen op dit toestel", "Google Agenda"]],
  ["klas", "grafiek", "Evaluatie en huiswerk", ["Evaluatie: grenzen", "Woordleestoets: grenzen", "Huiswerk"]],
  ["uitzicht", "palet", "Uitzicht", ["Thema"]],
  ["google", "slot", "Google en privacy", ["Google-koppeling", "Coffee! als app", "Privacy"]],
  ["andere", "proef", "Uitproberen", ["Gemelde problemen", "Testtijd", "Stempelkaart-werelden"]]
];
function groepeerInstellingen(doel) {
  const kaarten = [...doel.querySelectorAll(":scope > section.kaart")];
  const titel = (k) => (k.querySelector("h3") || {}).textContent || "";
  const voet = [...doel.children].filter(c => !kaarten.includes(c) && c.tagName !== "H2" && !c.classList.contains("melding"));
  const groepen = INSTEL_GROEPEN.map(([id, icoon, naam, titels]) => ({ id, icoon, naam,
    kaarten: titels.map(t => kaarten.find(k => titel(k) === t)).filter(Boolean) }));
  const rest = kaarten.filter(k => !groepen.some(g => g.kaarten.includes(k)));
  if (rest.length) groepen[groepen.length - 1].kaarten.unshift(...rest);
  // nog niet gekoppeld met Google: dan staat dat bovenaan
  if (!staat.inst.clientId) groepen.unshift(...groepen.splice(groepen.findIndex(g => g.id === "google"), 1));
  const zichtbaar = groepen.filter(g => g.kaarten.length);
  const index = h("nav", { class: "instel-index", "aria-label": "Onderdelen van de instellingen" },
    zichtbaar.map(g => h("a", { href: "#instel-" + g.id, onclick: (e) => { e.preventDefault(); document.getElementById("instel-" + g.id).scrollIntoView({ block: "start" }); } },
      ic(g.icoon), g.naam)));
  const kop = doel.querySelector(":scope > h2"), melding = doel.querySelector(":scope > .melding");
  doel.replaceChildren(kop, index, melding,
    ...zichtbaar.map(g => h("section", { class: "instel-groep", id: "instel-" + g.id, "aria-labelledby": "instel-kop-" + g.id },
      h("h2", { class: "instel-groepkop", id: "instel-kop-" + g.id }, ic(g.icoon), g.naam), ...g.kaarten)),
    ...voet);
}

// Afmelden: sleutel intrekken én alle Coffee!-gegevens op dit toestel wissen (je Drive blijft ongemoeid)
async function afmelden() {
  if (D.heeftOnbewaard()) { toast("Even geduld", "Coffee! bewaart nog je laatste wijziging"); return; }
  // dit toestel krijgt geen meldingen van de pushdienst meer (de browser vergeet zijn adres)
  try { await PU.meldToestelAf(); localStorage.removeItem(PUSH_VORIGE); } catch (e) { /* niets */ }
  G.meldAf();
  D.wisLokaal();
  try { localStorage.removeItem(LEERLIJN_LOKAAL); localStorage.removeItem(SLUIMER); localStorage.removeItem(KLADVERSIE); } catch (e) { /* niets */ }
  await wisWeekGeheugen();
  staat.leerlijn = null; staat.leerlijnGecontroleerd = false;
  try { sessionStorage.clear(); } catch (e) { /* niets */ }
  location.reload();
}

function lokaal(d) {
  const x = new Date(d);
  return W.isoDatum(x) + "T" + W.tijdTekst(W.minutenVan(x));
}

// ---------- To-do's ----------
const STANDAARD_AVOND = { start: "19:30", eind: "21:00" };
const avondInstelling = () => staat.inst.avond || STANDAARD_AVOND;
const tijdMin = (t) => { const [u, m] = t.split(":").map(Number); return u * 60 + m; };
const todos = () => D.data().todos.filter(t => !t.verwijderd);

// Stukken van het scherm die zichzelf verversen als de to-do's veranderen
const levend = new Set();
function levendVak(maak, klasse = "") {
  const el = h("div", { class: "levend" + (klasse ? " " + klasse : "") });
  const vul = () => el.replaceChildren(...[].concat(maak()).filter(Boolean));
  el.vernieuw = vul;
  vul();
  levend.add({ el, vul });
  return el;
}
D.opWijziging(() => {
  for (const v of [...levend]) { if (v.el.isConnected) v.vul(); else levend.delete(v); }
  const n = T.aantalOpen(todos(), nu());
  document.querySelectorAll(".tab-teller").forEach(teller => { teller.textContent = n || ""; teller.classList.toggle("verborgen", !n); });
});

function todoTab(knop) {
  const n = T.aantalOpen(todos(), nu());
  const k = knop("todo", "afvinken", "To-do");
  k.appendChild(h("span", { class: "tab-teller" + (n ? "" : " verborgen"), title: "Nog in te plannen" }, n ? String(n) : ""));
  return k;
}

function slotTekst(slot, kort = false) {
  const d = W.vanIso(slot.datum);
  const vandaag = W.isoDatum(nu()), morgen = W.isoDatum(W.plusDagen(nu(), 1));
  const dag = slot.datum === vandaag ? "Vandaag" : slot.datum === morgen ? "Morgen" : datumTekst(d, { weekday: kort ? "short" : "long", day: "numeric", month: "short" });
  if (slot.soort === "weekend") return slot.datum === vandaag || slot.datum === morgen ? dag + " (" + slot.titel.toLowerCase() + ")" : dag;
  if (slot.soort === "vrijedag") return dag + " (" + slot.titel.toLowerCase() + ")";
  if (slot.soort === "woensdag") return dag + " namiddag";
  if (slot.soort === "landing") return dag + " " + W.tijdTekst(slot.start) + ", zachte landing";
  const wat = slot.soort === "avond" ? "avond" : slot.titel;
  return dag + " " + W.tijdTekst(slot.start) + ", " + wat;
}

function wijzigTodo(id, fn) {
  D.wijzig(g => { const t = g.todos.find(x => x.id === id); if (t) { fn(t); t.gewijzigd = Date.now(); } });
}

// Afvinken in één stap (zo maakt Ctrl+Z alles in één keer ongedaan); bij een herhalende to-do komt meteen de volgende keer klaar
function zetVolgende(g, v) {
  if (!v) return;
  const i = g.todos.findIndex(x => x.id === v.id);
  if (i < 0) g.todos.push(v);
  else if (g.todos[i].verwijderd) g.todos[i] = v;   // eerder ongedaan gemaakt: opnieuw aanmaken
}
function vinkAf(id) {
  D.wijzig(g => {
    const x = g.todos.find(y => y.id === id);
    if (!x) return;
    x.klaar = true; x.klaarOp = Date.now(); x.gewijzigd = Date.now();
    zetVolgende(g, T.volgendeVan(x, nu()));
  });
}
function slaOver(id) {
  const st = D.wijzig(g => {
    const x = g.todos.find(y => y.id === id);
    if (!x) return;
    x.verwijderd = true; x.gewijzigd = Date.now();
    zetVolgende(g, T.volgendeVan(x, nu()));
  }, { label: "keer overgeslagen" });
  const v = st && T.volgendeVan(todos().find(x => x.id === id) || {}, nu());
  toast("Deze keer overgeslagen", v ? "Volgende keer: " + datumTekst(W.vanIso(v.deadline), { weekday: "long", day: "numeric", month: "long" }) : null, 0,
    { tekst: "Ongedaan maken", icoon: "ongedaan", doe: maakOngedaan });
}

// Deadline als chipje: rood = vandaag of te laat, abrikoos (deadline-chip) = binnenkort (binnen de ingestelde dagen), anders gewoon
const deadlineDagen = () => Number.isFinite(staat.inst.deadlineDagen) ? staat.inst.deadlineDagen : 3;
function deadlineChip(deadline) {
  const n = T.dagenTot(deadline, nu());
  const datum = datumTekst(W.vanIso(deadline), { weekday: "short", day: "numeric", month: "short" });
  const wanneer = n < 0 ? (n === -1 ? "gisteren" : -n + " dagen te laat") : n === 0 ? "vandaag" : n === 1 ? "morgen" : n <= deadlineDagen() ? "nog " + n + " dagen" : null;
  const klasse = n <= 0 ? " rood" : n <= deadlineDagen() ? " deadline-chip" : "";
  return h("span", { class: "minichip" + klasse, title: "Deadline " + datum }, ic("wekker"), datum + (wanneer ? " · " + wanneer : ""));
}

// Herhalen kiezen: niet / elke week op … / om de … dagen / elke maand op dag …
// deadlineVeld (optioneel): bij "elke week" en "elke maand" volgt de keuze de deadline als je die eerst invult.
function herhaalKiezer(huidig = null, deadlineVeld = null) {
  const soort = h("select", { "aria-label": "Herhalen" },
    h("option", { value: "" }, "Niet herhalen"), h("option", { value: "week" }, "Elke week op"),
    h("option", { value: "dagen" }, "Om de"), h("option", { value: "maand" }, "Elke maand op dag"));
  const basis = () => deadlineVeld && deadlineVeld.value ? W.vanIso(deadlineVeld.value) : nu();
  const weekdag = h("select", { "aria-label": "Weekdag" }, DAGNAAM.map((d, i) => h("option", { value: String(i) }, d)));
  const n = h("input", { type: "number", min: "1", max: "365", value: "14", class: "getal-kort", "aria-label": "Aantal dagen" });
  const dag = h("input", { type: "number", min: "1", max: "31", value: String(basis().getDate()), class: "getal-kort", "aria-label": "Dag van de maand" });
  weekdag.value = String(weekdagVan(basis()));
  if (huidig) {
    soort.value = huidig.soort;
    if (huidig.soort === "week") weekdag.value = String(huidig.weekdag);
    if (huidig.soort === "dagen") n.value = String(huidig.n);
    if (huidig.soort === "maand") dag.value = String(huidig.dag);
  }
  const extra = h("span", { class: "herhaal-extra" });
  const pas = () => {
    const v = soort.value;
    extra.replaceChildren(...(v === "week" ? [weekdag] : v === "dagen" ? [n, " dagen"] : v === "maand" ? [dag] : []));
  };
  soort.addEventListener("change", pas);
  if (deadlineVeld) deadlineVeld.addEventListener("change", () => {
    if (!deadlineVeld.value) return;
    if (soort.value !== "week") weekdag.value = String(weekdagVan(W.vanIso(deadlineVeld.value)));
    if (soort.value !== "maand") dag.value = String(W.vanIso(deadlineVeld.value).getDate());
  });
  pas();
  return {
    el: h("label", { class: "klein herhaal-kiezer" }, ic("herhalen"), soort, extra),
    waarde: () => {
      const v = soort.value;
      if (v === "week") return { soort: "week", weekdag: Number(weekdag.value) };
      if (v === "dagen") return { soort: "dagen", n: Math.max(1, Math.min(365, Math.round(Number(n.value)) || 1)) };
      if (v === "maand") return { soort: "maand", dag: Math.max(1, Math.min(31, Math.round(Number(dag.value)) || 1)) };
      return null;
    },
    zet: (w) => { soort.value = w ? w.soort : ""; pas(); }
  };
}

function todoItem(t, opties = {}) {
  const li = h("li", { class: "todo" + (t.klaar ? " klaar" : "") + (moetOplichten(t.id) ? " licht-op" : ""), "data-id": t.id });
  const vink = h("input", { type: "checkbox", "aria-label": "Klaar", checked: t.klaar || null });
  vink.addEventListener("change", () => {
    if (!vink.checked) { wijzigTodo(t.id, x => { x.klaar = false; x.klaarOp = null; }); return; }
    // eerst feest, dan pas de lijst bijwerken (anders verdwijnt het item midden in de animatie)
    const iso = W.isoDatum(nu());
    const vandaagKlaar = todos().filter(x => x.klaar && x.klaarOp && W.isoDatum(new Date(x.klaarOp)) === iso).length + 1;
    const nogOpenVandaag = todos().filter(x => !x.klaar && x.id !== t.id && x.gepland && x.gepland.datum === iso).length;
    const blokLeeg = t.gepland && T.inBlok(todos(), t.gepland.datum, t.gepland.start, t.gepland.soort).filter(x => !x.klaar && x.id !== t.id).length === 0;
    const allesKlaar = t.gepland && t.gepland.datum === iso && nogOpenVandaag === 0;
    li.classList.add("afvinken");
    vier(vink, allesKlaar ? 2 : blokLeeg ? 1 : 0, vandaagKlaar);
    setTimeout(() => vinkAf(t.id), 700);
  });
  const tekst = h("span", { class: "todo-tekst", tabindex: "0", title: "Klik om aan te passen" }, ...metLinks(t.tekst));
  const bewerk = () => {
    const veld = h("input", { type: "text", value: t.tekst });
    const datum = h("input", { type: "date", value: t.deadline || "", title: "Deadline (mag leeg)" });
    const herh = herhaalKiezer(t.herhaal, datum);
    const klaarMet = (opslaan) => {
      if (opslaan && veld.value.trim()) {
        const hw = herh.waarde();
        wijzigTodo(t.id, x => {
          x.tekst = veld.value.trim();
          x.deadline = datum.value || null;
          if (hw) { x.herhaal = hw; x.reeks = x.reeks || x.id; if (!x.deadline) x.deadline = T.eersteKeer(hw, W.isoDatum(nu())); }
          else { delete x.herhaal; }
        });
      } else D.wijzig(() => {});   // gewoon opnieuw tonen
    };
    veld.addEventListener("keydown", e => { if (e.key === "Enter") klaarMet(true); if (e.key === "Escape") klaarMet(false); });
    li.replaceChildren(h("div", { class: "todo-bewerk" }, veld,
      h("div", { class: "todo-opties" }, h("label", { class: "klein deadline-label" }, "Deadline", datum), herh.el),
      h("div", { class: "knoppen" },
        h("button", { class: "knop klein", onclick: () => klaarMet(true) }, "Opslaan"),
        h("button", { class: "knop klein secundair", onclick: () => klaarMet(false) }, "Annuleren"),
        t.herhaal && !t.klaar ? h("button", { class: "knop klein secundair", title: "Deze keer niet; de volgende keer komt wel",
          onclick: () => slaOver(t.id) }, "Deze keer overslaan") : null,
        h("button", { class: "knop klein secundair gevaar", title: t.herhaal ? "Verwijdert deze to-do en stopt het herhalen" : null,
          onclick: () => wijzigTodo(t.id, x => { x.verwijderd = true; }) }, t.herhaal ? "Verwijderen (stopt herhalen)" : "Verwijderen"))));
    setTimeout(() => veld.focus(), 0);
  };
  tekst.addEventListener("click", (e) => { if (e.target.closest("a")) return; bewerk(); });
  tekst.addEventListener("keydown", e => { if (e.key === "Enter") bewerk(); });

  const extra = [];
  if (t.deadline && !t.klaar) extra.push(deadlineChip(t.deadline));
  if (t.herhaal) extra.push(h("span", { class: "minichip", title: "Herhaalt " + T.herhaalTekst(t.herhaal) }, ic("herhalen"), T.herhaalTekst(t.herhaal)));
  if (!t.klaar && t.gepland && T.isVoorbij(t.gepland, nu())) extra.push(h("span", { class: "minichip rood" }, "Gemist: " + slotTekst(t.gepland, true)));
  const gepland = t.gepland && !T.isVoorbij(t.gepland, nu());
  if (!t.klaar && !opties.inBlok) {
    extra.push(gepland
      ? h("button", { class: "minichip plan", title: "Ander moment kiezen", onclick: () => openInplanner(t) }, ic("kalender"), opties.inGroep ? "Ander moment" : slotTekst(t.gepland, true))
      : h("button", { class: "minichip plan", onclick: () => openInplanner(t) }, ic("kalender"), "Inplannen"));
  }
  li.append(vink, h("div", { class: "todo-midden" }, tekst, extra.length ? h("div", { class: "todo-extra" }, extra) : null));
  if (opties.sleep) {
    li.append(h("button", { type: "button", class: "greep", title: "Sleep om de volgorde te kiezen",
      "aria-label": "Volgorde van \u201c" + t.tekst + "\u201d: slepen, of pijltje omhoog/omlaag" }));
  }
  if (!t.klaar && opties.inBlok) {
    li.append(h("button", { class: "minichip uit-blok", title: "Uit dit blok halen (terug naar 'nog in te plannen')", "aria-label": "Uit dit blok halen",
      onclick: () => wijzigTodo(t.id, x => { x.gepland = null; }) }, "✕"));
  }
  return li;
}

// ---------- Feestje bij een afgevinkte to-do ----------
const AANMOEDIGING = [
  "Afgevinkt! ☕", "Weer eentje minder!", "Lekker bezig!", "Die is van tafel!", "Vers gezet, snel gedaan!",
  "Zo gaat dat!", "Check! ✓", "Hop, volgende!", "Dat smaakt naar meer!", "Opgeruimd staat netjes!"
];
// Confetti in de heldere vakkleuren (hemelblauw, boter, mint, lila, perzik, roze); ook in Espresso, zodat ze oplichten.
const REGENBOOG_KLEUREN = ["#a9cdec", "#e6d38a", "#a8d6ba", "#c6b8e6", "#ebc3a1", "#e8b4c2"];
const feestKleuren = () => ({ deeltjes: ["✨", "⭐", "✓"], kleuren: REGENBOOG_KLEUREN });

// niveau 0 = gewone to-do, 1 = blok leeg, 2 = alles van vandaag klaar
function vier(bron, niveau, aantalVandaag) {
  const minderBeweging = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const r = bron.getBoundingClientRect();
  const x0 = r.left + r.width / 2, y0 = r.top + r.height / 2;
  if (!minderBeweging) {
    bron.classList.remove("pop"); void bron.offsetWidth; bron.classList.add("pop");
    const f = feestKleuren();
    strooi(x0, y0, niveau, f.deeltjes, f.kleuren);
  }
  const tekst = niveau === 2 ? "Alles van vandaag is klaar! 🎉"
    : niveau === 1 ? "Dit blok is helemaal klaar! 🙌"
    : AANMOEDIGING[Math.floor(Math.random() * AANMOEDIGING.length)];
  toast(tekst, aantalVandaag > 1 ? aantalVandaag + " to-do's afgevinkt vandaag" + (aantalVandaag >= 5 ? " 🔥" : "") : null, niveau);
}

// Confetti vanuit één punt (niveau 0, 1 of 2 = steeds uitbundiger)
function strooi(x0, y0, niveau, deeltjes, kleuren) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const aantal = [26, 44, 80][niveau];
  const laag = h("div", { class: "feestlaag", "aria-hidden": "true" });
  document.body.appendChild(laag);
  for (let i = 0; i < aantal; i++) {
    const emoji = Math.random() < 0.35;
    const d = h("span", { class: "deeltje" + (emoji ? " emoji" : "") }, emoji ? deeltjes[Math.floor(Math.random() * deeltjes.length)] : "");
    if (!emoji) {
      d.style.background = kleuren[Math.floor(Math.random() * kleuren.length)];
      if (Math.random() < 0.5) d.style.borderRadius = "2px";
    }
    d.style.left = x0 + "px"; d.style.top = y0 + "px";
    laag.appendChild(d);
    const hoek = Math.random() * Math.PI * 2;
    const kracht = (60 + Math.random() * 120) * (1 + niveau * 0.6);
    const dx = Math.cos(hoek) * kracht, dy = Math.sin(hoek) * kracht - 60 - niveau * 40;
    const draai = (Math.random() - 0.5) * 720;
    d.animate([
      { transform: "translate(-50%, -50%) scale(.4)", opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${draai / 2}deg) scale(1)`, opacity: 1, offset: 0.45 },
      { transform: `translate(calc(-50% + ${dx * 1.25}px), calc(-50% + ${dy + 160 + niveau * 60}px)) rotate(${draai}deg) scale(.8)`, opacity: 0 }
    ], { duration: 900 + Math.random() * 500 + niveau * 250, easing: "cubic-bezier(.15,.7,.35,1)", fill: "forwards" });
  }
  setTimeout(() => laag.remove(), 2200);
}

// ---------- Kleine animaties ----------
// Kort en zacht (± 0,2 s), zodat Coffee! nooit trager aanvoelt. Bij "minder beweging" op het toestel: geen beweging.
const ZACHT = "cubic-bezier(.2, .8, .2, 1)";
const geenBeweging = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// el zacht laten verschijnen, een klein stukje verschoven vanuit (dx, dy)
function schuifIn(el, dx = 0, dy = 0, duur = 200) {
  if (!el || geenBeweging()) return;
  el.animate([{ opacity: 0, transform: "translate(" + dx + "px, " + dy + "px)" }, { opacity: 1, transform: "none" }], { duration: duur, easing: ZACHT });
}
// Even laten oplichten (nieuwe to-do of herinnering, net ingepland): id → tot wanneer. De lijst wordt na een wijziging
// opnieuw getekend; wat dan binnen 0,7 s verschijnt met dit id, krijgt de klasse "licht-op".
const oplichten = new Map();
const lichtOp = (id) => oplichten.set(id, Date.now() + 700);
const moetOplichten = (id) => (oplichten.get(id) || 0) > Date.now();

// Melding onderaan. actie = { tekst, doe } geeft een knop (bv. "Ongedaan maken"); de melding blijft dan wat langer staan.
function toast(hoofd, sub, niveau = 0, actie = null) {
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = h("div", { class: "toast" + (niveau ? " groot" : "") + (actie ? " met-actie" : ""), role: "status", "aria-live": "polite" },
    h("strong", {}, hoofd), sub ? h("span", {}, sub) : null,
    actie ? h("button", { type: "button", class: "toast-knop", onclick: () => { t.remove(); actie.doe(); } }, actie.icoon ? ic(actie.icoon) : null, actie.tekst) : null);
  document.body.appendChild(t);
  const duur = actie ? 6000 : 2400;
  let weg = setTimeout(() => t.classList.add("weg"), duur), uit = setTimeout(() => t.remove(), duur + 500);
  // met de muis erop blijft hij staan
  t.addEventListener("mouseenter", () => { clearTimeout(weg); clearTimeout(uit); t.classList.remove("weg"); });
  t.addEventListener("mouseleave", () => { weg = setTimeout(() => t.classList.add("weg"), 2000); uit = setTimeout(() => t.remove(), 2500); });
  return t;
}

// ---------- Ongedaan maken (Ctrl+Z) en opnieuw doen (Ctrl+Y of Ctrl+Shift+Z) ----------
// Werkt voor alles wat in je gegevensbestand staat (to-do's, herinneringen, punten, huiswerk, stempels, thema's …),
// niet voor wat Coffee! in je Google Doc schreef (dat herstel je in Google Docs zelf: Bewerken → Ongedaan maken).
// Met Ctrl+Z/Ctrl+Y (viaToets): enkel een klein meldingetje met wat er teruggedraaid werd (keuze Joppe).
// Met de knop ↶ (bv. op de gsm, zonder toetsenbord): ook een knop "Opnieuw doen".
function maakOngedaan(viaToets = false) {
  const label = D.ongedaan();
  if (!label) { toast("Niets meer om ongedaan te maken"); return; }
  if (staat.weergave === "instellingen" || staat.weergave === "week" || staat.weergave === "nu") toon();
  if (viaToets === true) toast("Ongedaan: " + label);
  else toast("Ongedaan gemaakt", "Teruggedraaid: " + label, 0, D.kanOpnieuw() ? { tekst: "Opnieuw doen", icoon: "herhalen", doe: doeOpnieuw } : null);
}
function doeOpnieuw(viaToets = false) {
  const label = D.opnieuw();
  if (!label) { toast("Niets om opnieuw te doen"); return; }
  if (staat.weergave === "instellingen" || staat.weergave === "week" || staat.weergave === "nu") toon();
  if (viaToets === true) toast("Opnieuw: " + label);
  else toast("Opnieuw gedaan", hoofdletter(label), 0, { tekst: "Ongedaan maken", icoon: "ongedaan", doe: maakOngedaan });
}
// In een tekstvak doet Ctrl+Z wat het altijd doet (je typwerk terugdraaien); elders maakt het je laatste wijziging ongedaan.
const isTypVak = (el) => !!el && (el.isContentEditable || el.tagName === "TEXTAREA" ||
  (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit|reset|range|color|file)$/i.test(el.type || "")));
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k !== "z" && k !== "y") return;
  if (isTypVak(e.target) || !staat.gebruiker) return;
  e.preventDefault();
  if (k === "y" || (k === "z" && e.shiftKey)) doeOpnieuw(true); else maakOngedaan(true);
});
// Na iets verwijderen: meteen een knop om het terug te halen (handig op de gsm, zonder toetsenbord)
D.opGeschiedenis((soort, s) => {
  document.querySelectorAll(".ongedaan-knop").forEach(k => { k.hidden = !D.kanOngedaan(); if (D.laatsteStap()) k.title = "Ongedaan maken: " + D.laatsteStap().label + " (Ctrl+Z)"; });
  if (soort === "nieuw" && s && /verwijderd$/.test(s.label)) toast(hoofdletter(s.label), null, 0, { tekst: "Ongedaan maken", icoon: "ongedaan", doe: maakOngedaan });
});
function ongedaanKnop(klasse) {
  const st = D.laatsteStap();
  return h("button", { type: "button", class: klasse + " ongedaan-knop", hidden: !D.kanOngedaan() || null,
    title: st ? "Ongedaan maken: " + st.label + " (Ctrl+Z)" : "Ongedaan maken (Ctrl+Z)", "aria-label": "Ongedaan maken", onclick: maakOngedaan }, ic("ongedaan"));
}

function snelToevoegen(plaatshouder, gepland = null) {
  const veld = h("input", { type: "text", class: "snel", placeholder: plaatshouder, "aria-label": plaatshouder });
  const voegToe = () => {
    const tekst = veld.value.trim();
    if (!tekst) return;
    const nt = T.nieuweTodo(tekst, gepland);
    lichtOp(nt.id);
    D.wijzig(g => g.todos.push(nt));
    veld.value = "";
    setTimeout(() => { const nieuw = document.querySelector("input.snel[placeholder='" + plaatshouder.replace(/'/g, "\\'") + "']"); if (nieuw) nieuw.focus(); }, 0);
  };
  veld.addEventListener("keydown", e => { if (e.key === "Enter") voegToe(); });
  return h("div", { class: "snel-rij" }, veld, h("button", { class: "knop klein", onclick: voegToe }, "Toevoegen"));
}

// To-do's van één blok (P, LO of avond), met een veld om er meteen een toe te voegen
function todoBlok(slot) {
  const lijst = levendVak(() => {
    const items = T.inBlok(todos(), slot.datum, slot.start, slot.soort);
    const open = items.filter(t => !t.klaar), klaar = items.filter(t => t.klaar);
    return [
      h("h4", { class: "todo-kop" }, open.length ? "To-do's in dit blok" : "Nog niets gepland in dit blok"),
      open.length || klaar.length ? h("ul", { class: "todolijst" }, open.concat(klaar).map(t => todoItem(t, { inBlok: true }))) : null
    ];
  });
  return h("div", { class: "todo-blok" }, lijst, snelToevoegen("Nieuwe to-do voor dit blok", { ...slot }));
}

// Kaart op het dashboard: alle to-do's die vandaag gepland staan (permanenties, LO, namiddag, avond, weekend)
const SOORT_LABEL = { perm: "P", vrij: "LO" };
const SOORT_ICOON = { landing: "zonsopgang", avond: "maan", woensdag: "zon-wolk", weekend: "zetel", vrijedag: "zon" };
function todoVandaagKaart() {
  return levendVak(() => {
    const iso = W.isoDatum(nu());
    const nuMin = W.minutenVan(nu());
    const vandaag = todos().filter(t => t.gepland && t.gepland.datum === iso && (!t.klaar || (t.klaarOp && W.isoDatum(new Date(t.klaarOp)) === iso)))
      .sort((a, b) => (a.klaar - b.klaar) || a.gepland.start - b.gepland.start || T.opVolgorde((x, y) => x.aangemaakt - y.aangemaakt)(a, b));
    const open = T.aantalOpen(todos(), nu());
    if (!vandaag.length && !open) return null;
    const nogOpen = vandaag.filter(t => !t.klaar).length;
    return h("div", { class: "kaart todo-vandaag" },
      h("h4", {}, ic("afvinken"), "To-do's vandaag", vandaag.length ? h("span", { class: "klein" }, " " + (vandaag.length - nogOpen) + "/" + vandaag.length + " klaar") : null),
      vandaag.length ? h("ul", { class: "todolijst" }, vandaag.map(t => {
        const li = todoItem(t, { inBlok: true });
        const g = t.gepland;
        const bezig = g.start <= nuMin && nuMin < g.eind && g.soort !== "weekend" && g.soort !== "vrijedag";
        const wanneer = g.soort === "weekend" || g.soort === "vrijedag" ? [] : [W.tijdTekst(g.start) + (SOORT_LABEL[g.soort] ? " " + SOORT_LABEL[g.soort] : "")];
        if (SOORT_ICOON[g.soort]) wanneer.push(ic(SOORT_ICOON[g.soort]));
        li.querySelector(".todo-midden").prepend(h("span", { class: "tijd" + (bezig ? " nu" : ""), title: g.titel }, ...wanneer, " "));
        if (!t.klaar && T.isVoorbij(g, nu())) li.classList.add("verlopen");
        return li;
      })) : h("p", { class: "klein" }, "Niets gepland voor vandaag."),
      open ? h("p", { class: "klein" }, h("a", { href: "#", onclick: (e) => { e.preventDefault(); staat.weergave = "todo"; toon(); } },
        open === 1 ? "1 to-do wacht nog op een moment" : open + " to-do's wachten nog op een moment")) : null);
  });
}

// Het vrije blok buiten de schooluren van vandaag: avond, woensdagnamiddag of weekend
function vrijeTijdSlot(n) {
  const wd = weekdagVan(n), iso = W.isoDatum(n);
  const b = bijzondereDag(n);
  if (isVrijeDag(b)) return { datum: iso, start: 0, eind: 24 * 60, soort: "vrijedag", titel: b.titel };
  if (wd >= 5) return { datum: iso, start: 0, eind: 24 * 60, soort: "weekend", titel: wd === 5 ? "Zaterdag" : "Zondag" };
  if (wd === 2) return { datum: iso, start: 13 * 60, eind: 22 * 60, soort: "woensdag", titel: "Woensdagnamiddag" };
  const av = avondInstelling();
  return { datum: iso, start: tijdMin(av.start), eind: tijdMin(av.eind), soort: "avond", titel: "Avond" };
}
function vrijeTijdKaart(n, titel, icoon = "koffie") {
  const slot = vrijeTijdSlot(n);
  const uitleg = slot.soort === "weekend" ? "Plan hier wat je dit weekend wilt doen:" : slot.soort === "vrijedag" ? "Plan hier wat je vandaag wilt doen:" :
    slot.soort === "woensdag" ? "Woensdagnamiddag (13–22 u.):" : "Vanavond, " + W.tijdTekst(slot.start) + "–" + W.tijdTekst(slot.eind) + ":";
  return h("div", { class: "kaart" }, h("h3", {}, ic(icoon), titel), h("p", { class: "klein" }, uitleg), todoBlok(slot));
}

// ---------- Herinneringen ----------
// Twee soorten: de rode regels uit je weekagenda (Google Doc, enkel lezen) en je eigen herinneringen uit Coffee!
// (in je gegevensbestand). Een eigen herinnering staat op een dag, eventueel op een tijdstip of in een les; ze verschijnt
// dan ook bij dat lesuur (in Nu en als je de les openklikt in Week).
const eigenHerinneringen = () => T.herinneringen(D.data());
function eigenVoorRij(rij) {
  if (!rij || !rij.datum || rij.start == null) return [];
  const iso = W.isoDatum(rij.datum);
  return eigenHerinneringen().filter(x => T.hoortBijRij(x, iso, rij));
}
// alle rode regels van een uur: uit het Doc + je eigen
const roodVan = (rij) => (rij.rood || []).concat(eigenVoorRij(rij).map(x => x.tekst));
function herinneringTijd(x) {
  if (x.les) return W.tijdTekst(x.les.start) + (x.les.vak ? " " + hoofdletter(vakVoluit(x.les.vak)) : "");
  return x.tijd != null ? W.tijdTekst(x.tijd) : "hele dag";
}
function verwijderHerinnering(id) {
  D.wijzig(g => { const x = (g.herinneringen || []).find(y => y.id === id); if (x) { x.verwijderd = true; x.gewijzigd = Date.now(); } });
}

// De lesuren van een dag (voor "in een les"); leeg als er geen weekagenda is
async function urenVanDag(iso) {
  const d = W.vanIso(iso);
  const week = W.weekVoorDatum(staat.weken, d);
  if (!week) return [];
  try {
    const dag = echteDag((await dagenVan(week)).find(x => x.weekdag === weekdagVan(d)), d);
    return dag ? dag.rijen.filter(r => r.start != null && (r.soort === "les" || r.soort === "perm" || r.soort === "vrij")) : [];
  } catch (e) { return []; }
}
const uurNaam = (r) => W.tijdTekst(r.start) + "  " + (r.soort === "les" ? hoofdletter(vakVoluit(r.vak)) + (lesTitel(r) !== "Nog in te vullen" ? ": " + lesTitel(r) : "") : r.soort === "vrij" ? "LO (vrij)" : r.titel);

// Venster om een herinnering te zetten of aan te passen. vooraf = { tekst, datum, les: rij } (bv. vanuit een les)
function openHerinneringVenster(bestaand = null, vooraf = {}) {
  const tekst = h("input", { type: "text", value: bestaand ? bestaand.tekst : vooraf.tekst || "", placeholder: "bv. formulier zwemmen meegeven", "aria-label": "Herinnering" });
  const melding = h("div", { class: "melding" });
  const keuze = herinneringKiezer(bestaand || (vooraf.les ? { datum: W.isoDatum(vooraf.les.datum), les: { start: vooraf.les.start, vak: vooraf.les.vak } } : { datum: vooraf.datum }));
  const bewaar = () => {
    const w = keuze.waarde();
    if (!tekst.value.trim()) { melding.className = "melding fout"; melding.textContent = "Wat wil je niet vergeten?"; return; }
    if (!w.datum) { melding.className = "melding fout"; melding.textContent = "Kies een dag."; return; }
    if (bestaand) D.wijzig(g => { const x = g.herinneringen.find(y => y.id === bestaand.id); Object.assign(x, { tekst: tekst.value.trim(), datum: w.datum, tijd: w.les ? w.les.start : w.tijd, les: w.les, gewijzigd: Date.now() }); });
    else { const nh = T.nieuweHerinnering(tekst.value, w.datum, w); lichtOp(nh.id); D.wijzig(g => (g.herinneringen = g.herinneringen || []).push(nh)); }
    venster.sluit();
    if (!bestaand) toast("Herinnering gezet", herinneringWanneer(w));
    if (vooraf.naBewaren) vooraf.naBewaren();
  };
  tekst.addEventListener("keydown", (e) => { if (e.key === "Enter") bewaar(); });
  const venster = sluitbaarVenster([
    h("h3", {}, ic("bel"), bestaand ? "Herinnering aanpassen" : "Nieuwe herinnering"),
    melding,
    h("div", { class: "formulier" }, h("div", { class: "veld" }, h("label", {}, "Wat wil je niet vergeten?"), tekst), keuze.el),
    h("div", { class: "knoppen" },
      h("button", { class: "knop", onclick: bewaar }, bestaand ? "Opslaan" : "Herinnering zetten"),
      h("button", { class: "knop secundair", onclick: () => venster.sluit() }, "Annuleren"),
      bestaand ? h("button", { class: "knop secundair gevaar", onclick: () => { verwijderHerinnering(bestaand.id); venster.sluit(); if (vooraf.naBewaren) vooraf.naBewaren(); } }, "Verwijderen") : null)
  ], { klein: true, bewaren: true });
  setTimeout(() => tekst.focus(), 0);
}
function herinneringWanneer(w) {
  const dag = datumTekst(W.vanIso(w.datum), { weekday: "long", day: "numeric", month: "long" });
  return hoofdletter(dag) + (w.les ? ", in de les van " + W.tijdTekst(w.les.start) : w.tijd != null ? " om " + W.tijdTekst(w.tijd) : "");
}
// Dag + (hele dag | om … uur | in een les). Geeft { el, waarde() → { datum, tijd, les } }
function herinneringKiezer(huidig = {}) {
  const datum = h("input", { type: "date", value: (huidig && huidig.datum) || W.isoDatum(nu()), "aria-label": "Dag" });
  const naam = "wanneer-" + Math.random().toString(36).slice(2);
  const radio = (v) => h("input", { type: "radio", name: naam, value: v });
  const rDag = radio("dag"), rTijd = radio("tijd"), rLes = radio("les");
  const tijd = h("input", { type: "time", value: huidig && huidig.tijd != null && !huidig.les ? W.tijdTekst(huidig.tijd).replace(".", ":").padStart(5, "0") : "", "aria-label": "Tijdstip" });
  const les = h("select", { "aria-label": "Les" }, h("option", { value: "" }, "Lessen laden…"));
  let uren = [];
  const vulLessen = async () => {
    les.replaceChildren(h("option", { value: "" }, "Lessen laden…"));
    uren = datum.value ? await urenVanDag(datum.value) : [];
    les.replaceChildren(...(uren.length ? uren.map(r => h("option", { value: String(r.start) }, uurNaam(r)))
      : [h("option", { value: "" }, "Geen lessen in je agenda op die dag")]));
    if (huidig && huidig.les && datum.value === huidig.datum) les.value = String(huidig.les.start);
    rLes.disabled = !uren.length;
    if (!uren.length && rLes.checked) rDag.checked = true;
  };
  (huidig && huidig.les ? rLes : huidig && huidig.tijd != null ? rTijd : rDag).checked = true;
  tijd.addEventListener("input", () => { if (tijd.value) rTijd.checked = true; });
  les.addEventListener("change", () => { rLes.checked = true; });
  datum.addEventListener("change", vulLessen);
  vulLessen();
  return {
    el: h("div", { class: "herinnering-kiezer" },
      h("div", { class: "veld" }, h("label", {}, "Dag"), datum),
      h("div", { class: "wanneer-keuze", role: "radiogroup", "aria-label": "Wanneer" },
        h("label", {}, rDag, " De hele dag"),
        h("label", {}, rTijd, " Om ", tijd),
        h("label", {}, rLes, " In de les ", les))),
    waarde: () => {
      const r = rLes.checked && les.value ? uren.find(u => String(u.start) === les.value) : null;
      return { datum: datum.value, tijd: rTijd.checked && tijd.value ? tijdMin(tijd.value) : null,
        les: r ? { start: r.start, vak: r.soort === "les" ? r.vak || "" : r.soort === "vrij" ? "LO" : "P" } : null };
    }
  };
}

// Alle herinneringen van de komende dagen: uit je agenda (rood) en je eigen. → [{ datum, tijd, tekst, rij?, eigen? }]
async function komendeHerinneringen(aantal = 14) {
  const uit = [];
  const vandaag = W.middernacht(nu());
  const gezien = new Set();
  for (let i = 0; i < aantal; i++) {
    const d = W.plusDagen(vandaag, i);
    const week = W.weekVoorDatum(staat.weken, d);
    if (!week || gezien.has(W.isoDatum(d))) continue;
    gezien.add(W.isoDatum(d));
    try {
      const dag = echteDag((await dagenVan(week)).find(x => x.weekdag === weekdagVan(d)), d);
      for (const rij of (dag && dag.rijen) || []) for (const t of rij.rood || []) uit.push({ datum: W.isoDatum(d), tijd: rij.start, tekst: t, rij, dag: d });
    } catch (e) { /* week niet leesbaar */ }
  }
  return uit;
}
function herinneringenLijst(agenda) {
  const vandaag = W.isoDatum(nu()), grens = W.isoDatum(W.plusDagen(nu(), 13));
  const eigen = eigenHerinneringen().filter(x => x.datum >= vandaag && x.datum <= grens).map(x => ({ datum: x.datum, tijd: x.tijd, tekst: x.tekst, eigen: x }));
  const alles = eigen.concat(agenda || []).sort((a, b) => a.datum.localeCompare(b.datum) || (a.tijd == null ? -1 : a.tijd) - (b.tijd == null ? -1 : b.tijd));
  const perDag = new Map();
  for (const x of alles) { if (!perDag.has(x.datum)) perDag.set(x.datum, []); perDag.get(x.datum).push(x); }
  if (!perDag.size) return [h("p", { class: "klein" }, agenda ? "Geen herinneringen in de komende twee weken." : "Herinneringen laden…")];
  return [...perDag].map(([iso, lijst]) => h("div", { class: "herinnering-dag" },
    h("h4", {}, dagKop(iso)),
    h("ul", { class: "herinnering-lijst" }, lijst.map(x => {
      const wanneer = x.eigen ? herinneringTijd(x.eigen) : W.tijdTekst(x.tijd) + (x.rij && x.rij.soort === "les" ? " " + hoofdletter(vakVoluit(x.rij.vak)) : "");
      return h("li", { class: (x.eigen ? "eigen" : "uit-agenda") + (x.eigen && moetOplichten(x.eigen.id) ? " licht-op" : "") },
        h("span", { class: "stip rood", "aria-hidden": "true" }, "!"),
        h("button", { type: "button", class: "herinnering-tekst", title: x.eigen ? "Aanpassen" : "Les openen",
          onclick: () => x.eigen ? openHerinneringVenster(x.eigen) : openLesVenster(x.rij, x.dag) },
          h("span", { class: "tijd" }, wanneer), " ", ...metLinks(x.tekst)),
        x.eigen ? h("button", { type: "button", class: "minichip uit-blok", title: "Herinnering verwijderen", "aria-label": "Herinnering verwijderen", onclick: () => verwijderHerinnering(x.eigen.id) }, "✕")
          : h("span", { class: "minichip", title: "Rode regel in je weekagenda (Google Doc)" }, ic("document"), "agenda"));
    }))));
}

// ---------- Meldingen op het moment zelf ----------
// Altijd een melding onderaan in Coffee! zelf. Staan systeemmeldingen aan (Instellingen → Meldingen) en kijk je niet naar
// Coffee! (ander venster, geminimaliseerd, gsm op slot), dan ook een melding van je computer of gsm zelf.
// Werkt zolang Coffee! open staat (mag op de achtergrond); zonder eigen server kan het niet als Coffee! dicht is.
const systeemAan = () => !!staat.inst.systeemMeldingen && SM.toestemming() === "granted";
const kijktNaarCoffee = () => document.visibilityState === "visible" && document.hasFocus();
function meld(titel, tekst, { tag, weergave, niveau = 1, actie = null } = {}) {
  const t = toast(titel, tekst, niveau, actie);
  if (systeemAan() && !kijktNaarCoffee() && !pushBedientDitToestel()) SM.toon(titel, tekst, { tag, weergave });
  return t;
}
// Wat al gemeld werd (gedeeld door alle vensters van Coffee!, zodat je geen dubbele meldingen krijgt)
const HERINNERD = "coffee_herinnerd";
function gemeld() { try { return JSON.parse(localStorage.getItem(HERINNERD) || "{}"); } catch (e) { return {}; } }
function bewaarGemeld(gehad, iso) {
  for (const k of Object.keys(gehad)) if (gehad[k] < iso) delete gehad[k];
  try { localStorage.setItem(HERINNERD, JSON.stringify(gehad)); } catch (e) { /* niet erg */ }
}
// Herinneringen op het moment zelf: je eigen (op een tijdstip of in een les), de rode regels uit je weekagenda (bij het begin
// van dat lesuur) en, vanaf 7 uur, één melding voor je eigen herinneringen voor de hele dag.
const HELE_DAG_VANAF = 7 * 60;
async function controleerHerinneringen() {
  if (staat.testtijd || !staat.gebruiker) return;
  const n = nu(), iso = W.isoDatum(n), min = W.minutenVan(n);
  const nuBezig = (tijd) => tijd != null && tijd <= min && min - tijd < 15;
  const eigen = eigenHerinneringen().filter(x => x.datum === iso);
  let agenda = [];
  try {
    const week = W.weekVoorDatum(staat.weken, n);
    const dag = week ? echteDag((await dagenVan(week)).find(x => x.weekdag === weekdagVan(n)), n) : null;
    agenda = ((dag && dag.rijen) || []).filter(r => nuBezig(r.start))
      .flatMap(r => (r.rood || []).map(t => ({ id: "agenda|" + iso + "|" + r.start + "|" + t, tekst: t, tijd: r.start, rij: r })));
  } catch (e) { /* week niet leesbaar: enkel je eigen herinneringen */ }
  const gehad = gemeld();
  const nieuw = eigen.filter(x => nuBezig(x.tijd)).map(x => ({ id: x.id, tekst: x.tekst, wanneer: herinneringTijd(x) }))
    .concat(agenda.map(x => ({ id: x.id, tekst: x.tekst, wanneer: W.tijdTekst(x.tijd) + (x.rij.soort === "les" ? " " + hoofdletter(vakVoluit(x.rij.vak)) : "") })))
    .filter(x => !gehad[x.id]);
  const heleDag = min >= HELE_DAG_VANAF && !gehad["heledag|" + iso] ? eigen.filter(x => x.tijd == null) : [];
  if (!nieuw.length && !heleDag.length) return;
  for (const x of nieuw) gehad[x.id] = iso;
  if (min >= HELE_DAG_VANAF) gehad["heledag|" + iso] = iso;
  bewaarGemeld(gehad, iso);
  if (nieuw.length) meld(nieuw.length === 1 ? "Niet vergeten: " + nieuw[0].tekst : "Niet vergeten",
    nieuw.length === 1 ? nieuw[0].wanneer : nieuw.map(x => x.tekst).join(" · "), { tag: "coffee-herinnering-" + iso + "-" + min, weergave: "nu" });
  if (heleDag.length) meld(heleDag.length === 1 ? "Vandaag niet vergeten: " + heleDag[0].tekst : "Vandaag niet vergeten",
    heleDag.length === 1 ? "Herinnering voor vandaag" : heleDag.map(x => x.tekst).join(" · "), { tag: "coffee-heledag-" + iso, weergave: "nu" });
}
setInterval(() => { controleerHerinneringen(); meldDeadlines(); controleerExtraMeldingen(); }, 30000);

// Eén keer per dag (bij het openen, of zodra een nieuwe dag begint terwijl Coffee! open staat): to-do's met een deadline die nadert
const DEADLINE_GEMELD = "coffee_deadline_gemeld";
function meldDeadlines() {
  if (staat.testtijd || !staat.gebruiker) return;
  const iso = W.isoDatum(nu());
  try { if (localStorage.getItem(DEADLINE_GEMELD) === iso) return; } catch (e) { /* niets */ }
  const lijst = T.deadlineNadert(todos(), nu(), deadlineDagen());
  if (!lijst.length) return;
  try { localStorage.setItem(DEADLINE_GEMELD, iso); } catch (e) { /* niets */ }
  const laat = lijst.filter(t => T.dagenTot(t.deadline, nu()) <= 0).length;
  // eigen kleur (abrikoos, .toast.deadline in css/regenboog.css) + wekkertje: nooit kleur alleen
  const t = meld(lijst.length === 1 ? "Deadline nadert: " + lijst[0].tekst : lijst.length + " to-do's met een deadline die nadert",
    laat ? (laat === 1 ? "1 ervan is vandaag of al te laat" : laat + " ervan zijn vandaag of al te laat") : "Binnen " + deadlineDagen() + " dagen",
    { tag: "coffee-deadline-" + iso, weergave: "todo",
      actie: staat.weergave === "todo" ? null : { tekst: "Bekijken", icoon: "afvinken", doe: () => { staat.weergave = "todo"; toon(); } } });
  if (t) { t.classList.add("deadline"); const kop = t.querySelector("strong"); if (kop) kop.prepend(ic("wekker")); }
}
// Klik op een systeemmelding terwijl Coffee! open staat: naar het juiste scherm
function naarSchermVanMelding(weergave) {
  if (!["nu", "week", "todo"].includes(weergave) || document.querySelector(".venster")) return;
  staat.weergave = weergave; toon();
}
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.soort === "meldingklik") naarSchermVanMelding(e.data.weergave); });
window.addEventListener("coffee-meldingklik", (e) => naarSchermVanMelding(e.detail));

// Kaart in Nu: deadlines die naderen
function deadlineKaart() {
  return levendVak(() => {
    const lijst = T.deadlineNadert(todos(), nu(), deadlineDagen());
    if (!lijst.length) return null;
    return h("div", { class: "kaart deadlines" },
      h("h4", {}, ic("wekker"), "Deadline nadert"),
      h("ul", { class: "todolijst" }, lijst.map(t => todoItem(t))));
  }, "levend-deadlines");
}
// Kaart in Nu: herinneringen van vandaag (agenda + eigen)
function herinneringKaart(dag, datum) {
  return levendVak(() => {
    const iso = W.isoDatum(datum);
    const uitAgenda = (dag ? dag.rijen : []).flatMap(r => (r.rood || []).map(t => ({ tijd: r.start, wanneer: W.tijdTekst(r.start), t })));
    const eigen = eigenHerinneringen().filter(x => x.datum === iso).map(x => ({ tijd: x.tijd, wanneer: herinneringTijd(x), t: x.tekst, eigen: x }));
    const alle = uitAgenda.concat(eigen).sort((a, b) => (a.tijd == null ? -1 : a.tijd) - (b.tijd == null ? -1 : b.tijd));
    if (!alle.length) return null;
    return h("div", { class: "kaart herinneringen" },
      h("h3", {}, h("span", { class: "stip rood", "aria-hidden": "true" }, "!"), " Niet vergeten vandaag"),
      h("ul", {}, alle.map(x => h("li", {}, h("span", { class: "tijd" }, x.wanneer), " ",
        x.eigen ? h("button", { type: "button", class: "link-knop", title: "Aanpassen", onclick: () => openHerinneringVenster(x.eigen) }, x.t) : x.t))));
  }, "levend-herinneringen");
}

// ---------- Google Agenda (enkel lezen) ----------
// Aan te zetten in Instellingen → Google Agenda. Afspraken staan enkel in het geheugen van dit tabblad (niet op het toestel,
// niet in je Drive) en worden om de 10 minuten opnieuw opgehaald.
const agendaKalenderIds = () => (staat.inst.agendaKalenders && staat.inst.agendaKalenders.length ? staat.inst.agendaKalenders : ["primary"]);
const afsprakenStaat = { promise: null, tijd: 0, sleutel: "", fout: null };
const agendaActief = () => G.agendaAan() && G.agendaToegestaan() && G.isAangemeld();
function laadAfspraken(opnieuw = false) {
  if (!agendaActief()) return Promise.resolve([]);
  const basis = W.middernacht(nu());
  const sleutel = W.isoDatum(basis) + "|" + agendaKalenderIds().join(",");
  if (!opnieuw && afsprakenStaat.promise && afsprakenStaat.sleutel === sleutel && Date.now() - afsprakenStaat.tijd < 10 * 60000) return afsprakenStaat.promise;
  afsprakenStaat.tijd = Date.now(); afsprakenStaat.sleutel = sleutel;
  afsprakenStaat.promise = G.agendaAfspraken(agendaKalenderIds(), W.plusDagen(basis, -1), W.plusDagen(basis, 16))
    .then(l => { afsprakenStaat.fout = null; return l; })
    .catch(e => { console.warn("Google Agenda niet geladen", e); afsprakenStaat.fout = e.message || String(e); afsprakenStaat.promise = null; return []; });
  return afsprakenStaat.promise;
}
const afsprakenOp = (lijst, iso) => (lijst || []).filter(a => a.datum <= iso && iso <= a.tot);
const afspraakMin = (a, iso) => a.datum < iso ? 0 : W.minutenVan(a.start);
const afspraakEindMin = (a, iso) => a.tot > iso ? 24 * 60 : W.minutenVan(a.eind);
function afspraakTijd(a, iso) {
  if (a.heleDag) return "hele dag";
  return W.tijdTekst(afspraakMin(a, iso)) + "–" + W.tijdTekst(afspraakEindMin(a, iso));
}
function openAfspraak(a, iso) {
  const dag = datumTekst(W.vanIso(iso), { weekday: "long", day: "numeric", month: "long" });
  const venster = sluitbaarVenster([
    h("h3", {}, ic("kalender"), a.titel),
    h("p", {}, hoofdletter(dag) + ", " + afspraakTijd(a, iso)),
    a.plaats ? h("p", { class: "klein" }, ic("map"), a.plaats) : null,
    a.vrij ? h("p", { class: "klein" }, "In Google Agenda staat je hier als “beschikbaar”: dit blokkeert geen to-do-momenten.") : null,
    h("div", { class: "knoppen" },
      a.link ? h("a", { class: "knop secundair", href: a.link, target: "_blank", rel: "noopener" }, "Openen in Google Agenda ↗") : null,
      h("button", { class: "knop", onclick: () => venster.sluit() }, "Sluiten"))
  ], { klein: true });
}
async function afsprakenErbij(doel, n) { const k = afsprakenKaart(await laadAfspraken(), n); if (k) doel.appendChild(k); }
// Kaart in Nu: je afspraken van vandaag
function afsprakenKaart(lijst, datum) {
  const iso = W.isoDatum(datum), nuMin = W.minutenVan(datum);
  const vandaag = afsprakenOp(lijst, iso);
  if (!vandaag.length) return null;
  const volgende = vandaag.find(a => !a.heleDag && afspraakMin(a, iso) > nuMin);
  return h("div", { class: "kaart afspraken" },
    h("h4", {}, ic("kalender"), "In je Google Agenda vandaag"),
    h("ul", {}, vandaag.map(a => {
      const bezig = !a.heleDag && afspraakMin(a, iso) <= nuMin && nuMin < afspraakEindMin(a, iso);
      const voorbij = !a.heleDag && afspraakEindMin(a, iso) <= nuMin;
      const over = a === volgende ? afspraakMin(a, iso) - nuMin : null;
      return h("li", { class: (bezig ? "bezig" : "") + (voorbij ? " voorbij" : "") },
        h("button", { type: "button", class: "link-knop afspraak-knop", onclick: () => openAfspraak(a, iso) },
          h("span", { class: "tijd" }, afspraakTijd(a, iso)), " ", a.titel,
          bezig ? h("span", { class: "minichip oranje" }, "nu bezig") : null,
          over != null && over <= 120 ? h("span", { class: "minichip" }, "over " + (over >= 60 ? Math.floor(over / 60) + " u. " + (over % 60 ? over % 60 + " min" : "") : over + " min")) : null));
    })));
}

// ---------- Notities voor de volgende les ----------
function notitieBlok(n) {
  return h("div", { class: "notitie" }, h("span", { class: "notitie-kop" }, ic("notitie"), "Vorige keer (" + datumTekst(W.vanIso(n.datum), { weekday: "short", day: "numeric", month: "short" }) + ")"),
    h("span", {}, ...metLinks(n.tekst)));
}
// Wat je de vorige keer noteerde bij dit vak, en (optioneel) een veld voor een nieuwe notitie
function lesNotities(rij, datum, { invoer = false } = {}) {
  if (rij.soort !== "les" || !rij.vak || !datum) return null;
  const iso = W.isoDatum(datum);
  return levendVak(() => {
    const lijst = D.data().notities || [];
    const vorige = N.vorigeNotitie(lijst, rij.vak, iso, rij.start);
    if (!invoer) return vorige ? notitieBlok(vorige) : null;
    const eigen = N.eigenNotitie(lijst, rij.vak, iso, rij.start);
    const veld = h("input", { type: "text", class: "notitie-veld", value: eigen ? eigen.tekst : "",
      placeholder: "Notitie voor de volgende les, bv. afgewerkt tot oef. 7", "aria-label": "Notitie voor de volgende les " + vakVoluit(rij.vak) });
    const bewaar = () => {
      const nu_ = N.eigenNotitie(D.data().notities || [], rij.vak, iso, rij.start);
      if ((nu_ ? nu_.tekst : "") !== veld.value.trim()) D.wijzig(g => N.zetNotitie(g, rij.vak, iso, rij.start, veld.value));
    };
    veld.addEventListener("input", (e) => maakPijlen(veld, e));
    veld.addEventListener("change", bewaar);
    veld.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); veld.blur(); } });
    return [vorige ? notitieBlok(vorige) : null, h("label", { class: "notitie-invoer" }, ic("notitie"), veld)];
  });
}

// ---------- Wie doet de zachte landing? ----------
// Bewaard in je gegevensbestand op Drive (niet in de code): { id: "landing", namen: [ma, di, wo, do, vr] }; "ik" = jij.
const LANDING_STANDAARD = ["ik", "ik", "ik", "", ""];
function landingNamen() {
  const x = (D.data().instellingen || []).find(i => i.id === "landing" && !i.verwijderd);
  return x && Array.isArray(x.namen) ? x.namen : LANDING_STANDAARD;
}
const eigenVoornaam = () => ((staat.gebruiker && staat.gebruiker.displayName) || "").split(" ")[0] || "jij";
function landingWie(weekdag) {
  const n = (landingNamen()[weekdag] || "").trim();
  return !n ? "" : /^ik$/i.test(n) ? eigenVoornaam() : n;
}
function zetLandingNamen(namen) {
  D.wijzig(g => {
    g.instellingen = g.instellingen || [];
    const x = g.instellingen.find(i => i.id === "landing");
    if (x) { x.namen = namen; x.gewijzigd = Date.now(); delete x.verwijderd; }
    else g.instellingen.push({ id: "landing", namen, gewijzigd: Date.now() });
  });
}
// Zachte landing van een dag (null als er die dag geen les is)
function landingVoorDag(dag, datum) {
  const wd = weekdagVan(datum);
  if (wd > 4 || !dag || !dag.rijen.some(r => r.start != null)) return null;
  return { ...T.landingVan(dag, datum), wie: landingWie(wd) };
}
function openLanding(l) {
  const dagNaam = datumTekst(W.vanIso(l.datum), { weekday: "long", day: "numeric", month: "long" });
  const venster = sluitbaarVenster([
    h("h2", {}, ic("zonsopgang"), "Zachte landing"),
    h("p", { class: "klein" }, dagNaam.charAt(0).toUpperCase() + dagNaam.slice(1) + ", " + W.tijdTekst(l.start) + "–" + W.tijdTekst(l.eind) + (l.wie ? " · " + l.wie : " · nog niet ingevuld wie (Instellingen → Zachte landing)")),
    todoBlok(l),
    h("div", { class: "knoppen" }, h("button", { class: "knop", onclick: () => sluit() }, "Sluiten"))
  ], { klein: true });
  const sluit = () => venster.sluit();
}
function landingKnop(l) {
  return h("button", { type: "button", class: "rij compact landing-rij", onclick: () => openLanding(l), title: "To-do's voor de zachte landing" },
    h("span", { class: "tijd" }, W.tijdTekst(l.start)),
    h("span", { class: "vak landing-label" }, ic("zonsopgang")),
    h("span", { class: "titel" }, "Zachte landing", h("span", { class: "landing-wie" }, l.wie ? " · " + l.wie : " · wie?")),
    levendVak(() => { const n = T.inBlok(todos(), l.datum, l.start, l.soort).filter(t => !t.klaar).length; return n ? h("span", { class: "tab-teller", title: n + " to-do's" }, String(n)) : null; }));
}

// ---------- Afdruklijst voor de zachte landing ----------
function afdrukKaart(dag, datum) {
  const iso = W.isoDatum(datum);
  const lessen = dag.rijen.filter(r => r.soort === "les").map(r => ({ rij: r, items: (weergaveRij(r).materiaal || []).filter(m => m && m !== "•") }))
    .filter(x => x.items.length);
  if (!lessen.length) return null;
  const sleutel = "coffee_afgedrukt_" + iso;
  let gedaan = {};
  try { gedaan = JSON.parse(localStorage.getItem(sleutel) || "{}"); } catch (e) { gedaan = {}; }
  const zet = (k, v) => { gedaan[k] = v; try { localStorage.setItem(sleutel, JSON.stringify(gedaan)); } catch (e) { /* niet erg */ } };
  return h("div", { class: "kaart afdruklijst" },
    h("h4", {}, ic("printer"), "Afdrukken en klaarleggen voor vandaag"),
    lessen.map(({ rij, items }) => h("div", { class: "afdruk-les" },
      h("div", { class: "afdruk-kop" }, h("span", { class: "tijd" }, W.tijdTekst(rij.start)), vakLabel(rij.vak), h("span", {}, lesTitel(rij))),
      h("ul", {}, items.map((m, i) => {
        const k = rij.start + "|" + i;
        const vink = h("input", { type: "checkbox", checked: gedaan[k] || null, "aria-label": "Klaargelegd" });
        const li = h("li", { class: gedaan[k] ? "gedaan" : "" }, vink, h("span", {}, ...metLinks(m)));
        vink.addEventListener("change", () => { zet(k, vink.checked); li.classList.toggle("gedaan", vink.checked); });
        return li;
      })))));
}

function dagKop(iso) {
  const kort = datumTekst(W.vanIso(iso), { weekday: "short", day: "numeric", month: "short" });
  if (iso === W.isoDatum(nu())) return "Vandaag (" + kort + ")";
  if (iso === W.isoDatum(W.plusDagen(nu(), 1))) return "Morgen (" + kort + ")";
  return datumTekst(W.vanIso(iso), { weekday: "long", day: "numeric", month: "long" });
}

// Venster: een moment kiezen
async function openInplanner(todo) {
  const lijst = h("div", { class: "slots" }, h("p", { class: "laden" }, "Vrije momenten zoeken…"));
  const venster = sluitbaarVenster([
    h("h3", {}, ic("kalender"), "Wanneer doe je dit?"),
    h("p", { class: "todo-titel" }, todo.tekst),
    lijst,
    h("div", { class: "knoppen" },
      todo.gepland ? h("button", { class: "knop secundair", onclick: () => { wijzigTodo(todo.id, x => { x.gepland = null; }); venster.sluit(); } }, "Niet meer inplannen") : null,
      h("button", { class: "knop secundair", onclick: () => venster.sluit() }, "Annuleren"))
  ], { klein: true });
  const dagen = new Map();
  for (let i = 0; i < 14; i++) {
    const d = W.plusDagen(W.middernacht(nu()), i);
    const week = W.weekVoorDatum(staat.weken, d);
    if (!week) continue;
    try {
      const dg = echteDag((await dagenVan(week)).find(x => x.weekdag === weekdagVan(d)), d);
      if (dg) dagen.set(W.isoDatum(d), dg);
    } catch (e) { /* week niet leesbaar: overslaan */ }
  }
  const slots = T.zonderAfspraken(T.vrijeBlokken(dagen, nu(), 14, { zwemweek: staat.inst.zwemweek, avond: avondInstelling(),
    vakantie: isVakantieweek }), await laadAfspraken());
  if (!slots.length) { lijst.replaceChildren(h("p", { class: "klein" }, "Geen vrije momenten gevonden in de komende twee weken.")); return; }
  const perDag = new Map();
  for (const s of slots) { if (!perDag.has(s.datum)) perDag.set(s.datum, []); perDag.get(s.datum).push(s); }
  lijst.replaceChildren(...[...perDag].map(([datum, ss]) => h("div", { class: "slotdag" },
    h("h4", {}, dagKop(datum)),
    h("div", { class: "knoppen" }, ss.map(s => {
      const al = T.inBlok(todos(), s.datum, s.start, s.soort).filter(t => !t.klaar && t.id !== todo.id).length;
      const gekozen = todo.gepland && T.slotSleutel(todo.gepland) === T.slotSleutel(s);
      const uitleg = s.afspraken ? (s.ingekort ? "Ingekort door je agenda: " : "Let op, in je agenda: ") + s.afspraken.join(", ") : null;
      return h("button", { class: "slot " + s.soort + (gekozen ? " gekozen" : "") + (s.afspraken ? " met-afspraak" : ""), title: uitleg,
        onclick: () => {
          lichtOp(todo.id);
          wijzigTodo(todo.id, x => { x.gepland = { datum: s.datum, start: s.start, eind: s.eind, soort: s.soort, titel: s.titel }; });
          venster.sluit();
          setTimeout(() => {
            const li = document.querySelector("main li.todo.licht-op");
            if (!li) return;
            const r = li.getBoundingClientRect();
            if (r.top < 60 || r.bottom > innerHeight - 70) li.scrollIntoView({ block: "center", behavior: geenBeweging() ? "auto" : "smooth" });
          }, 0);
        } },
        s.soort === "weekend" || s.soort === "vrijedag" ? null : h("span", { class: "tijd" }, W.tijdTekst(s.ingekort ? s.vrijVan : s.start) + "–" + W.tijdTekst(s.ingekort ? s.vrijTot : s.eind)),
        s.afspraken ? h("span", { class: "slot-afspraak", "aria-label": uitleg }, ic("kalender")) : null,
        h("span", {}, SOORT_ICOON[s.soort] ? ic(SOORT_ICOON[s.soort]) : null, s.soort === "landing" ? "Zachte landing" : s.soort === "avond" ? "Avond" : s.soort === "vrij" ? "LO (vrij)" : s.soort === "woensdag" ? "Namiddag" : s.titel),
        al ? h("span", { class: "slot-aantal", title: "Al gepland in dit blok" }, String(al)) : null);
    })))));
}

// Bovenaan het to-do-scherm: een to-do (met deadline en herhalen) of een herinnering toevoegen
const invoerStaat = { soort: "todo" };
function todoInvoer() {
  const veld = h("input", { type: "text", class: "snel", placeholder: "", "aria-label": "Nieuwe to-do of herinnering" });
  const deadline = h("input", { type: "date", "aria-label": "Deadline" });
  const herh = herhaalKiezer(null, deadline);
  let keuze = null;
  const opties = h("div", { class: "invoer-opties" });
  const knopTodo = h("button", { type: "button", class: "filterknop" }, ic("afvinken"), h("span", {}, "To-do"));
  const knopHer = h("button", { type: "button", class: "filterknop" }, ic("bel"), h("span", {}, "Herinnering"));
  // het donkere bolletje glijdt naar de gekozen knop
  const schuif = h("span", { class: "filter-schuif", "aria-hidden": "true" });
  const groep = h("div", { class: "filter schuif-filter", role: "group", "aria-label": "Wat voeg je toe?" }, schuif, knopTodo, knopHer);
  const zetSchuif = () => {
    const k = invoerStaat.soort === "herinnering" ? knopHer : knopTodo;
    if (!k.offsetWidth) return;
    schuif.style.width = k.offsetWidth + "px"; schuif.style.height = k.offsetHeight + "px";
    schuif.style.transform = "translate(" + k.offsetLeft + "px, " + k.offsetTop + "px)";
    if (!groep.classList.contains("klaar")) requestAnimationFrame(() => groep.classList.add("klaar"));
  };
  if (window.ResizeObserver) new ResizeObserver(zetSchuif).observe(groep);
  let eersteKeer = true;
  const toonSoort = () => {
    const her = invoerStaat.soort === "herinnering";
    knopTodo.classList.toggle("actief", !her); knopTodo.setAttribute("aria-pressed", String(!her));
    knopHer.classList.toggle("actief", her); knopHer.setAttribute("aria-pressed", String(her));
    veld.placeholder = her ? "Wat wil je niet vergeten? (bv. formulier zwemmen meegeven)" : "Wat moet je nog doen?";
    if (her) { keuze = keuze || herinneringKiezer({ datum: W.isoDatum(nu()) }); opties.replaceChildren(keuze.el); }
    else opties.replaceChildren(h("label", { class: "klein deadline-label" }, ic("wekker"), "Deadline", deadline), herh.el,
      h("span", { class: "klein uitleg" }, "Deadline en herhalen mogen leeg blijven."));
    zetSchuif();
    if (!eersteKeer) schuifIn(opties, 0, 4, 180);
    eersteKeer = false;
  };
  knopTodo.addEventListener("click", () => { invoerStaat.soort = "todo"; toonSoort(); veld.focus(); });
  knopHer.addEventListener("click", () => { invoerStaat.soort = "herinnering"; toonSoort(); veld.focus(); });
  const voegToe = () => {
    const tekst = veld.value.trim();
    if (!tekst) { veld.focus(); return; }
    if (invoerStaat.soort === "herinnering") {
      const w = keuze.waarde();
      if (!w.datum) { toast("Kies een dag voor je herinnering"); return; }
      const nh = T.nieuweHerinnering(tekst, w.datum, w);
      lichtOp(nh.id);
      D.wijzig(g => (g.herinneringen = g.herinneringen || []).push(nh));
      toast("Herinnering gezet", herinneringWanneer(w));
    } else {
      const hw = herh.waarde();
      const dl = hw ? T.eersteKeer(hw, deadline.value || W.isoDatum(nu())) : deadline.value || null;
      const nt = T.nieuweTodo(tekst, null, { deadline: dl, herhaal: hw });
      lichtOp(nt.id);
      D.wijzig(g => g.todos.push(nt));
      if (hw) toast("Herhalende to-do toegevoegd", hoofdletter(T.herhaalTekst(hw)) + ", eerste keer " + datumTekst(W.vanIso(dl), { weekday: "long", day: "numeric", month: "long" }));
      deadline.value = ""; herh.zet(null);
    }
    veld.value = "";
    setTimeout(() => { const v = document.querySelector(".todo-invoer input.snel"); if (v) v.focus(); }, 0);
  };
  veld.addEventListener("keydown", e => { if (e.key === "Enter") voegToe(); });
  toonSoort();
  return h("div", { class: "kaart todo-invoer" },
    groep,
    h("div", { class: "snel-rij" }, veld, h("button", { class: "knop klein", onclick: voegToe }, "Toevoegen")),
    opties);
}

// ---------- Zelf de volgorde kiezen (slepen) ----------
// Een lijst to-do's die je met het greepje rechts kan verslepen (muis of vinger), of met pijltje omhoog/omlaag op het greepje.
// De volgorde wordt bewaard in je gegevensbestand (todo.volgorde) en geldt ook voor de to-do's in een blok in Nu.
function sleepLijst(items, klasse, maakLi) {
  const ul = h("ul", { class: klasse }, items.map(maakLi));
  if (items.length < 2) return ul;
  maakSleepbaar(ul, (id, naar) => D.wijzig(g => {
    const huidig = items.map(t => g.todos.find(x => x.id === t.id)).filter(Boolean);
    const nieuw = T.nieuweVolgorde(huidig, id, naar);
    for (const [tid, v] of Object.entries(nieuw)) { const t = g.todos.find(x => x.id === tid); if (t) { t.volgorde = v; t.gewijzigd = Date.now(); } }
  }, { label: "volgorde van je to-do's", apart: true }));
  return ul;
}
// klaar(id, naarPlaats) wordt opgeroepen als een item op een andere plaats losgelaten wordt.
// Animatie: oppakken = to-do komt iets omhoog (schaal + schaduw, CSS), de buren glijden opzij (FLIP: eerst de oude plaats
// onthouden, dan verplaatsen, dan vanaf de oude plaats naar de nieuwe laten schuiven), loslaten = zacht op zijn plaats.
// Bij "minder beweging" verspringt alles meteen.
const SLEEP_EASE = "cubic-bezier(.2, .8, .2, 1)";
const minderBeweging = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// el staat (zonder transform) op een nieuwe plaats; vanTop = waar hij op het scherm stond → laat hem daarvandaan glijden
function glijVan(el, vanTop, duur = 200) {
  if (minderBeweging()) return;
  if (el._glij) el._glij.cancel();
  const dy = vanTop - el.getBoundingClientRect().top;
  if (Math.abs(dy) < 1) return;
  el._glij = el.animate([{ transform: "translateY(" + dy + "px)" }, { transform: "translateY(0)" }], { duration: duur, easing: SLEEP_EASE });
  el._glij.onfinish = el._glij.oncancel = () => { el._glij = null; };
}
function maakSleepbaar(ul, klaar) {
  ul.classList.add("sleeplijst");
  const items = () => [...ul.children];
  ul.addEventListener("pointerdown", (e) => {
    const greep = e.target.closest(".greep");
    if (!greep || e.button > 0 || ul.classList.contains("bezig-slepen")) return;
    e.preventDefault();
    const li = greep.closest("li"), van = items().indexOf(li);
    const ulTop = () => ul.getBoundingClientRect().top;
    const greepY = e.clientY - ulTop() - li.offsetTop;
    let y = e.clientY, rol = null;
    try { greep.setPointerCapture(e.pointerId); } catch (x) { /* niets */ }
    li.classList.add("sleept"); ul.classList.add("bezig-slepen");
    const volg = () => {
      const boven = y - ulTop() - greepY, midden = boven + li.offsetHeight / 2;
      // enkel de búren verschuiven, nooit de versleepte to-do zelf (anders laat de browser het greepje los)
      const voor = new Map(items().filter(x => x !== li).map(x => [x, x.getBoundingClientRect().top]));
      let v, verschoven = false;
      while ((v = li.previousElementSibling) && midden < v.offsetTop + v.offsetHeight / 2) { ul.insertBefore(v, li.nextElementSibling); verschoven = true; }
      while ((v = li.nextElementSibling) && midden > v.offsetTop + v.offsetHeight / 2) { ul.insertBefore(v, li); verschoven = true; }
      li.style.transform = "translateY(" + (boven - li.offsetTop) + "px)";
      if (verschoven) for (const [x, top] of voor) glijVan(x, top, 180);
    };
    // dicht bij de rand van het scherm: mee scrollen (handig voor een lange lijst op de gsm)
    const scrol = () => {
      const stap = y < 70 ? -12 : y > innerHeight - 90 ? 12 : 0;
      if (stap) { scrollBy(0, stap); volg(); rol = requestAnimationFrame(scrol); } else rol = null;
    };
    const beweeg = (ev) => { if (ev.pointerId !== e.pointerId) return; y = ev.clientY; volg(); if (!rol) rol = requestAnimationFrame(scrol); };
    const los = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      removeEventListener("pointermove", beweeg); removeEventListener("pointerup", los); removeEventListener("pointercancel", los);
      if (rol) cancelAnimationFrame(rol);
      const naar = items().indexOf(li);
      // zacht op zijn plaats laten zakken; pas daarna bewaren (bewaren tekent de lijst opnieuw)
      const nuTop = li.getBoundingClientRect().top;
      li.style.transform = ""; li.classList.add("landt"); li.classList.remove("sleept");
      glijVan(li, nuTop, 220);
      const klaarMet = () => {
        li.classList.remove("landt"); ul.classList.remove("bezig-slepen");
        if (naar !== van) klaar(li.dataset.id, naar);
      };
      if (li._glij) li._glij.finished.then(klaarMet, klaarMet); else klaarMet();
    };
    addEventListener("pointermove", beweeg);
    addEventListener("pointerup", los);
    addEventListener("pointercancel", los);
  });
  ul.addEventListener("keydown", (e) => {
    const greep = e.target.closest(".greep");
    if (!greep || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const li = greep.closest("li"), van = items().indexOf(li), naar = van + (e.key === "ArrowUp" ? -1 : 1);
    if (naar < 0 || naar >= items().length) return;
    const id = li.dataset.id;
    // plaatsen onthouden, bewaren (de lijst wordt opnieuw getekend), dan alles vanaf de oude plaats laten glijden
    const voor = new Map(items().map(x => [x.dataset.id, x.getBoundingClientRect().top]));
    klaar(id, naar);
    setTimeout(() => {
      const nieuw = [...document.querySelectorAll(".sleeplijst li")].filter(x => voor.has(x.dataset.id));
      for (const x of nieuw) glijVan(x, voor.get(x.dataset.id), 180);
      const g = nieuw.find(x => x.dataset.id === id);
      if (g) g.querySelector(".greep").focus();
    }, 0);
  });
}

// Het to-do-scherm
async function toonTodo(doel) {
  const statusVak = levendVak(() => {
    const st = D.status();
    return h("span", { class: "klein opslagstatus" }, st === "bezig" ? "Bezig met bewaren…" : st === "fout" ? [h("span", { class: "stip rood", "aria-hidden": "true" }, "!"), " Niet bewaard in je Drive, Coffee! probeert opnieuw"] : st === "offline" ? "Niet verbonden: verbind opnieuw om te bewaren" : "Bewaard in je Drive (map Coffee!)");
  });
  let agenda = null;
  const herVak = levendVak(() => [
    h("div", { class: "sectie-kop" }, h("h3", { class: "sectie" }, ic("bel"), "Herinneringen"),
      h("button", { class: "knop klein secundair", onclick: () => openHerinneringVenster() }, "＋ Herinnering")),
    h("p", { class: "klein" }, "De komende twee weken: de rode regels uit je weekagenda en je eigen herinneringen."),
    h("div", { class: "kaart herinneringen-overzicht" }, herinneringenLijst(agenda))]);
  komendeHerinneringen(14).then(x => { agenda = x; if (herVak.isConnected) herVak.vernieuw(); }).catch(() => { agenda = []; herVak.vernieuw(); });
  doel.replaceChildren(
    h("div", { class: "nu-kop" }, h("h2", {}, "To-do's en herinneringen"), statusVak),
    todoInvoer(),
    h("div", { class: "todo-raster" }, levendVak(() => {
      const g = T.groepeer(todos(), nu());
      const uit = [];
      // Gemist staat bovenaan: dat vraagt eerst aandacht
      if (g.gemist.length) {
        uit.push(h("h3", { class: "sectie gemist-kop" }, "Gemist ", h("span", { class: "teller-rood" }, String(g.gemist.length))));
        uit.push(h("p", { class: "klein" }, "Het blok is voorbij en de to-do is nog niet klaar. Plan hem opnieuw in of vink hem af."));
        uit.push(h("ul", { class: "todolijst kaart gemist-lijst" }, g.gemist.map(t => todoItem(t))));
      }
      uit.push(h("h3", { class: "sectie" }, "Nog in te plannen"));
      uit.push(g.teplannen.length ? sleepLijst(g.teplannen, "todolijst kaart", t => todoItem(t, { sleep: g.teplannen.length > 1 }))
        : h("p", { class: "klein" }, g.gemist.length ? "Geen nieuwe to-do's zonder moment." : "Alles heeft een moment gekregen."));
      if (g.gepland.length) {
        uit.push(h("h3", { class: "sectie" }, "Ingepland"));
        for (const groep of g.gepland) {
          uit.push(h("div", { class: "slotgroep " + groep.slot.soort },
            h("h4", {}, slotTekst(groep.slot)),
            sleepLijst(groep.items, "todolijst", t => todoItem(t, { inGroep: true, sleep: groep.items.length > 1 }))));
        }
      }
      if (g.later.length) {
        uit.push(h("details", { class: "klaar-lijst later-lijst" },
          h("summary", {}, "Herhalend, later (" + g.later.length + ")"),
          h("p", { class: "klein" }, "Een herhalende to-do verschijnt in je lijst een week vóór hij terugkomt (of korter bij een kort ritme)."),
          h("ul", { class: "todolijst" }, g.later.map(t => todoItem(t)))));
      }
      if (g.klaar.length) {
        uit.push(h("details", { class: "klaar-lijst" },
          h("summary", {}, "Klaar (" + g.klaar.length + ")"),
          h("ul", { class: "todolijst" }, g.klaar.slice(0, 50).map(t => todoItem(t))),
          h("button", { class: "knop klein secundair", onclick: () => D.wijzig(dd => dd.todos.forEach(t => { if (t.klaar && !t.verwijderd) { t.verwijderd = true; t.gewijzigd = Date.now(); } })) }, "Klare to-do's wissen")));
      }
      return uit;
    }), h("aside", { class: "todo-rechts", "aria-label": "Herinneringen" }, herVak))
  );
  setTimeout(() => { const v = doel.querySelector("input.snel"); if (v && matchMedia("(pointer: fine)").matches) v.focus(); }, 0);
  meldDeadlines();
}

// ---------- Evaluatie ----------
const ev = { scherm: "lijst", id: null, vak: "alle" };   // scherm: lijst | toets | leerling | leerlingen
const lijst = (g, k) => (g[k] = g[k] || []);
const gaNaar = (scherm, id = null) => { ev.scherm = scherm; ev.id = id; toon(); window.scrollTo(0, 0); };
const terugKnop = () => h("button", { class: "knop klein secundair terug", onclick: () => gaNaar("lijst") }, "← Evaluatie");
const procentTekst = (r) => r.procent != null ? r.procent + "%" : r.status === "afw" ? "afwezig" : r.status === "vrij" ? "vrijgesteld" : "";
const datumKort = (iso) => datumTekst(W.vanIso(iso), { weekday: "short", day: "numeric", month: "short" });

// Resultaatniveaus: kleur + icoon + getal (nooit kleur alleen)
const grenzen = () => staat.inst.grenzen || E.STANDAARD_GRENZEN;
function niveauLabel(procent, extra = "") {
  const n = E.niveau(procent, grenzen());
  if (!n) return h("span", { class: "klein" }, "–");
  return h("span", { class: "niveau niv-" + n, title: E.NIVEAUS[n].naam + ": " + procent + "%" + extra },
    h("span", { class: "niv-icoon", "aria-hidden": "true" }, E.NIVEAUS[n].icoon), procent + "%",
    h("span", { class: "sr-only" }, " (" + E.NIVEAUS[n].naam.toLowerCase() + ")"));
}
// Staafje: lengte = percentage, kleur = niveau, getal + icoon erbij
function procentStaaf(procent, titel) {
  if (procent == null) return h("span", { class: "klein" }, "–");
  const n = E.niveau(procent, grenzen());
  return h("span", { class: "staaf-rij", title: titel || procent + "%" },
    h("span", { class: "staaf" }, h("span", { class: "niv-vul-" + n, style: "width:" + Math.min(100, procent) + "%" })),
    niveauLabel(procent));
}
const TREND = { op: ["↗", "beter dan de vorige toetsen"], neer: ["↘", "minder dan de vorige toetsen"], gelijk: ["→", "ongeveer gelijk"] };
function trendTeken(t) {
  if (!t) return null;
  return h("span", { class: "trend trend-" + t, title: "Trend: " + TREND[t][1] }, TREND[t][0], h("span", { class: "sr-only" }, " " + TREND[t][1]));
}
function legende() {
  const gr = grenzen();
  return h("div", { class: "legende", "aria-label": "Legende resultaatniveaus" },
    h("span", { class: "niveau niv-sterk" }, h("span", { class: "niv-icoon" }, "★"), "Sterk ", gr.sterk + "%+"),
    h("span", { class: "niveau niv-goed" }, h("span", { class: "niv-icoon" }, "✓"), "Goed ", gr.goed + "–" + (gr.sterk - 1) + "%"),
    h("span", { class: "niveau niv-aandacht" }, h("span", { class: "niv-icoon" }, "⚠"), "Aandacht ", gr.aandacht + "–" + (gr.goed - 1) + "%"),
    h("span", { class: "niveau niv-zorg" }, h("span", { class: "niv-icoon" }, "!"), "Zorg <", gr.aandacht + "%"),
    h("span", { class: "niveau niv-geen" }, "afw / vrij"));
}

function toonEvaluatie(doel) {
  const g = D.data();
  if (ev.scherm === "toets") { const t = (g.toetsen || []).find(x => x.id === ev.id && !x.verwijderd); if (t) return toonToets(doel, t); }
  if (ev.scherm === "leerling") { const l = (g.leerlingen || []).find(x => x.id === ev.id && !x.verwijderd); if (l) return toonLeerling(doel, l); }
  if (ev.scherm === "leerlingen") return toonLeerlingenBeheer(doel);
  if (ev.scherm === "klas" && E.VAKKEN[ev.id]) return toonKlasoverzicht(doel, ev.id);
  ev.scherm = "lijst";
  const ll = E.leerlingen(g);
  doel.replaceChildren(...[
    h("div", { class: "nu-kop" }, h("h2", {}, "Evaluatie"),
      h("div", { class: "knoppen" },
        h("button", { class: "knop secundair", onclick: () => gaNaar("leerlingen") }, ic("leerlingen"), "Leerlingen"),
        ll.length ? h("button", { class: "knop secundair", onclick: () => openAfdrukVenster() }, ic("printer"), "Overzicht afdrukken") : null,
        ll.length ? h("button", { class: "knop", onclick: () => openToetsVenster() }, "＋ Nieuwe toets") : null)),
    !ll.length ? h("div", { class: "kaart leeg-staat" },
      h("h3", {}, "Begin met je leerlingen"),
      h("p", {}, "Voeg je leerlingen toe en duid aan wie in je klasgroep, taalgroep en rekengroep zit. Daarna kun je toetsen aanmaken en punten invoeren."),
      h("button", { class: "knop", onclick: () => gaNaar("leerlingen") }, "Leerlingen toevoegen")) : null,
    ll.length ? toetsVoorstellenKaart() : null,
    ll.length ? levendVak(() => {
      const alle = E.toetsen(D.data());
      const filter = h("div", { class: "filter", role: "group", "aria-label": "Vak" },
        [["alle", "Alle vakken"], ...Object.entries(E.VAKKEN).map(([k, v]) => [k, v.naam])].map(([k, naam]) =>
          h("button", { class: "filterknop" + (ev.vak === k ? " actief" : ""), "aria-pressed": ev.vak === k ? "true" : "false",
            onclick: () => { ev.vak = k; toon(); } }, naam)));
      const zichtbaar = alle.filter(t => ev.vak === "alle" || t.vak === ev.vak);
      return [
        h("h3", { class: "sectie" }, "Toetsen"), filter, legende(),
        zichtbaar.length ? h("div", { class: "toetslijst" }, zichtbaar.map(t => {
          if (E.isWoordlezen(t)) {
            const ws = E.woordStatistiek(D.data(), t);
            return h("button", { class: "toetsrij", onclick: () => gaNaar("toets", t.id) },
              h("span", { class: "tijd" }, datumKort(t.datum)),
              h("span", { class: "vak" }, E.VAKKEN[t.vak].naam),
              h("span", { class: "toetsnaam" }, ic("boek"), t.titel),
              h("span", { class: "klein" }, ws.ingevuld + "/" + ws.aantal + " ingevuld"),
              h("span", { class: "klein woordgem" }, ws.goed == null ? "–" : "gem. " + E.toonScore(ws.goed) + " goed/min"));
          }
          const st = E.statistiek(D.data(), t);
          return h("button", { class: "toetsrij", onclick: () => gaNaar("toets", t.id) },
            h("span", { class: "tijd" }, datumKort(t.datum)),
            h("span", { class: "vak" }, E.VAKKEN[t.vak].naam),
            h("span", { class: "toetsnaam" }, t.titel),
            h("span", { class: "klein" }, st.ingevuld + "/" + st.aantal + " ingevuld"),
            procentStaaf(st.gemiddelde, "Gemiddelde: " + (st.gemiddelde == null ? "nog geen punten" : st.gemiddelde + "%")));
        })) : h("p", { class: "klein" }, alle.length ? "Geen toetsen voor dit vak." : "Nog geen toetsen. Maak je eerste toets aan met ＋ Nieuwe toets."),
        h("h3", { class: "sectie" }, "Klasoverzicht"),
        h("div", { class: "leerlingknoppen" }, Object.entries(E.VAKKEN).map(([k, v]) =>
          h("button", { class: "knop secundair", onclick: () => gaNaar("klas", k) }, ic("lijst"), v.naam))),
        h("h3", { class: "sectie" }, "Per leerling"),
        h("div", { class: "leerlingknoppen" }, E.leerlingen(D.data()).map(l =>
          h("button", { class: "knop secundair", onclick: () => gaNaar("leerling", l.id) }, l.naam)))
      ];
    }) : null
  ].filter(Boolean));
}

// ----- Toetsen uit de agenda -----
// Staat er "toets" (of "dictee") in een les van taal, wiskunde of WO, dan stelt Coffee! voor om die toets meteen aan te
// maken in Evaluatie, met de datum, het vak en de groep van die les. "Negeren" wordt bewaard in je gegevensbestand:
// instellingen → { id: "toetsvoorstellen", genegeerd: ["YYYY-MM-DD|start"] }.
const TOETS_RE = /toets|dictee/i;
const WOORDLEES_RE = /woordlees|\bdmt\b|\bavi\b|leestoets.*1\s*min/i;
function evaluatieVak(vak) {
  const k = W.vakSleutel(vak);
  return k === "t" || k === "funct" || k === "taal" ? "taal" : k === "w" || k === "funcw" || k === "wiskunde" ? "wiskunde" : k === "wo" ? "wero" : null;
}
function toetsTekst(rij) {
  const t = weergaveRij(rij);
  return [t.onderwerp || ""].concat((t.regels || []).filter(r => !r.kleur).map(r => r.tekst || "")).join(" \n");
}
const isToetsLes = (rij) => rij && rij.soort === "les" && !!evaluatieVak(rij.vak) && TOETS_RE.test(toetsTekst(rij));
const toetsSleutel = (datum, rij) => W.isoDatum(datum) + "|" + rij.start;
function toetsVanLes(datum, rij) {
  const sl = toetsSleutel(datum, rij), iso = W.isoDatum(datum), vak = evaluatieVak(rij.vak);
  return E.toetsen(D.data()).find(t => t.les === sl || (!t.les && t.datum === iso && t.vak === vak)) || null;
}
function genegeerdeToetsen() {
  const x = (D.data().instellingen || []).find(i => i.id === "toetsvoorstellen" && !i.verwijderd);
  return new Set((x && x.genegeerd) || []);
}
function negeerToets(sl) {
  D.wijzig(g => {
    g.instellingen = g.instellingen || [];
    let x = g.instellingen.find(i => i.id === "toetsvoorstellen");
    if (!x) { x = { id: "toetsvoorstellen", genegeerd: [] }; g.instellingen.push(x); }
    x.genegeerd = [...new Set([...(x.genegeerd || []), sl])].slice(-300);
    x.gewijzigd = Date.now(); delete x.verwijderd;
  }, { label: "toetsvoorstel genegeerd" });
}
function toetsVoorstel(datum, rij) {
  const t = weergaveRij(rij);
  const titel = (t.onderwerp || "").replace(/\s+/g, " ").trim() || ("Toets " + vakVoluit(rij.vak));
  return { titel, vak: evaluatieVak(rij.vak), datum: W.isoDatum(datum), soort: WOORDLEES_RE.test(toetsTekst(rij)) ? "woordlezen" : "punten", les: toetsSleutel(datum, rij) };
}
// Knopje bij een les met een toets: aanmaken, of naar de toets als hij al bestaat
function toetsKnop(rij) {
  if (!isToetsLes(rij) || !rij.datum || !E.leerlingen(D.data()).length) return null;
  const bestaand = toetsVanLes(rij.datum, rij);
  if (bestaand) return h("button", { type: "button", class: "chip toets", title: "Naar de toets in Evaluatie",
    onclick: (e) => { e.stopPropagation(); sluitAlleVensters(); staat.weergave = "evaluatie"; gaNaar("toets", bestaand.id); } }, ic("grafiek"), "Toets in Evaluatie →");
  return h("button", { type: "button", class: "chip toets nieuw", title: "Deze toets aanmaken in Evaluatie (datum, vak en groep worden al ingevuld)",
    onclick: (e) => { e.stopPropagation(); openToetsVenster(null, toetsVoorstel(rij.datum, rij)); } }, ic("plus"), "Toets aanmaken in Evaluatie");
}
function sluitAlleVensters() { document.querySelectorAll(".venster").forEach(v => { if (v.terug) v.terug(); else v.remove(); }); }
// Kaart bovenaan Evaluatie: toetsen uit de agenda van de voorbije 3 en de komende 2 weken die nog niet bestaan
let toetsVoorstellenCache = null;
async function zoekToetsVoorstellen() {
  const van = W.plusDagen(W.middernacht(nu()), -21), tot = W.plusDagen(W.middernacht(nu()), 14);
  const weken = staat.weken.filter(w => !w.vakantie && w.maandag <= tot && W.plusDagen(w.maandag, 6) >= van);
  const lessen = await lessenUit(weken);
  return lessen.filter(l => l.datum >= van && l.datum <= tot && isToetsLes(l.rij));
}
function toetsVoorstellenKaart() {
  const vak = levendVak(() => {
    if (!toetsVoorstellenCache) return h("p", { class: "klein" }, "Je agenda wordt doorzocht…");
    const genegeerd = genegeerdeToetsen();
    const open = toetsVoorstellenCache.filter(l => !genegeerd.has(toetsSleutel(l.datum, l.rij)) && !toetsVanLes(l.datum, l.rij));
    if (!open.length) return null;
    return h("div", { class: "kaart toetsvoorstellen" },
      h("h3", {}, ic("kalender"), "Toetsen in je agenda"),
      h("p", { class: "klein" }, "In deze lessen staat “toets”. Met één klik maak je ze aan, met de juiste datum, het vak en de groep."),
      h("ul", {}, open.map(l => {
        const v = toetsVoorstel(l.datum, l.rij);
        return h("li", {},
          h("span", { class: "tijd" }, datumKort(v.datum)),
          h("span", { class: "vak" }, E.VAKKEN[v.vak].naam),
          h("button", { type: "button", class: "link-knop toetsvoorstel-titel", title: "Les bekijken", onclick: () => openLesVenster(l.rij, l.datum) }, v.titel),
          h("span", { class: "knoppen" },
            h("button", { class: "knop klein", onclick: () => openToetsVenster(null, v) }, "Aanmaken"),
            h("button", { class: "knop klein secundair", title: "Geen toets voor Evaluatie (bv. enkel oefenen)", onclick: () => negeerToets(toetsSleutel(l.datum, l.rij)) }, "Negeren")));
      })));
  });
  if (!toetsVoorstellenCache) zoekToetsVoorstellen().then(x => { toetsVoorstellenCache = x; setTimeout(() => { toetsVoorstellenCache = null; }, 60000); if (vak.isConnected) vak.vernieuw(); }).catch(() => { toetsVoorstellenCache = []; });
  return vak;
}

// ----- Leerlingen beheren -----
function toonLeerlingenBeheer(doel) {
  const namen = h("textarea", { rows: 4, placeholder: "Eén naam per lijn (voornaam of initialen volstaat)" });
  const kies = Object.fromEntries(Object.keys(E.GROEPEN).map(k => [k, h("input", { type: "checkbox", checked: k === "klas" || null })]));
  doel.replaceChildren(
    terugKnop(),
    h("div", { class: "nu-kop" }, h("h2", {}, "Leerlingen")),
    h("p", { class: "klein" }, "Deze lijst staat enkel in je eigen Drive (map Coffee!). Voornamen of initialen volstaan."),
    h("div", { class: "kaart" },
      h("h3", {}, "Leerlingen toevoegen"),
      namen,
      h("div", { class: "groepkeuze" }, Object.entries(E.GROEPEN).map(([k, naam]) => h("label", {}, kies[k], " " + naam))),
      h("button", { class: "knop", onclick: () => {
        const lijnen = namen.value.split("\n").map(x => x.trim()).filter(Boolean);
        if (!lijnen.length) return;
        const groepen = Object.keys(kies).filter(k => kies[k].checked);
        D.wijzig(g => lijnen.forEach(n => lijst(g, "leerlingen").push(E.nieuweLeerling(n, groepen))));
        namen.value = "";
        toast(lijnen.length === 1 ? "Leerling toegevoegd" : lijnen.length + " leerlingen toegevoegd");
      } }, "Toevoegen")),
    levendVak(() => {
      const ll = E.leerlingen(D.data());
      if (!ll.length) return h("p", { class: "klein" }, "Nog geen leerlingen.");
      return h("div", { class: "tabelvak" }, h("table", { class: "leerlingtabel" },
        h("thead", {}, h("tr", {}, h("th", {}, "Naam"), Object.values(E.GROEPEN).map(n => h("th", {}, n)), h("th", {}, ""))),
        h("tbody", {}, ll.map(l => {
          const naam = h("input", { type: "text", value: l.naam, "aria-label": "Naam" });
          naam.addEventListener("change", () => { if (naam.value.trim()) D.wijzig(g => { const x = g.leerlingen.find(y => y.id === l.id); x.naam = naam.value.trim(); x.gewijzigd = Date.now(); }); });
          return h("tr", {},
            h("td", {}, naam),
            Object.keys(E.GROEPEN).map(k => {
              const c = h("input", { type: "checkbox", checked: l.groepen.includes(k) || null, "aria-label": E.GROEPEN[k] + " " + l.naam });
              c.addEventListener("change", () => D.wijzig(g => {
                const x = g.leerlingen.find(y => y.id === l.id);
                x.groepen = c.checked ? [...new Set([...x.groepen, k])] : x.groepen.filter(y => y !== k);
                x.gewijzigd = Date.now();
              }));
              return h("td", { class: "midden" }, c);
            }),
            h("td", {}, h("button", { class: "knop klein secundair gevaar", onclick: (e) => {
              const knop = e.currentTarget;
              if (knop.dataset.zeker) { D.wijzig(g => { const x = g.leerlingen.find(y => y.id === l.id); x.verwijderd = true; x.gewijzigd = Date.now(); }); }
              else { knop.dataset.zeker = "1"; knop.textContent = "Zeker?"; }
            } }, "Verwijderen")));
        }))));
    })
  );
}

// ----- Toets aanmaken / aanpassen -----
function openToetsVenster(bestaand = null, voorstel = null) {
  const vs = voorstel || {};
  const soort = h("select", { disabled: bestaand ? true : null, "aria-label": "Soort toets" },
    h("option", { value: "punten", selected: !(E.isWoordlezen(bestaand) || vs.soort === "woordlezen") || null }, "Gewone toets (punten)"),
    h("option", { value: "woordlezen", selected: (E.isWoordlezen(bestaand) || vs.soort === "woordlezen") || null }, "Woordleestoets (woorden in 1 minuut)"));
  const titel = h("input", { type: "text", value: bestaand ? bestaand.titel : vs.titel || "", placeholder: "bv. Toets breuken, dictee kern 7" });
  const vak = h("select", {}, Object.entries(E.VAKKEN).map(([k, v]) => h("option", { value: k, selected: (bestaand ? bestaand.vak : vs.vak || "taal") === k || null }, v.naam)));
  const datum = h("input", { type: "date", value: bestaand ? bestaand.datum : vs.datum || W.isoDatum(nu()) });
  const groep = h("select", {}, Object.entries(E.GROEPEN).map(([k, n]) => h("option", { value: k }, n)));
  groep.value = bestaand ? bestaand.groep : E.VAKKEN[vak.value].groep;
  let groepAangepast = !!bestaand;
  groep.addEventListener("change", () => { groepAangepast = true; });
  vak.addEventListener("change", () => { if (!groepAangepast) groep.value = E.VAKKEN[vak.value].groep; });
  const onderdelen = h("div", { class: "onderdelen" });
  const voegOnderdeelToe = (o = { naam: "", max: "" }) => {
    const rij = h("div", { class: "onderdeel", "data-id": o.id || "" },
      h("input", { type: "text", value: o.naam, placeholder: "Onderdeel (bv. Lezen)", "aria-label": "Naam onderdeel" }),
      h("input", { type: "text", inputmode: "decimal", value: o.max === "" ? "" : E.toonScore(o.max), placeholder: "max", "aria-label": "Maximum", class: "max" }),
      h("button", { type: "button", class: "knop klein secundair", "aria-label": "Onderdeel verwijderen", onclick: () => { if (onderdelen.children.length > 1) rij.remove(); } }, "✕"));
    onderdelen.appendChild(rij);
  };
  (bestaand ? bestaand.onderdelen : [{ naam: "Totaal", max: 20 }]).forEach(voegOnderdeelToe);
  const melding = h("div", { class: "melding" });
  const woordUitleg = h("p", { class: "klein woord-uitleg" }, "Per leerling vul je het aantal woorden goed en fout in (na 1 minuut lezen). Coffee! berekent het aantal gelezen woorden, het percentage juist en vergelijkt elke leerling met het gemiddelde van de groep.");
  const onderdelenVeld = h("div", { class: "veld" }, h("label", {}, "Onderdelen en maximum"),
    h("p", { class: "klein" }, "Eén onderdeel volstaat voor een gewone totaalscore."),
    onderdelen,
    h("button", { type: "button", class: "knop klein secundair", onclick: () => voegOnderdeelToe() }, "＋ Onderdeel"));
  const pasSoortToe = () => {
    const w = soort.value === "woordlezen";
    onderdelenVeld.hidden = w; woordUitleg.hidden = !w;
    titel.placeholder = w ? "bv. Woordleestoets november, DMT kaart 1" : "bv. Toets breuken, dictee kern 7";
  };
  soort.addEventListener("change", pasSoortToe);
  const venster = sluitbaarVenster([
    h("h3", {}, bestaand ? "Toets aanpassen" : "Nieuwe toets"),
    vs.les ? h("p", { class: "klein" }, ic("kalender"), "Ingevuld vanuit je weekagenda. Kijk alles even na.") : null,
    melding,
    h("div", { class: "formulier" },
      h("div", { class: "veld" }, h("label", {}, "Soort"), soort),
      woordUitleg,
      h("div", { class: "veld" }, h("label", {}, "Titel"), titel),
      h("div", { class: "rij-velden" },
        h("div", { class: "veld" }, h("label", {}, "Vak"), vak),
        h("div", { class: "veld" }, h("label", {}, "Datum"), datum),
        h("div", { class: "veld" }, h("label", {}, "Groep"), groep)),
      onderdelenVeld),
    h("div", { class: "knoppen" },
      h("button", { class: "knop", onclick: () => {
        const ond = [...onderdelen.children].map(r => {
          const [n, m] = r.querySelectorAll("input");
          return { id: r.dataset.id || undefined, naam: n.value, max: E.leesScore(m.value) };
        });
        const woord = soort.value === "woordlezen";
        if (!titel.value.trim()) { melding.className = "melding fout"; melding.textContent = "Geef de toets een titel."; return; }
        if (!woord && ond.some(o => typeof o.max !== "number" || o.max <= 0)) { melding.className = "melding fout"; melding.textContent = "Geef elk onderdeel een maximum (bv. 10)."; return; }
        if (bestaand && woord) {
          D.wijzig(g => { const t = g.toetsen.find(x => x.id === bestaand.id); Object.assign(t, { titel: titel.value.trim(), vak: vak.value, datum: datum.value, groep: groep.value, gewijzigd: Date.now() }); });
          venster.sluit(); toon();
        } else if (bestaand) {
          D.wijzig(g => {
            const t = g.toetsen.find(x => x.id === bestaand.id);
            const nieuw = E.nieuweToets({ titel: titel.value, vak: vak.value, datum: datum.value, groep: groep.value, onderdelen: ond });
            Object.assign(t, { titel: nieuw.titel, vak: nieuw.vak, datum: nieuw.datum, groep: nieuw.groep, onderdelen: nieuw.onderdelen, gewijzigd: Date.now() });
          });
          venster.sluit(); toon();
        } else {
          const t = E.nieuweToets({ titel: titel.value, vak: vak.value, datum: datum.value || W.isoDatum(nu()), groep: groep.value, onderdelen: ond, soort: woord ? "woordlezen" : undefined });
          if (vs.les) t.les = vs.les;
          D.wijzig(g => lijst(g, "toetsen").push(t));
          sluitAlleVensters(); staat.weergave = "evaluatie"; gaNaar("toets", t.id);
        }
      } }, bestaand ? "Opslaan" : "Toets aanmaken"),
      h("button", { class: "knop secundair", onclick: () => venster.sluit() }, "Annuleren"))
  ], { klein: true, bewaren: true });
  pasSoortToe();
  setTimeout(() => (bestaand || vs.titel ? titel : soort).focus(), 0);
}

// ----- Woordleestoets: goed / fout invullen, vergelijken met het klasgemiddelde -----
function vergelijkLabel(v, st) {
  if (!v) return h("span", { class: "klein" }, "–");
  const teken = v.verschil > 0 ? "+" : "";
  if (!v.niveau) return h("span", { class: "niveau niv-geen", title: "Te weinig scores om de spreiding te berekenen (minstens " + E.MIN_VOOR_SD + " nodig)" },
    teken + E.toonScore(v.verschil), h("span", { class: "sr-only" }, " woorden t.o.v. het gemiddelde"));
  const info = E.VERGELIJK[v.niveau];
  return h("span", { class: "niveau niv-" + v.niveau,
    title: info.naam + ": " + teken + E.toonScore(v.verschil) + " woorden t.o.v. het klasgemiddelde (" + E.toonScore(st.goed) + "), z = " + E.toonZ(v.z) + " (SD " + E.toonScore(st.sd) + ")" },
    h("span", { class: "niv-icoon", "aria-hidden": "true" }, info.icoon), teken + E.toonScore(v.verschil),
    h("span", { class: "z-score" }, "z " + E.toonZ(v.z)),
    h("span", { class: "sr-only" }, " woorden, " + info.naam.toLowerCase()));
}
// Staafje met het aantal woorden goed en een streepje op het klasgemiddelde
function woordStaaf(goed, gemGoed, schaal, niveau) {
  if (goed == null) return h("span", { class: "klein" }, "");
  const pct = (x) => Math.max(0, Math.min(100, x / (schaal || 1) * 100));
  return h("span", { class: "woordstaaf", "aria-hidden": "true" },
    h("span", { class: "niv-vul-" + (niveau || "goed"), style: "width:" + pct(goed) + "%" }),
    gemGoed != null ? h("span", { class: "gemstreep", style: "left:" + pct(gemGoed) + "%", title: "Klasgemiddelde: " + E.toonScore(gemGoed) }) : null);
}
function woordLegende() {
  return h("div", { class: "legende", "aria-label": "Legende vergelijking met het klasgemiddelde" },
    Object.entries(E.VERGELIJK).map(([k, v]) => h("span", { class: "niveau niv-" + k, title: v.uitleg }, h("span", { class: "niv-icoon" }, v.icoon), v.naam, h("span", { class: "z-score" }, v.uitleg))),
    h("span", { class: "klein" }, "| = klasgemiddelde · z = afstand tot het gemiddelde in standaardafwijkingen (SD) van deze toets"));
}

function toonWoordleestoets(doel, toets) {
  const g = D.data();
  const ll = E.leerlingenVanToets(g, toets);
  const wijzig = (lid, oid, waarde) => D.wijzig(gg => {
    const t = gg.toetsen.find(x => x.id === toets.id);
    t.scores[lid] = t.scores[lid] || {};
    if (waarde == null) delete t.scores[lid][oid]; else t.scores[lid][oid] = waarde;
    if (waarde === "afw" || waarde === "vrij") { t.scores[lid].goed = waarde; t.scores[lid].fout = waarde; }
    else if (t.scores[lid][oid === "goed" ? "fout" : "goed"] === "afw" || t.scores[lid][oid === "goed" ? "fout" : "goed"] === "vrij") delete t.scores[lid][oid === "goed" ? "fout" : "goed"];
    t.gewijzigd = Date.now();
  });
  const cel = {};          // per leerling: gelezen, juist, vergelijking, staaf
  const voet = { goed: h("td", { class: "gem" }), fout: h("td", { class: "gem" }), gelezen: h("td", { class: "gem" }), juist: h("td", { class: "gem" }), verg: h("td", { class: "gem" }) };
  const samenvatting = h("div", { class: "woord-samenvatting", role: "status" });
  const invoer = [];
  const herbereken = () => {
    const t = D.data().toetsen.find(x => x.id === toets.id);
    const st = E.woordStatistiek(D.data(), t);
    const schaal = Math.max(st.hoogste || 0, 1) * 1.05;
    for (const l of ll) {
      const r = E.woordResultaat(t, l.id);
      const v = E.vergelijk(r.goed, st);
      const c = cel[l.id];
      c.gelezen.textContent = r.gelezen != null ? E.toonScore(r.gelezen) : (r.status === "afw" || r.status === "vrij" ? r.status : "");
      c.juist.textContent = r.nauwkeurig != null ? r.nauwkeurig + "%" : "";
      c.verg.replaceChildren(r.goed != null ? h("span", { class: "woordverg" }, woordStaaf(r.goed, st.goed, schaal, v && v.niveau), vergelijkLabel(v, st)) : "");
    }
    voet.goed.textContent = E.toonScore(st.goed); voet.fout.textContent = E.toonScore(st.fout);
    voet.verg.textContent = st.sd != null ? "SD " + E.toonScore(st.sd) + " · variantie " + E.toonScore(st.variantie) : "";
    voet.gelezen.textContent = E.toonScore(st.gelezen); voet.juist.textContent = st.nauwkeurig != null ? Math.round(st.nauwkeurig) + "%" : "";
    samenvatting.replaceChildren(...(st.goed == null ? [h("span", { class: "klein" }, "Nog geen resultaten.")] : [
      h("span", { class: "woord-kerngetal" }, h("strong", {}, E.toonScore(st.goed)), " woorden goed per minuut"),
      h("span", {}, "gemiddeld in de " + E.GROEPEN[toets.groep].toLowerCase()),
      h("span", { class: "klein" }, (st.sd != null ? "spreiding ± " + E.toonScore(st.sd) + " (SD) · " : "") + E.toonScore(st.fout) + " fout · " + (st.nauwkeurig != null ? Math.round(st.nauwkeurig) + "% juist · " : "") + st.ingevuld + "/" + st.aantal + " ingevuld"),
      st.n < E.MIN_VOOR_SD ? h("span", { class: "klein" }, "Vanaf " + E.MIN_VOOR_SD + " scores kleurt Coffee! elke leerling volgens de standaardafwijking.") : null].filter(Boolean)));
  };
  const rijen = ll.map((l, ri) => {
    const s = toets.scores[l.id] || {};
    invoer[ri] = [];
    const velden = ["goed", "fout"].map((oid, ci) => {
      const veld = h("input", { type: "text", inputmode: "numeric", class: "score", value: E.toonScore(s[oid]), "aria-label": l.naam + ", woorden " + oid, autocomplete: "off" });
      invoer[ri][ci] = veld;
      const bewaar = () => {
        const w = E.leesScore(veld.value);
        const fout = w === undefined || (typeof w === "number" && (w < 0 || w > 400 || !Number.isInteger(w)));
        veld.classList.toggle("fout", fout);
        veld.title = fout ? "Typ een geheel getal, a (afwezig) of v (vrijgesteld)" : "";
        if (fout) return;
        const nu_ = (D.data().toetsen.find(x => x.id === toets.id).scores[l.id] || {})[oid];
        if (w !== nu_) {
          wijzig(l.id, oid, w);
          if (w === "afw" || w === "vrij") invoer[ri].forEach(v => { v.value = w; v.classList.remove("fout"); });
          herbereken();
        }
      };
      veld.addEventListener("change", bewaar);
      veld.addEventListener("blur", bewaar);
      veld.addEventListener("focus", () => veld.select());
      veld.addEventListener("keydown", (e) => {
        const ga = (r, c) => { const v = invoer[r] && invoer[r][c]; if (v) { e.preventDefault(); bewaar(); v.focus(); } };
        // Enter: van "goed" naar "fout" bij dezelfde leerling, van "fout" naar "goed" bij de volgende
        if (e.key === "Enter") { const st_ = E.leesScore(veld.value); if (ci === 0 && st_ !== "afw" && st_ !== "vrij") ga(ri, 1); else ga(ri + 1, 0); }
        else if (e.key === "ArrowDown") ga(ri + 1, ci);
        else if (e.key === "ArrowUp") ga(ri - 1, ci);
        else if (e.key === "ArrowRight" && veld.selectionStart === veld.value.length) ga(ri, ci + 1);
        else if (e.key === "ArrowLeft" && veld.selectionStart === 0) ga(ri, ci - 1);
      });
      return h("td", {}, veld);
    });
    cel[l.id] = { gelezen: h("td", { class: "totaal" }), juist: h("td", { class: "pct" }), verg: h("td", { class: "verg" }) };
    return h("tr", {}, h("th", { scope: "row" }, h("button", { class: "linkknop", onclick: () => gaNaar("leerling", l.id) }, l.naam)),
      velden, cel[l.id].gelezen, cel[l.id].juist, cel[l.id].verg);
  });
  const tabel = h("table", { class: "puntentabel woordtabel" },
    h("thead", {}, h("tr", {}, h("th", {}, "Leerling"), h("th", {}, "Goed"), h("th", {}, "Fout"), h("th", {}, "Gelezen"), h("th", {}, "Juist"), h("th", {}, "T.o.v. klasgemiddelde"))),
    h("tbody", {}, rijen),
    h("tfoot", {}, h("tr", {}, h("th", { scope: "row" }, "Klasgemiddelde"), voet.goed, voet.fout, voet.gelezen, voet.juist, voet.verg)));
  let wisZeker = false;
  doel.replaceChildren(
    terugKnop(),
    h("div", { class: "nu-kop" },
      h("div", {}, h("h2", {}, toets.titel), h("div", { class: "klein" }, "Woordleestoets · " + E.VAKKEN[toets.vak].naam + ", " + datumKort(toets.datum) + ", " + E.GROEPEN[toets.groep].toLowerCase())),
      h("div", { class: "knoppen" },
        h("button", { class: "knop secundair", onclick: async () => {
          try { await navigator.clipboard.writeText(E.alsTabel(D.data(), D.data().toetsen.find(x => x.id === toets.id))); toast("Gekopieerd", "Plak in Google Sheets, Docs of Excel"); }
          catch (e) { toast("Kopiëren lukte niet"); }
        } }, ic("klembord"), "Kopiëren"),
        h("button", { class: "knop secundair", onclick: () => openToetsVenster(toets) }, ic("potlood"), "Aanpassen"))),
    ...(ll.length ? [samenvatting, woordLegende(), h("div", { class: "tabelvak" }, tabel)]
      : [h("p", {}, "Er zitten nog geen leerlingen in de " + E.GROEPEN[toets.groep].toLowerCase() + ". ", h("button", { class: "linkknop", onclick: () => gaNaar("leerlingen") }, "Leerlingen beheren"))]),
    h("p", { class: "klein" }, "Typ het aantal woorden goed, Enter, het aantal fout, Enter: dan ga je naar de volgende leerling. a = afwezig, v = vrijgesteld (tellen niet mee in het gemiddelde). Alles wordt meteen bewaard."),
    h("button", { class: "knop klein secundair gevaar", onclick: (e) => {
      if (!wisZeker) { wisZeker = true; e.currentTarget.textContent = "Zeker? Klik nog eens om de toets te verwijderen"; return; }
      D.wijzig(gg => { const t = gg.toetsen.find(x => x.id === toets.id); t.verwijderd = true; t.gewijzigd = Date.now(); });
      gaNaar("lijst");
    } }, "Toets verwijderen"));
  herbereken();
  setTimeout(() => { const eerste = invoer.find(r => r && r.some(v => !v.value)); const v = eerste ? eerste.find(x => !x.value) : null; if (v && matchMedia("(pointer: fine)").matches) v.focus(); }, 0);
}

// ----- Punten invoeren -----
function toonToets(doel, toets) {
  if (E.isWoordlezen(toets)) return toonWoordleestoets(doel, toets);
  const g = D.data();
  const ll = E.leerlingenVanToets(g, toets);
  const max = E.maxVan(toets);
  const wijzigScore = (lid, oid, waarde) => D.wijzig(gg => {
    const t = gg.toetsen.find(x => x.id === toets.id);
    t.scores[lid] = t.scores[lid] || {};
    if (waarde == null) delete t.scores[lid][oid]; else t.scores[lid][oid] = waarde;
    t.gewijzigd = Date.now();
  });
  const totaalCellen = {}, gemCellen = [];
  const herbereken = () => {
    const t = D.data().toetsen.find(x => x.id === toets.id);
    for (const l of ll) {
      const r = E.resultaat(t, l.id);
      totaalCellen[l.id].tot.textContent = r.totaal != null ? E.toonScore(r.totaal) + (r.max !== max ? " /" + E.toonScore(r.max) : "") : "";
      totaalCellen[l.id].pct.replaceChildren(r.procent != null ? niveauLabel(r.procent) : r.status === "leeg" ? h("span", { class: "klein" }, "") : h("span", { class: "niveau niv-geen" }, procentTekst(r)));
    }
    const st = E.statistiek(D.data(), t);
    st.perOnderdeel.forEach((w, i) => { gemCellen[i].textContent = w == null ? "" : E.toonScore(w); });
    gemCellen[gemCellen.length - 1].replaceChildren(st.gemiddelde != null ? niveauLabel(st.gemiddelde) : "");
  };
  const invoer = [];   // [rij][kolom]
  const rijen = ll.map((l, ri) => {
    const s = toets.scores[l.id] || {};
    invoer[ri] = [];
    const cellen = toets.onderdelen.map((o, ci) => {
      const veld = h("input", { type: "text", inputmode: "decimal", class: "score", value: E.toonScore(s[o.id]), "aria-label": l.naam + ", " + o.naam + " (max " + E.toonScore(o.max) + ")", autocomplete: "off" });
      invoer[ri][ci] = veld;
      const bewaar = () => {
        const w = E.leesScore(veld.value);
        const fout = w === undefined || (typeof w === "number" && w > o.max);
        veld.classList.toggle("fout", fout);
        veld.title = fout ? (w === undefined ? "Typ een getal, a (afwezig) of v (vrijgesteld)" : "Meer dan het maximum (" + E.toonScore(o.max) + ")") : "";
        if (fout) return;
        if (w !== s[o.id]) { s[o.id] = w; wijzigScore(l.id, o.id, w); herbereken(); }
      };
      veld.addEventListener("change", bewaar);
      veld.addEventListener("blur", bewaar);
      veld.addEventListener("focus", () => veld.select());
      veld.addEventListener("keydown", (e) => {
        const ga = (r, c) => { const v = invoer[r] && invoer[r][c]; if (v) { e.preventDefault(); bewaar(); v.focus(); } };
        if (e.key === "Enter" || e.key === "ArrowDown") ga(ri + 1, ci);
        else if (e.key === "ArrowUp") ga(ri - 1, ci);
        else if (e.key === "ArrowRight" && veld.selectionStart === veld.value.length) ga(ri, ci + 1);
        else if (e.key === "ArrowLeft" && veld.selectionStart === 0) ga(ri, ci - 1);
      });
      return h("td", {}, veld);
    });
    totaalCellen[l.id] = { tot: h("td", { class: "totaal kol-totaal" }), pct: h("td", { class: "pct" }) };
    return h("tr", {}, h("th", { scope: "row" }, h("button", { class: "linkknop", onclick: () => gaNaar("leerling", l.id) }, l.naam)),
      cellen, totaalCellen[l.id].tot, totaalCellen[l.id].pct);
  });
  toets.onderdelen.forEach(() => gemCellen.push(h("td", { class: "gem" })));
  gemCellen.push(h("td", { class: "gem kol-totaal" }));   // totaal (leeg)
  gemCellen.push(h("td", { class: "gem pct" }));
  const tabel = h("table", { class: "puntentabel" + (toets.onderdelen.length === 1 ? " een-onderdeel" : "") },
    h("thead", {}, h("tr", {}, h("th", {}, "Leerling"),
      toets.onderdelen.map(o => h("th", {}, o.naam, h("span", { class: "max" }, "/" + E.toonScore(o.max)))),
      h("th", { class: "kol-totaal" }, "Totaal", h("span", { class: "max" }, "/" + E.toonScore(max))), h("th", {}, "%"))),
    h("tbody", {}, rijen),
    h("tfoot", {}, h("tr", {}, h("th", { scope: "row" }, "Gemiddelde"), gemCellen.slice(0, toets.onderdelen.length), gemCellen[gemCellen.length - 2], gemCellen[gemCellen.length - 1])));
  let wisZeker = false;
  doel.replaceChildren(
    terugKnop(),
    h("div", { class: "nu-kop" },
      h("div", {}, h("h2", {}, toets.titel), h("div", { class: "klein" }, E.VAKKEN[toets.vak].naam + ", " + datumKort(toets.datum) + ", " + E.GROEPEN[toets.groep].toLowerCase())),
      h("div", { class: "knoppen" },
        h("button", { class: "knop secundair", onclick: async () => {
          try { await navigator.clipboard.writeText(E.alsTabel(D.data(), D.data().toetsen.find(x => x.id === toets.id))); toast("Gekopieerd", "Plak in Google Sheets, Docs of Excel"); }
          catch (e) { toast("Kopiëren lukte niet"); }
        } }, ic("klembord"), "Kopiëren"),
        h("button", { class: "knop secundair", onclick: () => openToetsVenster(toets) }, ic("potlood"), "Aanpassen"))),
    ...(ll.length ? [legende(), h("div", { class: "tabelvak" }, tabel)]
      : [h("p", {}, "Er zitten nog geen leerlingen in de " + E.GROEPEN[toets.groep].toLowerCase() + ". ", h("button", { class: "linkknop", onclick: () => gaNaar("leerlingen") }, "Leerlingen beheren"))]),
    h("p", { class: "klein" }, "Typ een score en druk op Enter om naar de volgende leerling te gaan. a = afwezig, v = vrijgesteld (telt niet mee). Alles wordt meteen bewaard."),
    h("button", { class: "knop klein secundair gevaar", onclick: (e) => {
      if (!wisZeker) { wisZeker = true; e.currentTarget.textContent = "Zeker? Klik nog eens om de toets te verwijderen"; return; }
      D.wijzig(gg => { const t = gg.toetsen.find(x => x.id === toets.id); t.verwijderd = true; t.gewijzigd = Date.now(); });
      gaNaar("lijst");
    } }, "Toets verwijderen"));
  herbereken();
  setTimeout(() => { const eerste = invoer.find(r => r && r.some(v => !v.value)); const v = eerste ? eerste.find(x => !x.value) : null; if (v && matchMedia("(pointer: fine)").matches) v.focus(); }, 0);
}

// ----- Klasoverzicht per vak: leerlingen × toetsen -----
function toonKlasoverzicht(doel, vak) {
  const ko = E.klasoverzicht(D.data(), vak);
  const info = E.VAKKEN[vak];
  const kop = h("tr", {}, h("th", { class: "n" }, "Leerling"),
    ko.toetsen.map(t => h("th", { title: t.titel + " (" + datumKort(t.datum) + ")" },
      h("button", { class: "linkknop kolomkop", onclick: () => gaNaar("toets", t.id) }, h("span", { class: "kolomdatum" }, datumKort(t.datum)), h("span", { class: "kolomtitel" }, t.titel)))),
    h("th", {}, "Gemiddeld"));
  const rijen = ko.rijen.map(r => h("tr", {},
    h("th", { class: "n", scope: "row" }, h("button", { class: "linkknop", onclick: () => gaNaar("leerling", r.leerling.id) }, r.leerling.naam)),
    r.cellen.map((c, i) => {
      const t = ko.toetsen[i];
      if (!c) return h("td", { class: "cel niet", title: "Niet in de groep van deze toets" }, "");
      if (c.status === "leeg") return h("td", { class: "cel open", title: "Nog geen punten" }, h("button", { class: "celknop", onclick: () => gaNaar("toets", t.id), "aria-label": "Punten invullen voor " + t.titel }, "+"));
      if (c.procent == null) return h("td", { class: "cel niv-geen" }, c.status === "afw" ? "afw" : "vrij");
      const n = E.niveau(c.procent, grenzen());
      return h("td", { class: "cel niv-" + n, title: r.leerling.naam + ", " + t.titel + ": " + E.toonScore(c.totaal) + "/" + E.toonScore(c.max) + " (" + E.NIVEAUS[n].naam.toLowerCase() + ")" },
        h("span", { class: "niv-icoon", "aria-hidden": "true" }, E.NIVEAUS[n].icoon), c.procent + "%");
    }),
    h("td", { class: "gem-cel" }, r.gemiddelde != null ? niveauLabel(r.gemiddelde) : h("span", { class: "klein" }, "–"), trendTeken(r.trend))));
  doel.replaceChildren(
    terugKnop(),
    h("div", { class: "nu-kop" }, h("div", {}, h("h2", {}, "Klasoverzicht " + info.naam.toLowerCase().replace("wo", "WO")),
      h("div", { class: "klein" }, E.GROEPEN[info.groep] + ", " + ko.toetsen.length + (ko.toetsen.length === 1 ? " toets" : " toetsen")))),
    legende(),
    ko.toetsen.length && ko.rijen.length
      ? h("div", { class: "tabelvak" }, h("table", { class: "klastabel" }, h("thead", {}, kop), h("tbody", {}, rijen)))
      : h("p", { class: "klein" }, "Nog geen toetsen of leerlingen voor " + info.naam.toLowerCase() + "."),
    h("p", { class: "klein" }, "Pijltje = trend: het laatste resultaat tegenover de vorige toetsen (↗ beter, ↘ minder, → gelijk). Klik op een toets of leerling voor details."),
    woordKlasoverzicht(vak));
}

function woordKlasoverzicht(vak) {
  const wo = E.woordOverzicht(D.data(), vak);
  if (!wo.toetsen.length) return null;
  const kop = h("tr", {}, h("th", { class: "n" }, "Leerling"),
    wo.toetsen.map(t => h("th", { title: t.titel + " (" + datumKort(t.datum) + ")" },
      h("button", { class: "linkknop kolomkop", onclick: () => gaNaar("toets", t.id) }, h("span", { class: "kolomdatum" }, datumKort(t.datum)), h("span", { class: "kolomtitel" }, t.titel)))),
    h("th", {}, "Trend"));
  const rijen = wo.rijen.map(r => h("tr", {},
    h("th", { class: "n", scope: "row" }, h("button", { class: "linkknop", onclick: () => gaNaar("leerling", r.leerling.id) }, r.leerling.naam)),
    r.cellen.map((c, i) => {
      const t = wo.toetsen[i];
      if (!c) return h("td", { class: "cel niet" }, "");
      if (c.status === "leeg") return h("td", { class: "cel open" }, h("button", { class: "celknop", onclick: () => gaNaar("toets", t.id), "aria-label": "Invullen voor " + t.titel }, "+"));
      if (c.goed == null) return h("td", { class: "cel niv-geen" }, c.status === "afw" ? "afw" : c.status === "vrij" ? "vrij" : "…");
      const v = c.vergelijking;
      const n = v && v.niveau;
      return h("td", { class: "cel niv-" + (n || "geen"), title: r.leerling.naam + ": " + c.goed + " goed, " + (c.fout ?? "?") + " fout; klas " + E.toonScore(wo.stats[i].goed) +
        (n ? ", z = " + E.toonZ(v.z) + " (" + E.VERGELIJK[n].naam.toLowerCase() + ")" : "") },
        h("span", { class: "niv-icoon", "aria-hidden": "true" }, n ? E.VERGELIJK[n].icoon : ""), String(c.goed));
    }),
    h("td", { class: "gem-cel" }, trendTeken(r.trend) || h("span", { class: "klein" }, "–"))));
  const voet = h("tr", {}, h("th", { class: "n", scope: "row" }, "Klasgemiddelde"),
    wo.stats.map(st => h("td", { class: "gem" }, st.goed == null ? "" : E.toonScore(st.goed), st.sd != null ? h("span", { class: "klein sd" }, " ±" + E.toonScore(st.sd)) : null)), h("td", {}));
  return h("section", { class: "woordoverzicht" },
    h("h3", { class: "sectie" }, ic("boek"), "Woordlezen (woorden goed per minuut)"),
    woordLegende(),
    h("div", { class: "tabelvak" }, h("table", { class: "klastabel" }, h("thead", {}, kop), h("tbody", {}, rijen), h("tfoot", {}, voet))),
    h("p", { class: "klein" }, "De kleur vergelijkt elke leerling met het gemiddelde van de groep op die toets, in standaardafwijkingen (± = SD van die toets). De trend vergelijkt het laatste aantal woorden goed met de vorige keren (5 woorden of meer verschil)."));
}

// ----- Overzicht per leerling -----
function toonLeerling(doel, l) {
  const ov = E.overzichtLeerling(D.data(), l.id);
  const woordRijen = (vak) => E.toetsen(D.data()).filter(t => E.isWoordlezen(t) && t.vak === vak && t.scores[l.id] && Object.keys(t.scores[l.id]).length).reverse()
    .map(t => ({ t, r: E.woordResultaat(t, l.id), st: E.woordStatistiek(D.data(), t) }));
  const blokken = Object.entries(E.VAKKEN).map(([vak, info]) => {
    const o = ov[vak];
    return h("section", { class: "kaart" },
      h("header", {}, h("h3", {}, info.naam),
        o.gemiddelde != null ? h("span", { class: "klein" }, "gemiddeld ") : null, o.gemiddelde != null ? niveauLabel(o.gemiddelde) : null,
        trendTeken(E.trend(o.rijen.map(r => r.res.procent)))),
      o.rijen.length ? h("table", { class: "overzichttabel" },
        h("thead", {}, h("tr", {}, h("th", {}, "Datum"), h("th", {}, "Toets"), h("th", {}, "Score"), h("th", {}, "Resultaat"))),
        h("tbody", {}, o.rijen.map(({ toets, res }) => h("tr", {},
          h("td", { class: "tijd" }, datumKort(toets.datum)),
          h("td", {}, h("button", { class: "linkknop", onclick: () => gaNaar("toets", toets.id) }, toets.titel)),
          h("td", {}, res.totaal != null ? E.toonScore(res.totaal) + "/" + E.toonScore(res.max) : ""),
          h("td", {}, res.procent != null ? procentStaaf(res.procent, toets.titel + ": " + res.procent + "%") : h("span", { class: "niveau niv-geen" }, procentTekst(res)))))))
        : h("p", { class: "klein" }, o.rijen.length || woordRijen(vak).length ? "" : "Nog geen toetsen."),
      woordRijen(vak).length ? h("div", { class: "woordleerling" },
        h("h4", {}, ic("boek"), "Woordlezen", trendTeken(E.trend(woordRijen(vak).map(x => x.r.goed)))),
        h("table", { class: "overzichttabel" },
          h("thead", {}, h("tr", {}, h("th", {}, "Datum"), h("th", {}, "Toets"), h("th", {}, "Goed / fout"), h("th", {}, "T.o.v. klas"))),
          h("tbody", {}, woordRijen(vak).map(({ t, r, st }) => h("tr", {},
            h("td", { class: "tijd" }, datumKort(t.datum)),
            h("td", {}, h("button", { class: "linkknop", onclick: () => gaNaar("toets", t.id) }, t.titel)),
            h("td", {}, r.goed != null ? r.goed + " goed · " + (r.fout ?? "?") + " fout" + (r.nauwkeurig != null ? " (" + r.nauwkeurig + "%)" : "") : h("span", { class: "niveau niv-geen" }, r.status)),
            h("td", {}, r.goed != null ? h("span", { class: "woordverg" }, vergelijkLabel(E.vergelijk(r.goed, st), st), h("span", { class: "klein" }, " klas " + E.toonScore(st.goed) + (st.sd != null ? " ± " + E.toonScore(st.sd) : ""))) : "")))))) : null);
  });
  doel.replaceChildren(
    terugKnop(),
    h("div", { class: "nu-kop" }, h("div", {}, h("h2", {}, l.naam), h("div", { class: "klein" }, l.groepen.map(k => E.GROEPEN[k]).join(", ") || "geen groep"))),
    ...blokken);
}

// ----- Overzicht afdrukken (opslaan als pdf) -----
// Per leerling een pagina: per vak elke toets met de score zoals ingegeven en omgezet naar 10 (op een half punt),
// de onderdelen eronder, onderaan een gemiddelde op 10 per vak. Woordleestoetsen apart (goed/fout, niet op 10).
// Geen klasgemiddelden (het blad kan naar ouders). Afdrukken via de browser: "Opslaan als pdf". Niets wordt bewaard.
function openAfdrukVenster() {
  const ll = E.leerlingen(D.data());
  const vinken = new Map(ll.map(l => [l.id, h("input", { type: "checkbox", checked: true })]));
  const van = h("input", { type: "date", "aria-label": "Van" });
  const tot = h("input", { type: "date", "aria-label": "Tot en met" });
  const melding = h("p", { class: "klein", role: "status" });
  const alle = (aan) => vinken.forEach(v => { v.checked = aan; });
  const venster = sluitbaarVenster([
    h("h2", {}, "Overzicht afdrukken"),
    h("p", { class: "klein" }, "Per leerling een pagina met alle toetsen per vak. Elke score staat er zoals je hem ingaf én omgezet naar 10. Kies in het afdrukvenster “Opslaan als pdf”."),
    h("h3", { class: "sectie" }, "Welke toetsen?"),
    h("div", { class: "pdf-periode" }, h("label", {}, "Van ", van), h("label", {}, "Tot en met ", tot)),
    h("p", { class: "klein" }, "Leeg laten = alle toetsen."),
    h("h3", { class: "sectie" }, "Welke leerlingen?"),
    h("div", { class: "knoppen" },
      h("button", { class: "knop klein secundair", onclick: () => alle(true) }, "Iedereen"),
      h("button", { class: "knop klein secundair", onclick: () => alle(false) }, "Niemand")),
    h("div", { class: "groepkeuze" }, ll.map(l => h("label", {}, vinken.get(l.id), " " + l.naam))),
    melding,
    h("div", { class: "knoppen" },
      h("button", { class: "knop", onclick: () => {
        const ids = ll.filter(l => vinken.get(l.id).checked).map(l => l.id);
        if (!ids.length) { melding.textContent = "Duid minstens één leerling aan."; return; }
        if (van.value && tot.value && van.value > tot.value) { melding.textContent = "De datum “van” ligt na “tot en met”."; return; }
        venster.sluit();
        drukOverzichtAf(ids, { van: van.value, tot: tot.value });
      } }, ic("printer"), "Afdrukken"),
      h("button", { class: "knop secundair", onclick: () => venster.sluit() }, "Annuleren"))
  ], { klein: true });
}

function drukOverzichtAf(ids, periode) {
  const g = D.data();
  const getal = (w) => E.toonScore(w);
  const opTien = (x) => x == null ? "" : getal(x) + "/10";
  const waarde = (w, max) => w == null ? "–" : w === "afw" ? "afw" : w === "vrij" ? "vrij" : getal(w) + (max ? "/" + getal(max) : "");
  const lang = (iso) => datumTekst(W.vanIso(iso), { day: "numeric", month: "long", year: "numeric" });
  const kort = (iso) => datumTekst(W.vanIso(iso), { day: "numeric", month: "short" });
  const vandaag = nu();
  const jaar = W.schooljaarVan(periode.van ? W.vanIso(periode.van) : vandaag);
  const periodeTekst = periode.van && periode.tot ? "toetsen van " + lang(periode.van) + " tot en met " + lang(periode.tot)
    : periode.van ? "toetsen vanaf " + lang(periode.van) : periode.tot ? "toetsen tot en met " + lang(periode.tot) : "alle toetsen";
  const paginas = ids.map(id => {
    const l = g.leerlingen.find(x => x.id === id);
    const vakken = E.afdrukLeerling(g, id, periode);
    return h("section", { class: "pdf-leerling" },
      h("header", { class: "pdf-kop" },
        h("h1", {}, l.naam),
        h("p", {}, "Evaluatieoverzicht · schooljaar " + jaar + "–" + (jaar + 1) + " · " + periodeTekst),
        h("p", {}, "Afgedrukt op " + datumTekst(vandaag, { day: "numeric", month: "long", year: "numeric" }))),
      vakken.length ? vakken.map(v => h("section", { class: "pdf-vak" },
        h("h2", {}, v.naam, v.gemiddelde != null ? h("span", { class: "pdf-gem" }, "gemiddeld " + opTien(v.gemiddelde)) : null),
        v.rijen.length ? h("table", {},
          h("thead", {}, h("tr", {}, h("th", { class: "d" }, "Datum"), h("th", {}, "Toets"), h("th", { class: "s" }, "Score"), h("th", { class: "s" }, "Op 10"))),
          v.rijen.map(r => {
            const enkel = r.toets.onderdelen.length === 1;
            const totaal = r.status === "leeg" ? "–" : r.status === "afw" || r.status === "vrij" ? r.status
              : getal(r.totaal) + "/" + getal(r.max) + (r.status === "onvolledig" ? "*" : "");
            return h("tbody", {},
              h("tr", { class: "pdf-toets" },
                h("td", { class: "d" }, kort(r.toets.datum)), h("td", {}, r.toets.titel),
                h("td", { class: "s" }, totaal), h("td", { class: "s" }, opTien(r.op10))),
              enkel ? null : r.onderdelen.map(o => h("tr", { class: "pdf-onderdeel" },
                h("td", { class: "d" }), h("td", {}, o.naam),
                h("td", { class: "s" }, waarde(o.waarde, o.max)), h("td", { class: "s" }, opTien(o.op10)))));
          })) : null,
        v.woord.length ? h("table", { class: "pdf-woord" },
          h("thead", {}, h("tr", {}, h("th", { class: "d" }, "Datum"), h("th", {}, "Woordlezen (per minuut)"), h("th", { class: "s" }, "Goed"), h("th", { class: "s" }, "Fout"))),
          h("tbody", {}, v.woord.map(({ toets, res }) => h("tr", {},
            h("td", { class: "d" }, kort(toets.datum)), h("td", {}, toets.titel),
            h("td", { class: "s" }, res.status === "afw" || res.status === "vrij" ? res.status : res.goed == null ? "–" : getal(res.goed)),
            h("td", { class: "s" }, res.status === "afw" || res.status === "vrij" ? "" : res.fout == null ? "–" : getal(res.fout)))))) : null))
        : h("p", {}, "Geen toetsen in deze periode."),
      vakken.some(v => v.rijen.some(r => r.status === "onvolledig")) ? h("p", { class: "pdf-voet" }, "* Niet alle onderdelen zijn ingevuld; het totaal telt enkel de ingevulde onderdelen.") : null,
      h("p", { class: "pdf-voet" }, "afw = afwezig · vrij = vrijgesteld (telt niet mee) · – = niet ingevuld. Omgezet naar 10 en afgerond op een half punt."));
  });
  document.getElementById("afdruk")?.remove();
  const blad = h("div", { id: "afdruk" }, paginas);
  document.body.appendChild(blad);
  document.body.classList.add("drukt-af");
  const opruimen = () => { blad.remove(); document.body.classList.remove("drukt-af"); window.removeEventListener("afterprint", opruimen); };
  window.addEventListener("afterprint", opruimen);
  setTimeout(() => window.print(), 50);
}

// ---------- Huiswerk ----------
const hw = { vak: "taal", alles: false, weggevallen: false, scroll: null, focus: null };
const ZICHTBAAR = 10;

function huiswerkVanaf() {
  if (!staat.inst.huiswerkVanaf) { staat.inst.huiswerkVanaf = W.isoDatum(W.maandagVan(nu())); bewaarInstellingen(); }
  return staat.inst.huiswerkVanaf;
}
function huiswerkKolommen(vak, opties = {}) {
  return H.kolommen(D.data(), vak, {
    maandagen: staat.weken.filter(w => !w.vakantie).map(w => W.isoDatum(w.maandag)),
    vanaf: huiswerkVanaf(), tot: W.isoDatum(nu()), metWeggevallen: hw.weggevallen, ...opties
  });
}

function hwBol(t) {
  return h("span", { class: "hw-bol hw-" + t, "aria-hidden": "true" }, H.TOESTANDEN[t].teken);
}

function toonHuiswerk(doel) {
  const g = D.data();
  const heeftLeerlingen = E.leerlingen(g).length > 0;
  const tabs = h("div", { class: "filter", role: "group", "aria-label": "Vak" },
    Object.entries(H.HW_VAKKEN).map(([k, v]) => h("button", { class: "filterknop" + (hw.vak === k ? " actief" : ""), "aria-pressed": hw.vak === k ? "true" : "false",
      onclick: () => { hw.vak = k; hw.scroll = null; toon(); } }, v.naam + " (" + E.GROEPEN[v.groep].toLowerCase() + ")")));
  doel.replaceChildren(...[
    h("div", { class: "nu-kop" }, h("h2", {}, "Huiswerk"),
      h("div", { class: "knoppen" }, heeftLeerlingen ? h("button", { class: "knop secundair", onclick: () => openExtraHuistaak() }, "＋ Extra huistaak") : null)),
    !heeftLeerlingen ? h("div", { class: "kaart leeg-staat" }, h("h3", {}, "Eerst je leerlingen"),
      h("p", {}, "Het huiswerkrooster gebruikt de leerlingen en groepen uit Evaluatie. Voeg ze daar toe en duid de taalgroep en rekengroep aan."),
      h("button", { class: "knop", onclick: () => { staat.weergave = "evaluatie"; gaNaar("leerlingen"); } }, "Leerlingen toevoegen")) : null,
    heeftLeerlingen ? tabs : null,
    heeftLeerlingen ? h("div", { class: "legende hw-legende", "aria-label": "Legende" },
      ["open", "in", "laat"].map(t => h("span", {}, hwBol(t), H.TOESTANDEN[t].naam)),
      h("span", { class: "klein" }, "Klik om te wisselen.")) : null,
    heeftLeerlingen ? levendVak(() => huiswerkRooster()) : null].filter(Boolean));
}

function huiswerkRooster() {
  const g = D.data();
  const alle = huiswerkKolommen(hw.vak);
  const kols = hw.alles ? alle : alle.slice(-ZICHTBAAR);
  const ll = H.leerlingenVan(g, hw.vak, kols);
  const info = H.HW_VAKKEN[hw.vak];
  if (!ll.length) return h("p", { class: "klein" }, "Nog niemand in de " + E.GROEPEN[info.groep].toLowerCase() + ". Duid dit aan bij Evaluatie → Leerlingen.");
  if (!kols.length) return h("div", { class: "kaart leeg-staat" }, h("p", {},
    "Nog geen huistaken " + info.naam.toLowerCase() + ". Elke " + (hw.vak === "taal" ? "maandag" : "donderdag") + " komt er automatisch een kolom bij (in weken met een weekagenda)."),
    h("button", { class: "knop secundair", onclick: () => openExtraHuistaak() }, "＋ Extra huistaak"));

  const kop = h("tr", {}, h("th", { class: "n", scope: "col" }, "Leerling"),
    kols.map(k => h("th", { scope: "col", class: k.weggevallen ? "weggevallen" : "" },
      h("button", { class: "linkknop kolomkop", onclick: () => openHuistaak(k), title: "Huistaak aanpassen" },
        h("span", { class: "kolomdatum" }, datumKort(k.datum)), h("span", { class: "kolomtitel" }, k.extra ? ic("plus", "extra") : null, H.kolomTitel(k) + (k.weggevallen ? " (valt weg)" : ""))))),
    h("th", { scope: "col", class: "hw-som" }, "Te laat / open"));
  const rijen = ll.map(l => {
    const tel = H.telling(kols.filter(k => !k.weggevallen), l.id);
    return h("tr", {},
      h("th", { class: "n", scope: "row" }, l.naam),
      kols.map(k => {
        if (k.weggevallen) return h("td", { class: "hw-cel weg" }, "–");
        const t = H.toestand(k, l.id);
        const sleutel = k.id + "§" + l.id;
        return h("td", { class: "hw-cel" }, h("button", { class: "hw-knop", "data-sleutel": sleutel,
          "aria-label": l.naam + ", " + H.kolomTitel(k) + " " + datumKort(k.datum) + ": " + H.TOESTANDEN[t].naam.toLowerCase() + ". Klik om te wijzigen.",
          title: H.TOESTANDEN[t].naam,
          onclick: () => { hw.focus = sleutel; D.wijzig(g2 => H.zetToestand(g2, k, l.id, H.volgendeToestand(t))); } }, hwBol(t)));
      }),
      h("td", { class: "hw-som" },
        tel.laat ? h("span", { class: "hw-tel laat" }, hwBol("laat"), tel.laat) : null,
        tel.open ? h("span", { class: "hw-tel open" }, hwBol("open"), tel.open) : null,
        !tel.laat && !tel.open ? h("span", { class: "hw-tel in" }, hwBol("in"), "alles") : null));
  });
  const voet = h("tr", {}, h("th", { class: "n", scope: "row" }, "Ingediend"),
    kols.map(k => {
      if (k.weggevallen) return h("td", { class: "hw-cel weg" }, "");
      const n = ll.filter(l => H.toestand(k, l.id) !== "open").length;
      return h("td", { class: "hw-totaal" + (n === ll.length ? " vol" : "") }, n + "/" + ll.length);
    }), h("td", {}));
  const vak = h("div", { class: "tabelvak hw-vak" }, h("table", { class: "hw-tabel" },
    h("caption", { class: "sr-only" }, "Huiswerk " + info.naam.toLowerCase()),
    h("thead", {}, kop), h("tbody", {}, rijen), h("tfoot", {}, voet)));
  vak.addEventListener("scroll", () => { hw.scroll = vak.scrollLeft; });
  requestAnimationFrame(() => {
    vak.scrollLeft = hw.scroll == null ? vak.scrollWidth : hw.scroll;
    if (hw.focus) {
      const k = vak.querySelector('[data-sleutel="' + CSS.escape(hw.focus) + '"]');
      if (k) { k.focus({ preventScroll: true }); const bol = k.querySelector(".hw-bol"); if (bol && !geenBeweging()) bol.classList.add("pop"); }
      hw.focus = null;
    }
  });
  const weg = huiswerkKolommen(hw.vak, { metWeggevallen: true }).filter(k => k.weggevallen).length;
  return [vak, h("div", { class: "knoppen hw-opties" },
    alle.length > ZICHTBAAR ? h("button", { class: "knop klein secundair", onclick: () => { hw.alles = !hw.alles; hw.scroll = null; toon(); } },
      hw.alles ? "Enkel de laatste " + ZICHTBAAR : "Alle " + alle.length + " huistaken tonen") : null,
    weg || hw.weggevallen ? h("button", { class: "knop klein secundair", onclick: () => { hw.weggevallen = !hw.weggevallen; toon(); } },
      hw.weggevallen ? "Weggevallen huistaken verbergen" : "Weggevallen huistaken tonen (" + weg + ")") : null),
    h("p", { class: "klein" }, "Klik op een kolomtitel om de huistaak een naam te geven, de datum te verschuiven, iedereen op ingediend te zetten of de huistaak te laten wegvallen.")];
}

function openHuistaak(k) {
  const titel = h("input", { type: "text", value: k.titel || "", placeholder: H.kolomTitel({ ...k, titel: "" }) });
  const datum = h("input", { type: "date", value: k.datum });
  const sluit = () => venster.sluit();
  const bewaar = () => {
    const velden = {};
    if ((k.titel || "") !== titel.value.trim()) velden.titel = titel.value.trim();
    if (datum.value && datum.value !== k.datum) velden.datum = datum.value;
    if (Object.keys(velden).length) D.wijzig(g => H.pasAan(g, k, velden));
  };
  const ll = H.leerlingenVan(D.data(), k.vak, [k]);
  const venster = sluitbaarVenster([
    h("h2", {}, H.kolomTitel(k)),
    h("div", { class: "veld" }, h("label", {}, "Naam (bv. werkblad lezen p. 12)"), titel),
    h("div", { class: "veld" }, h("label", {}, "Datum"), datum),
    h("div", { class: "knoppen kolom" },
      k.weggevallen ? null : h("button", { class: "knop secundair", onclick: () => { bewaar(); D.wijzig(g => H.iedereenIngediend(g, k, ll.map(l => l.id))); sluit(); } }, "✓ Iedereen die nog rood staat: ingediend"),
      k.extra
        ? h("button", { class: "knop secundair gevaar", onclick: () => { D.wijzig(g => H.verwijderExtra(g, k), { label: "extra huistaak verwijderd" }); sluit(); } }, "Extra huistaak verwijderen")
        : h("button", { class: "knop secundair", onclick: () => { bewaar(); D.wijzig(g => H.pasAan(g, k, { weggevallen: !k.weggevallen })); sluit(); } },
          k.weggevallen ? "Toch gegeven: terugzetten" : "Valt weg deze week")),
    h("div", { class: "knoppen" }, h("button", { class: "knop secundair", onclick: sluit }, "Annuleren"), h("button", { class: "knop", onclick: () => { bewaar(); sluit(); } }, "Bewaren"))
  ], { klein: true, bewaren: true });
  setTimeout(() => titel.focus(), 0);
}

function openExtraHuistaak() {
  const vak = h("select", {}, Object.entries(H.HW_VAKKEN).map(([k, v]) => h("option", { value: k, selected: k === hw.vak || null }, v.naam)));
  const titel = h("input", { type: "text", placeholder: "bv. spreekbeurt voorbereiden" });
  const datum = h("input", { type: "date", value: W.isoDatum(nu()) });
  const venster = sluitbaarVenster([
    h("h2", {}, "Extra huistaak"),
    h("div", { class: "veld" }, h("label", {}, "Vak"), vak),
    h("div", { class: "veld" }, h("label", {}, "Naam"), titel),
    h("div", { class: "veld" }, h("label", {}, "Datum"), datum),
    h("div", { class: "knoppen" }, h("button", { class: "knop secundair", onclick: () => venster.sluit() }, "Annuleren"),
      h("button", { class: "knop", onclick: () => {
        if (!datum.value) return;
        const nieuw = H.nieuweExtra(vak.value, datum.value, titel.value);
        if (datum.value < huiswerkVanaf()) { staat.inst.huiswerkVanaf = datum.value; bewaarInstellingen(); }
        D.wijzig(g => { g.huiswerk = g.huiswerk || []; g.huiswerk.push(nieuw); });
        hw.vak = vak.value; hw.scroll = null; venster.sluit(); toon();
      } }, "Toevoegen"))
  ], { klein: true, bewaren: true });
  setTimeout(() => titel.focus(), 0);
}

// ---------- Stempelkaart ----------
const sk = { scherm: "overzicht", id: null, bezig: false, netGegeven: null, ronde: null };   // ronde: leerling-id's in willekeurige volgorde
const SNOEP_DEELTJES = ["🍬", "🍭", "⭐", "✨"];
const DOOS_DEELTJES = ["🎁", "🎉", "⭐", "🍬", "🍭", "✨"];
const SK_KLEUREN = ["#7f9db8", "#b9cde0", "#f39c32", "#2f9fd8", "#e8553d", "#f2c94c"];
const SK_LAYOUT = S.layout();
const STRALEN = ["#f39c32", "#2f9fd8", "#b9c4cf"];
const wacht = (ms) => new Promise(r => setTimeout(r, ms));
const zonderBeweging = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const skGroep = () => (E.GROEPEN[staat.inst.skGroep] ? staat.inst.skGroep : "klas");
const skLeerlingen = () => { const g = D.data(); return S.deelnemers(g, E.leerlingen(g), skGroep()); };
function skGroepKnoppen() {
  return h("div", { class: "filter sk-groepkeuze", role: "group", "aria-label": "Welke groep?" },
    Object.entries(E.GROEPEN).map(([k, t]) => h("button", { class: "filterknop" + (skGroep() === k ? " actief" : ""), "aria-pressed": skGroep() === k ? "true" : "false",
      onclick: () => { staat.inst.skGroep = k; bewaarInstellingen(); sk.ronde = null; toon(); } }, k === "rekenen" ? "Wiskundegroep" : t)));
}
const skGaNaar = (scherm, id = null) => { sk.scherm = scherm; sk.id = id; toon(); window.scrollTo(0, 0); };

function pionBol(kaart, klasse = "") {
  return h("span", { class: "sk-pionbol " + klasse, style: "--kleur:" + kaart.kleur, "aria-hidden": "true" }, kaart.pion);
}

// De les die nu bezig is of net gedaan is, als korte tekst voor de geschiedenis
async function zoekLes() {
  try {
    const n = nu(), week = W.weekVoorDatum(staat.weken, n);
    if (!week) return "";
    const dag = (await dagenVan(week)).find(d => d.weekdag === weekdagVan(n));
    if (!dag) return "";
    const nuMin = W.minutenVan(n);
    const lessen = dag.rijen.filter(r => r.soort === "les" && r.start != null);
    const rij = lessen.find(r => nuMin >= r.start && nuMin < r.eind) || [...lessen].reverse().find(r => r.eind <= nuMin);
    if (!rij) return "";
    return [rij.vak, weergaveRij(rij).onderwerp].filter(Boolean).join(" · ");
  } catch (e) { return ""; }
}

// Stempels bewaren; geeft de stapjes van de pion terug
async function geefStempels(l, aantal) {
  const van = S.totaal(D.data(), l.id);
  const les = await zoekLes();
  const nieuw = S.nieuweStempel(l.id, aantal, { datum: W.isoDatum(nu()), les });
  D.wijzig(g => { g.stempels = g.stempels || []; g.stempels.push(nieuw); });
  return S.stappen(van, van + aantal);
}

const beloningTekst = (l, soort) => soort === "doos"
  ? ["🎁 Kaart vol!", l.naam + " mag grabbelen in de verrassingsdoos!"]
  : ["🍬 Snoepje!", l.naam + " mag een snoepje nemen."];

// ----- Werelden: om de 2 volle kaarten een ander uitzicht (zie S.WERELDEN) -----
// ring = rand van de vakjes, donker = snoepvakjes, stempel = kleur van de stempel, stralen = zonnetje van het laatste vakje
const WERELD_STIJL = {
  klassiek: { stralen: STRALEN },
  jungle: { ring: "#5c9a3c", donker: "#3f8a2e", stempel: "#c2410c", stralen: ["#5c9a3c", "#f2c94c", "#e8553d"] },
  woestijn: { ring: "#d39a3a", donker: "#c77f1e", stempel: "#a6361a", stralen: ["#f39c32", "#f2c94c", "#d39a3a"] },
  onderwater: { ring: "#2aa7c9", donker: "#1f86b3", stempel: "#d6336c", stralen: ["#2aa7c9", "#ff7a59", "#f2c94c"] },
  paddenstoelen: { ring: "#a855c7", donker: "#8b3fb0", stempel: "#c0262d", stralen: ["#e8463c", "#a855c7", "#f2e27a"] },
  ijs: { ring: "#5fb0e6", donker: "#3b8fd0", stempel: "#7b3fd1", stralen: ["#5fb0e6", "#7ee0b5", "#e58ad6"] },
  lava: { ring: "#f07a1a", donker: "#d4461a", stempel: "#b3121a", stralen: ["#ff5a1f", "#ffb01f", "#d4461a"] },
  ruimte: { ring: "#8a7cf0", donker: "#5b4fd6", stempel: "#d6336c", stralen: ["#8a7cf0", "#f2c94c", "#ff7aa8"] },
  goud: { ring: "#e0a915", donker: "#c98d0c", stempel: "#b3261e", stralen: ["#ffd23f", "#ff7aa8", "#5fb0e6"] },
};
// Hoeveel bewegende details: hoe verder, hoe meer
const WERELD_EFFECT = { blaadjes: 16, zand: 24, bubbels: 24, vuurvliegjes: 28, sneeuw: 40, vonken: 40, sterren: 36, glitter: 44 };
// Accessoire van de pion per wereld (eigen tekeningen)
const ACCESSOIRES = {
  jungle: '<svg viewBox="0 0 100 60"><ellipse cx="50" cy="48" rx="48" ry="9" fill="#c9a86a" stroke="#6e5226" stroke-width="3"/><path d="M22 47Q24 12 50 10Q76 12 78 47Z" fill="#dcbf82" stroke="#6e5226" stroke-width="3"/><path d="M23 37Q50 43 77 37L78 45Q50 51 22 45Z" fill="#4f7a2f"/></svg>',
  woestijn: '<svg viewBox="0 0 100 60"><ellipse cx="50" cy="48" rx="49" ry="10" fill="#f3d27a" stroke="#9a6a14" stroke-width="3"/><path d="M28 47Q28 18 50 16Q72 18 72 47Z" fill="#f7df98" stroke="#9a6a14" stroke-width="3"/><path d="M28 38Q50 44 72 38L72 46Q50 52 28 46Z" fill="#e8553d"/></svg>',
  onderwater: '<svg viewBox="0 0 100 60"><path d="M3 42Q50 22 97 42" stroke="#2b3a4a" stroke-width="6" fill="none"/><rect x="19" y="22" width="62" height="30" rx="13" fill="#ffcf3f" stroke="#2b3a4a" stroke-width="3"/><rect x="25" y="28" width="23" height="18" rx="7" fill="#a6e8f7"/><rect x="52" y="28" width="23" height="18" rx="7" fill="#a6e8f7"/><path d="M88 58V9Q88 3 81 3" stroke="#ff6b4a" stroke-width="6" fill="none" stroke-linecap="round"/></svg>',
  paddenstoelen: '<svg viewBox="0 0 100 60"><path d="M6 50Q8 6 50 4Q92 6 94 50Q50 58 6 50Z" fill="#e8463c" stroke="#8a1f1a" stroke-width="3"/><circle cx="32" cy="24" r="7" fill="#fff"/><circle cx="58" cy="15" r="6" fill="#fff"/><circle cx="73" cy="34" r="7" fill="#fff"/><circle cx="20" cy="42" r="4" fill="#fff"/><circle cx="48" cy="38" r="5" fill="#fff"/></svg>',
  ijs: '<svg viewBox="0 0 100 60"><circle cx="50" cy="9" r="8" fill="#fff" stroke="#9db4c8" stroke-width="2"/><path d="M18 50Q18 16 50 14Q82 16 82 50Z" fill="#4aa3e0" stroke="#24608f" stroke-width="3"/><path d="M24 32H76M20 42H80" stroke="#fff" stroke-width="4"/><rect x="14" y="44" width="72" height="13" rx="6" fill="#e8f1f8" stroke="#24608f" stroke-width="3"/></svg>',
  lava: '<svg viewBox="0 0 100 60"><ellipse cx="50" cy="49" rx="47" ry="8" fill="#e8661a" stroke="#7a2e00" stroke-width="3"/><path d="M16 48Q16 10 50 8Q84 10 84 48Z" fill="#ff8a1f" stroke="#7a2e00" stroke-width="3"/><path d="M50 9V47" stroke="#ffb35c" stroke-width="5"/><path d="M50 22Q43 30 47 37Q50 34 50 31Q55 35 53 39Q60 32 50 22Z" fill="#ffe14d"/></svg>',
  ruimte: '<svg viewBox="0 0 100 100"><path d="M50 4V-6" stroke="#8a93a6" stroke-width="3"/><circle cx="50" cy="-8" r="5" fill="#ff4d6d"/><circle cx="50" cy="52" r="46" fill="rgba(190,225,255,.22)" stroke="#d5dcea" stroke-width="6"/><path d="M22 34Q30 18 48 14" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".9"/></svg>',
  goud: '<svg viewBox="0 0 100 60"><path d="M10 52L13 14L32 34L50 5L68 34L87 14L90 52Z" fill="#ffd23f" stroke="#a8740a" stroke-width="3" stroke-linejoin="round"/><circle cx="50" cy="40" r="6" fill="#e8463c"/><circle cx="28" cy="43" r="4.5" fill="#2f9fd8"/><circle cx="72" cy="43" r="4.5" fill="#4caf6a"/></svg>',
};
function zetWereld(bord, index) {
  const w = S.WERELDEN[index], stijl = WERELD_STIJL[w.id];
  bord.wereld = index;
  bord.el.className = "sk-bord" + (index ? " wereld w-" + w.id : "");
  for (const [k, v] of Object.entries({ ring: stijl.ring, donker: stijl.donker, stempel: stijl.stempel }))
    if (v) bord.el.style.setProperty("--w-" + k, v); else bord.el.style.removeProperty("--w-" + k);
  bord.stralen.forEach((s, i) => { s.style.background = stijl.stralen[i % 3]; });
  // bewegende details (bubbels, sneeuw, sterren …): enkel zonder "minder beweging" (CSS verbergt ze dan)
  const n = WERELD_EFFECT[w.effect] || 0;
  bord.effect.className = "sk-effect" + (w.effect ? " e-" + w.effect : "");
  bord.effect.replaceChildren(...Array.from({ length: n }, (_, i) => h("i", { style:
    "--x:" + ((i * 61 + 7) % 100) + "%;--y:" + ((i * 37 + 11) % 100) + "%;--d:-" + ((i * 0.83) % 7).toFixed(2) + "s;--t:" + (5 + (i * 1.7) % 5).toFixed(1) + "s;--s:" + (0.7 + (i % 4) * 0.25) })));
  bord.acc.innerHTML = ACCESSOIRES[w.id] || "";
  // vallende sterren in de Ruimte (kop + staart, telkens op een andere plek)
  if (w.effect === "sterren") bord.effect.append(...[[80, 4, 0, 4], [60, 20, 1.4, 4.6], [100, 34, 2.7, 4.2], [72, 50, 2, 5.2], [95, 64, 3.4, 4.8]].map(([x, y, d, t]) =>
    h("b", { class: "sk-vallend", style: "--x:" + x + "%;--y:" + y + "%;--d:" + d + "s;--t:" + t + "s" })));
  // het teken in de gestempelde vakjes past bij de wereld (ster, blaadje, visje, ijskristal …); snoep en doos blijven
  bord.vakjes.forEach((v, i) => { if (!SK_LAYOUT[i].donker && !SK_LAYOUT[i].einde) v.lastChild.textContent = w.stempel || "★"; });
  bord.acc.className = "sk-acc" + (w.id === "ruimte" ? " helm" : "");
  bord.el.setAttribute("aria-label", "Stempelkaart" + (index ? " in " + w.naam : "") + ": " + bord.positie + " van " + S.VAKJES + " vakjes gestempeld");
}

// ----- Het bord (zoals de papieren kaart) -----
function maakBord(kaart, positie, wereld = 0) {
  const el = h("div", { class: "sk-bord", role: "img" });
  const plek = (p) => ({ left: p.x + "%", top: (p.y / S.HOOGTE * 100) + "%" });
  const effect = h("div", { "aria-hidden": "true" });
  el.appendChild(effect);
  el.appendChild(h("span", { class: "sk-start", style: "left:" + plek(S.START).left + ";top:" + plek(S.START).top }, "START"));
  const stralen = [];
  const vakjes = SK_LAYOUT.map(p => {
    const v = h("div", { class: "sk-vakje" + (p.donker ? " donker" : "") + (p.einde ? " einde" : ""),
      style: "left:" + plek(p).left + ";top:" + plek(p).top + ";--draai:" + (((p.vakje * 47) % 50) - 25) + "deg;--n:" + p.vakje },
      p.einde ? Array.from({ length: 24 }, (_, i) => { const s = h("i", { class: "sk-straal", style: "--hoek:" + (i * 15) + "deg" }); stralen.push(s); return s; }) : null,
      h("span", { class: "sk-stempel" }, p.einde ? "🎁" : p.donker ? "🍬" : "★"));
    el.appendChild(v);
    return v;
  });
  const acc = h("span", { "aria-hidden": "true" });
  const pion = h("div", { class: "sk-pion", style: "--kleur:" + kaart.kleur }, h("span", { class: "sk-pion-kop" }, kaart.pion, acc));
  el.appendChild(pion);
  const bord = { el, vakjes, pion, plek, effect, stralen, acc, positie };
  zetWereld(bord, wereld);
  vulTot(bord, positie);
  zetPion(bord, positie, false);
  return bord;
}
function vulTot(bord, positie) { bord.positie = positie; bord.vakjes.forEach((v, i) => v.classList.toggle("gevuld", i < positie)); }
function zetPion(bord, positie, springen) {
  const p = positie ? SK_LAYOUT[positie - 1] : S.START;
  const plek = bord.plek(p);
  bord.pion.style.left = plek.left; bord.pion.style.top = plek.top;
  bord.pion.classList.toggle("op-zon", positie === S.VAKJES);
  if (springen && !zonderBeweging()) bord.pion.firstChild.animate(
    [{ transform: "translateY(0) scale(1)" }, { transform: "translateY(-45%) scale(1.08)", offset: .45 }, { transform: "translateY(0) scale(1)" }],
    { duration: 340, easing: "ease-out" });
}
function toonBanner(bord, hoofd, sub, groot) {
  const b = h("div", { class: "sk-banner" + (groot ? " groot" : ""), role: "status" }, h("strong", {}, hoofd), h("span", {}, sub));
  bord.el.appendChild(b);
  return b;
}
async function vierOpBord(bord, l, stap) {
  const v = bord.vakjes[stap.vakje - 1].getBoundingClientRect();
  const doos = stap.beloning === "doos";
  strooi(v.left + v.width / 2, v.top + v.height / 2, doos ? 2 : 1, doos ? DOOS_DEELTJES : SNOEP_DEELTJES, SK_KLEUREN);
  const [hoofd, sub] = beloningTekst(l, stap.beloning);
  const b = toonBanner(bord, hoofd, sub, doos);
  await wacht(doos ? 3200 : 1800);
  b.classList.add("weg");
  await wacht(300);
  b.remove();
}
// Feest bij een nieuwe wereld: een poort sluit, de wereld wisselt, de poort gaat open (± 3 s).
// Bij "minder beweging": de wereld wisselt meteen en enkel de banner verschijnt.
async function wereldFeest(bord, l, index) {
  const w = S.WERELDEN[index], rustig = zonderBeweging();
  const kleur = (WERELD_STIJL[w.id] || {}).ring || "#7f9db8";
  const poort = h("div", { class: "sk-poort", "aria-hidden": "true", style: "--poort:" + kleur },
    h("span", { class: "sk-poort-deur deur-l" }), h("span", { class: "sk-poort-deur deur-r" }), h("span", { class: "sk-poort-slot" }, w.emoji));
  if (!rustig) { bord.el.appendChild(poort); await wacht(30); poort.classList.add("dicht"); await wacht(650); }
  vulTot(bord, 0); zetPion(bord, 0, false); zetWereld(bord, index);
  if (!rustig) { await wacht(350); poort.classList.remove("dicht"); poort.classList.add("open"); }
  const b = toonBanner(bord, w.emoji + " Nieuwe wereld!", (l ? l.naam + " reist naar " : "Welkom in ") + w.naam + "!", true);
  b.classList.add("wereld");
  if (!rustig) {
    const r = bord.el.getBoundingClientRect();
    strooi(r.left + r.width / 2, r.top + r.height * .45, 2, w.deeltjes, WERELD_STIJL[w.id].stralen);
  }
  await wacht(rustig ? 2600 : 3000);
  poort.remove();
  b.classList.add("weg"); await wacht(300); b.remove();
}
// Geeft de nieuwe wereld terug als de pion er net in aankwam (anders null)
async function animeer(bord, l, stappen) {
  let bereikt = null;
  for (const s of stappen) {
    if (s.vakje === 1 && s.totaal > 1) {           // vorige kaart was vol: nieuwe kaart
      const w = S.wereldIndex(s.kaart);
      if (w !== bord.wereld) { await wereldFeest(bord, l, w); bereikt = w; }   // en meteen een nieuwe wereld
      else {
        const b = toonBanner(bord, "✨ Nieuwe kaart!", "Kaart " + s.kaart, false);
        await wacht(900); vulTot(bord, 0); zetPion(bord, 0, false); await wacht(500); b.remove();
      }
    }
    zetPion(bord, s.vakje, true);
    await wacht(zonderBeweging() ? 60 : 380);
    const v = bord.vakjes[s.vakje - 1];
    v.classList.add("gevuld", "nieuw");
    await wacht(zonderBeweging() ? 60 : 260);
    if (s.beloning) await vierOpBord(bord, l, s);
  }
  return bereikt;
}

// ----- Schermen -----
function toonStempels(doel) {
  const g = D.data();
  const alle = E.leerlingen(g);
  if (sk.scherm === "kaart") {
    const l = alle.find(x => x.id === sk.id);
    if (l) return toonStempelkaart(doel, l);
    sk.scherm = "overzicht";
  }
  if (!alle.length) {
    doel.replaceChildren(h("div", { class: "nu-kop" }, h("h2", {}, "Stempelkaart")),
      h("div", { class: "kaart leeg-staat" }, h("h3", {}, "Eerst je leerlingen"),
        h("p", {}, "De stempelkaarten gebruiken de leerlingen uit Evaluatie. Voeg ze daar toe; de klasgroep doet automatisch mee."),
        h("button", { class: "knop", onclick: () => { staat.weergave = "evaluatie"; gaNaar("leerlingen"); } }, "Leerlingen toevoegen")));
    return;
  }
  doel.replaceChildren(
    h("div", { class: "nu-kop" }, h("h2", {}, "Stempelkaart"),
      h("div", { class: "knoppen" },
        h("button", { class: "knop secundair", onclick: openWieDoetMee }, ic("leerlingen"), "Wie doet mee?"),
        h("button", { class: "knop secundair", onclick: () => openGrabbelen(), title: "Wie haalde deze week een volle kaart?" }, ic("cadeau"), "Wie mag grabbelen?"),
        h("button", { class: "knop", title: "Overloopt alle kaarten, telkens in een andere volgorde",
          onclick: () => { const ll = S.schud(skLeerlingen()); if (ll.length) { sk.netGegeven = null; sk.ronde = ll.map(l => l.id); skGaNaar("kaart", ll[0].id); } } }, ic("afspelen"), "Ronde na de les"))),
    skGroepKnoppen(),
    h("p", { class: "klein sk-uitleg" }, "Tik op een leerling om de grote kaart te tonen (ook op het digibord), of geef meteen +1 of +2. Elk 5e vakje = een snoepje, een volle kaart = grabbelen in de verrassingsdoos."),
    levendVak(() => startwaardenMelding()),
    levendVak(() => stempelRaster()),
    levendVak(() => stempelGeschiedenis(null)));
}

// Eenmalig bij de opstart: zolang er nog geen startwaarden zijn, vragen we ze op
function startwaardenMelding() {
  const g = D.data();
  if (S.heeftStartwaarden(g) || !skLeerlingen().length) return null;
  return h("div", { class: "kaart sk-startmelding" },
    h("div", {}, h("strong", {}, "Hebben je leerlingen al stempels op hun papieren kaart?"),
      h("p", { class: "klein" }, "Vul eenmalig in hoeveel stempels elke leerling al heeft, dan start de pion op de juiste plaats.")),
    h("button", { class: "knop", onclick: openStartwaarden }, ic("nummers"), "Startwaarden invullen"));
}

function openStartwaarden() {
  const g = D.data();
  const ll = skLeerlingen();
  const velden = ll.map(l => {
    const k = S.kaartVan(g, l.id);
    const invoer = h("input", { type: "number", min: "0", max: "999", step: "1", inputmode: "numeric", value: String(k.start), "aria-label": "Startwaarde " + l.naam });
    const uitleg = h("span", { class: "klein sk-start-uitleg" });
    const toonUitleg = () => {
      const n = Math.max(0, Math.floor(Number(invoer.value) || 0));
      const st = S.stand(n);
      uitleg.textContent = n === 0 ? "begint op START" : (st.volle ? st.volle + (st.volle === 1 ? " volle kaart, " : " volle kaarten, ") : "") +
        (st.positie === S.VAKJES ? "kaart vol" : "vakje " + st.positie);
    };
    invoer.addEventListener("input", toonUitleg);
    invoer.addEventListener("focus", () => invoer.select());
    toonUitleg();
    return { l, invoer, rij: h("li", {}, h("label", {}, pionBol(k, "mini"), h("span", { class: "sk-start-naam" }, l.naam), invoer), uitleg) };
  });
  const aantalGegeven = S.alleStempels(g).length;
  const wisVink = h("input", { type: "checkbox" });
  const venster = sluitbaarVenster([
    h("h2", {}, "Startwaarden"),
    h("p", { class: "klein" }, "Hoeveel stempels heeft elke leerling al? Een volle kaart telt voor " + S.VAKJES +
      " (bv. 1 volle kaart en 12 stempels = " + (S.VAKJES + 12) + "). Er komen geen snoepjes of feestjes voor deze stempels."),
    h("ul", { class: "sk-startlijst" }, velden.map(v => v.rij)),
    aantalGegeven ? h("label", { class: "sk-wis-test" }, wisVink,
      " Wis ook alle stempels die al gegeven zijn (" + aantalGegeven + " keer, bv. om te testen)") : null,
    h("div", { class: "knoppen" },
      h("button", { class: "knop secundair", onclick: () => venster.sluit() }, "Annuleren"),
      h("button", { class: "knop", onclick: () => {
        if (wisVink.checked && !confirm("Alle gegeven stempels wissen? De kaarten beginnen dan bij de startwaarden.")) return;
        D.wijzig(g2 => {
          velden.forEach(({ l, invoer }) => S.zetKaart(g2, l.id, { start: Math.max(0, Math.floor(Number(invoer.value) || 0)) }));
          if (wisVink.checked) S.alleStempels(g2).forEach(x => S.verwijder(g2, x.id));
        });
        venster.sluit(); toast("Startwaarden bewaard ✓", null); toon();
      } }, "Bewaren"))
  ], { klein: true, bewaren: true });
}

function miniKaart(positie) {
  return h("div", { class: "sk-mini", "aria-hidden": "true" }, Array.from({ length: S.VAKJES / S.DONKER_ELKE }, (_, i) => {
    const vol = Math.max(0, Math.min(S.DONKER_ELKE, positie - i * S.DONKER_ELKE));
    return h("span", { class: "sk-seg" + (i === S.VAKJES / S.DONKER_ELKE - 1 ? " laatste" : "") }, h("span", { style: "width:" + (vol / S.DONKER_ELKE * 100) + "%" }));
  }));
}

function stempelRaster() {
  const g = D.data();
  const ll = skLeerlingen();
  if (!ll.length) return h("p", { class: "klein" }, "Niemand doet mee. Kies bij 'Wie doet mee?' welke leerlingen een stempelkaart hebben.");
  return h("div", { class: "sk-raster" }, ll.map(l => {
    const kaart = S.kaartVan(g, l.id);
    const st = S.stand(S.totaal(g, l.id));
    const nog = S.nogTot(st.positie);
    const snel = (n) => async (e) => {
      const knop = e.currentTarget;
      const stappen = await geefStempels(l, n);
      const naar = stappen.length ? S.wereldIndex(stappen[stappen.length - 1].kaart) : null;
      if (naar != null && naar !== S.wereldIndex(st.kaart) && S.nieuwePionnen(naar).length) { pionnenFeest(l, naar); return; }
      const r = knop.getBoundingClientRect();
      const beloning = stappen.find(s => s.beloning === "doos") || stappen.find(s => s.beloning);
      if (beloning) {
        const doos = beloning.beloning === "doos";
        strooi(r.left + r.width / 2, r.top + r.height / 2, doos ? 2 : 1, doos ? DOOS_DEELTJES : SNOEP_DEELTJES, SK_KLEUREN);
        toast(...beloningTekst(l, beloning.beloning), doos ? 2 : 1);
      } else toast(l.naam + ": +" + n + " " + (n === 1 ? "stempel" : "stempels"), null);
    };
    return h("div", { class: "sk-tegel" },
      h("button", { class: "sk-tegel-hoofd", onclick: () => { sk.netGegeven = null; sk.ronde = null; skGaNaar("kaart", l.id); }, title: "Grote kaart tonen" },
        wereldPion(kaart, st),
        h("span", { class: "sk-tegel-tekst" }, h("strong", {}, l.naam),
          h("span", { class: "klein" }, st.positie + "/" + S.VAKJES, st.volle ? [" · ", ic("cadeau"), st.volle + (st.volle === 1 ? " volle kaart" : " volle kaarten")] : null))),
      miniKaart(st.positie),
      h("div", { class: "sk-tegel-voet" },
        h("span", { class: "klein" }, nog.snoep ? ["nog " + nog.snoep + " tot ", ic("snoep", "snoepje")] : st.positie === S.VAKJES ? ["kaart vol ", ic("feest")] : ["nog " + nog.doos + " tot ", ic("cadeau", "verrassingsdoos")]),
        h("span", { class: "sk-snel" },
          h("button", { class: "knop klein secundair", onclick: snel(1), "aria-label": l.naam + ": 1 stempel" }, "+1"),
          h("button", { class: "knop klein secundair", onclick: snel(2), "aria-label": l.naam + ": 2 stempels" }, "+2"))));
  }));
}

// Pion met een klein rond badgeje rechtsonder: de wereld waarin de leerling zit (niet in de Stempelwereld, rustig gehouden)
function wereldPion(kaart, st) {
  const i = S.wereldIndex(st.kaart), w = S.WERELDEN[i];
  return h("span", { class: "sk-pion-wereld" }, pionBol(kaart),
    i ? h("span", { class: "sk-wereld-badge", role: "img", "aria-label": "Wereld: " + w.kort, title: w.kort + " (wereld " + (i + 1) + " van " + S.WERELDEN.length + ")" }, w.emoji) : null);
}

function stempelDatum(s) {
  const d = new Date(s.op);
  return datumTekst(W.vanIso(s.datum), { weekday: "short", day: "numeric", month: "short" }) + " " + W.tijdTekst(d.getHours() * 60 + d.getMinutes());
}

// Geschiedenis: van één leerling of (leerlingId = null) van de hele klas
function stempelGeschiedenis(leerlingId, max = 12) {
  const g = D.data();
  const namen = new Map(E.leerlingen(g).map(l => [l.id, l.naam]));
  const alle = S.alleStempels(g).filter(s => leerlingId ? s.leerlingId === leerlingId : namen.has(s.leerlingId)).reverse();
  if (!alle.length) return h("div", { class: "kaart sk-geschiedenis" }, h("h3", {}, "Geschiedenis"), h("p", { class: "klein" }, "Nog geen stempels gegeven."));
  const laatste = alle[0];
  return h("div", { class: "kaart sk-geschiedenis" },
    h("header", {}, h("h3", {}, "Geschiedenis"),
      h("button", { class: "knop klein secundair bewerk", disabled: sk.bezig || null,
        onclick: () => { D.wijzig(g2 => S.verwijder(g2, laatste.id)); toast("Ongedaan gemaakt", (leerlingId ? "" : namen.get(laatste.leerlingId) + ": ") + "−" + laatste.aantal); if (sk.scherm === "kaart") toon(); } },
        ic("ongedaan"), "Laatste ongedaan maken")),
    h("ul", { class: "sk-lijst" }, alle.slice(0, max).map(s => h("li", {},
      h("span", { class: "sk-aantal" }, "+" + s.aantal),
      h("span", { class: "sk-wat" }, leerlingId ? null : h("strong", {}, namen.get(s.leerlingId) + " "), s.les ? h("span", {}, s.les) : null),
      h("span", { class: "klein" }, stempelDatum(s)),
      h("button", { class: "minichip", title: "Deze stempel wissen", "aria-label": "Stempel van " + stempelDatum(s) + " wissen", disabled: sk.bezig || null,
        onclick: () => { D.wijzig(g2 => S.verwijder(g2, s.id), { label: (s.aantal === 1 ? "stempel" : s.aantal + " stempels") + " verwijderd" }); if (sk.scherm === "kaart") toon(); } }, "✕")))),
    alle.length > max ? h("p", { class: "klein" }, "En nog " + (alle.length - max) + " eerdere.") : null);
}

// Reisroute onder de kaart: alle werelden op een rij. Gehaald = plaatje met vinkje, nu = groter met ring,
// volgende = vervaagd met slotje, later = nog geheim (?), zonder plaatje.
function wereldRoute(st) {
  const i = S.wereldIndex(st.kaart), w = S.WERELDEN[i], vlg = S.volgendeWereld(st);
  const stops = S.WERELDEN.map((wereld, j) => {
    const soort = j < i ? "gehaald" : j === i ? "nu" : j === i + 1 ? "volgende" : "later";
    const beeld = soort === "later" ? "" : " w-" + wereld.id;
    return h("li", { class: "sk-route-stop " + soort, title: j <= i ? wereld.kort : j === i + 1 ? "Volgende wereld: " + wereld.kort : "Nog geheim" },
      h("span", { class: "sk-route-beeld" + beeld }, wereld.id === "klassiek" ? "⭐" : null),
      soort === "volgende" ? h("span", { class: "sk-route-teken" }, ic("slot"))
        : soort === "later" ? h("span", { class: "sk-route-teken" }, "?")
        : soort === "gehaald" ? h("span", { class: "sk-route-vink" }, "✓") : null);
  });
  const tekst = !vlg ? "👑 De hoogste wereld is bereikt!"
    : vlg.nogKaarten === 0 ? "Bij de volgende stempel: " + vlg.wereld.naam + "!"
    : "Nog " + vlg.nogKaarten + (vlg.nogKaarten === 1 ? " volle kaart" : " volle kaarten") + " tot " + vlg.wereld.naam;
  return h("div", { class: "sk-route", style: "--w-ring:" + ((WERELD_STIJL[w.id] || {}).ring || "var(--tekst)") },
    h("ol", { class: "sk-route-lijn", "aria-hidden": "true" }, stops),
    h("p", { class: "sk-route-tekst" }, h("strong", {}, w.emoji + " " + w.kort), h("span", { class: "klein" }, " · wereld " + (i + 1) + " van " + S.WERELDEN.length), h("br"), tekst));
}

function toonStempelkaart(doel, l) {
  const g = D.data();
  const kaart = S.kaartVan(g, l.id);
  const st = S.stand(S.totaal(g, l.id));
  const nog = S.nogTot(st.positie);
  // In een ronde: de geschudde volgorde, zonder rond te lopen. Anders: alfabetisch, rondlopend.
  const deelnemers = skLeerlingen();
  if (sk.ronde && !sk.ronde.includes(l.id)) sk.ronde = null;
  const lijst = sk.ronde ? sk.ronde.map(id => deelnemers.find(x => x.id === id)).filter(Boolean) : deelnemers;
  const i = lijst.findIndex(x => x.id === l.id);
  const isLaatste = i === lijst.length - 1;
  const vorige = lijst.length > 1 && i >= 0 && !(sk.ronde && i === 0) ? lijst[(i - 1 + lijst.length) % lijst.length] : null;
  const volgende = lijst.length > 1 && i >= 0 && !(sk.ronde && isLaatste) ? lijst[(i + 1) % lijst.length] : null;
  const bord = maakBord(kaart, st.positie, S.wereldIndex(st.kaart));
  const naarVolgende = () => {
    sk.netGegeven = null;
    if (volgende && !isLaatste) return skGaNaar("kaart", volgende.id);
    const wasRonde = !!sk.ronde;
    sk.ronde = null; skGaNaar("overzicht");
    if (wasRonde) toast("Ronde klaar ✓", "Iedereen is aan de beurt geweest.");
  };

  const geef = (n) => async () => {
    if (sk.bezig) return;
    sk.bezig = true;
    acties.querySelectorAll("button").forEach(b => { b.disabled = true; });
    let bereikt = null;
    try { bereikt = await animeer(bord, l, await geefStempels(l, n)); }
    finally { sk.bezig = false; sk.netGegeven = l.id; toon(); }
    if (bereikt != null && S.nieuwePionnen(bereikt).length) pionnenFeest(l, bereikt);
  };
  const netGegeven = sk.netGegeven === l.id;
  const acties = h("div", { class: "sk-acties" },
    h("button", { class: "knop secundair sk-geen", onclick: naarVolgende }, "Geen stempel"),
    h("button", { class: "knop sk-plus", onclick: geef(1) }, "＋1 stempel"),
    h("button", { class: "knop sk-plus", onclick: geef(2) }, "＋2 stempels"));

  doel.replaceChildren(
    h("div", { class: "sk-kop" },
      h("button", { class: "knop klein secundair terug", onclick: () => { sk.netGegeven = null; sk.ronde = null; skGaNaar("overzicht"); } }, "← Alle kaarten"),
      sk.ronde ? h("span", { class: "sk-rondeteller" }, "Ronde: " + (i + 1) + " van " + lijst.length) : null,
      h("div", { class: "sk-wisselaar" },
        vorige ? h("button", { class: "knop klein secundair", onclick: () => { sk.netGegeven = null; skGaNaar("kaart", vorige.id); }, "aria-label": "Vorige leerling: " + vorige.naam }, "‹ " + vorige.naam) : null,
        volgende ? h("button", { class: "knop klein " + (netGegeven ? "" : "secundair"), onclick: () => { sk.netGegeven = null; skGaNaar("kaart", volgende.id); }, "aria-label": "Volgende leerling: " + volgende.naam }, volgende.naam + " ›") : null)),
    h("div", { class: "sk-scherm" },
      h("div", { class: "sk-bordvak" },
        h("h2", { class: "sk-titel" }, pionBol(kaart, "groot"), h("span", {}, l.naam)),
        bord.el,
        wereldRoute(st)),
      h("aside", { class: "sk-zij" },
        h("div", { class: "kaart sk-stand" },
          h("p", { class: "sk-groot-getal" }, h("strong", {}, String(st.positie)), " / " + S.VAKJES),
          h("p", {}, st.positie === S.VAKJES ? "Kaart vol! De volgende stempel komt op een nieuwe kaart."
            : nog.snoep ? "Nog " + nog.snoep + (nog.snoep === 1 ? " stempel" : " stempels") + " tot een snoepje 🍬" : "Nog " + nog.doos + (nog.doos === 1 ? " stempel" : " stempels") + " tot de verrassingsdoos 🎁"),
          h("p", { class: "klein" }, "Kaart " + st.kaart + (st.volle ? " · " + st.volle + (st.volle === 1 ? " volle kaart" : " volle kaarten") + " 🎁" : "") +
            (kaart.start ? " · startwaarde " + kaart.start : ""))),
        acties,
        // De knop staat er altijd (onzichtbaar tot er een stempel gegeven is), zodat niets verspringt
        h("button", { class: "knop sk-volgende" + (netGegeven ? " getoond" : ""), onclick: naarVolgende, "aria-hidden": netGegeven ? null : "true", tabindex: netGegeven ? null : "-1" },
          volgende && !isLaatste ? "Volgende: " + volgende.naam + " →" : sk.ronde ? "Ronde klaar ✓" : "Klaar ✓"),
        h("button", { class: "knop klein secundair", onclick: () => openPionKiezer(l) }, pionBol(kaart, "mini"), " Pion kiezen"),
        stempelGeschiedenis(l.id, 8))));
}

function openPionKiezer(l, { nieuw = null } = {}) {
  const g = D.data();
  let { pion, kleur } = S.kaartVan(g, l.id);
  const wi = S.wereldIndex(S.stand(S.totaal(g, l.id)).kaart);
  const voorbeeld = h("span", { class: "sk-pionbol groot" });
  const toonVoorbeeld = () => { voorbeeld.textContent = pion; voorbeeld.style.setProperty("--kleur", kleur);
    pionnen.querySelectorAll("button[data-pion]").forEach(b => b.setAttribute("aria-pressed", b.dataset.pion === pion ? "true" : "false"));
    kleuren.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.kleur === kleur ? "true" : "false")); };
  const knop = (p) => h("button", { "data-pion": p, "aria-label": "Pion " + p, onclick: () => { pion = p; toonVoorbeeld(); } }, p);
  // Pionnen uit de werelden: gehaald = te kiezen; eerstvolgende wereld = grijze schaduwen met slotje (zonder naam);
  // alle latere werelden samen in één geheim blok met vraagtekens (namen en pionnen blijven geheim voor de kinderen)
  const metPionnen = S.WERELDEN.map((w, i) => ({ w, i, lijst: S.nieuwePionnen(i) })).filter(x => x.lijst.length);
  const slotKop = (tekst) => h("h3", { class: "sk-pionset-kop" }, ic("slot"), tekst);
  const sets = metPionnen.filter(x => x.i <= wi + 1).map(({ w, i, lijst }) => {
    const open = i <= wi;
    return h("section", { class: "sk-pionset" + (open ? "" : " dicht") + (i === nieuw ? " nieuw" : "") },
      open ? h("h3", { class: "sk-pionset-kop" }, w.emoji + " " + w.kort, i === nieuw ? h("span", { class: "sk-nieuw-chip" }, "Nieuw!") : null)
        : slotKop("Vrij in de volgende wereld"),
      h("div", { class: "sk-keuze-pionnen" }, lijst.map(p => open ? knop(p)
        : h("span", { class: "sk-pion-slot", role: "img", "aria-label": "Nog op slot: vrij in de volgende wereld" },
            h("span", { class: "sk-pion-slot-emoji" }, p)))));
  });
  const geheim = metPionnen.filter(x => x.i > wi + 1).reduce((n, x) => n + x.lijst.length, 0);
  if (geheim) sets.push(h("section", { class: "sk-pionset dicht geheim" },
    slotKop("Nog " + geheim + " geheime pionnen in verdere werelden"),
    h("div", { class: "sk-keuze-pionnen", role: "img", "aria-label": "Nog " + geheim + " geheime pionnen" },
      [0, 1, 2, 3].map(() => h("span", { class: "sk-pion-slot", "aria-hidden": "true" }, h("span", { class: "sk-pion-slot-vraag" }, "?"))))));
  const pionnen = h("div", {}, h("div", { class: "sk-keuze-pionnen" }, S.PIONNEN.map(knop)), sets);
  const kleuren = h("div", { class: "sk-keuze-kleuren" }, S.PION_KLEUREN.map(k => h("button", { "data-kleur": k, style: "background:" + k, "aria-label": "Kleur " + k, onclick: () => { kleur = k; toonVoorbeeld(); } })));
  const venster = sluitbaarVenster([
    h("h2", { class: "sk-titel" }, voorbeeld, "Pion van " + l.naam),
    h("p", { class: "klein" }, "Laat de leerling zelf een figuurtje en een kleur kiezen. In nieuwe werelden komen er pionnen bij."),
    pionnen, kleuren,
    h("div", { class: "knoppen" }, h("button", { class: "knop secundair", onclick: () => venster.sluit() }, "Annuleren"),
      h("button", { class: "knop", onclick: () => { D.wijzig(g2 => S.zetKaart(g2, l.id, { pion, kleur })); venster.sluit(); toon(); } }, "Bewaren"))
  ], { klein: true, bewaren: true });
  toonVoorbeeld();
  if (nieuw != null) requestAnimationFrame(() => {
    const el = venster.element.querySelector(".sk-pionset.nieuw");
    if (el) el.scrollIntoView({ block: "center", behavior: geenBeweging() ? "auto" : "smooth" });
  });
}

// Feest wanneer een leerling een wereld met nieuwe pionnen bereikt: slotje springt open, de pionnen ploppen tevoorschijn.
// l = null in de proefkaart (dan enkel kijken, niets kiezen).
function pionnenFeest(l, index) {
  const w = S.WERELDEN[index], nieuw = S.nieuwePionnen(index), stijl = WERELD_STIJL[w.id] || {};
  const rustig = zonderBeweging();
  const slot = h("span", { class: "sk-pf-slot", "aria-hidden": "true" }, "🔒");
  const venster = sluitbaarVenster([
    h("div", { class: "sk-pionfeest" + (rustig ? " rustig" : ""), style: "--w-ring:" + (stijl.ring || "#e0a915") },
      h("p", { class: "sk-pf-label" }, w.emoji + " " + w.kort),
      h("h2", {}, "Nieuwe pionnen vrijgespeeld!"),
      h("div", { class: "sk-pf-rij" }, slot,
        nieuw.map((p, i) => h("span", { class: "sk-pf-pion", style: "--i:" + i, "aria-label": "Pion " + p, role: "img" }, p))),
      h("p", {}, (l ? l.naam + " mag nu ook " : "Wie hier aankomt, mag ook ") + (nieuw.length === 1 ? "deze pion" : "deze " + nieuw.length + " pionnen") + " kiezen."),
      h("div", { class: "knoppen" },
        l ? h("button", { class: "knop secundair", onclick: () => venster.sluit() }, "Later") : null,
        l ? h("button", { class: "knop", onclick: () => { venster.sluit(); openPionKiezer(l, { nieuw: index }); } }, "Nieuwe pion kiezen")
          : h("button", { class: "knop", onclick: () => venster.sluit() }, "Mooi!")))
  ], { klein: true });
  if (rustig) { slot.textContent = "🔓"; return; }
  setTimeout(() => { slot.textContent = "🔓"; slot.classList.add("open"); }, 650);
  setTimeout(() => {
    const r = venster.element.querySelector(".sk-pf-rij");
    if (!r || !r.isConnected) return;
    const k = r.getBoundingClientRect();
    strooi(k.left + k.width / 2, k.top + k.height / 2, 1, nieuw, stijl.stralen || SK_KLEUREN);
  }, 1100);
}

// Op vrijdag: wie haalde deze week (maandag–zondag) een volle kaart en mag dus grabbelen? Met ‹ › naar een andere week.
function openGrabbelen(maandag = W.maandagVan(nu())) {
  const g = D.data();
  const zondag = W.plusDagen(maandag, 6);
  const van = W.isoDatum(maandag), tot = W.isoDatum(zondag);
  const dezeWeek = van === W.isoDatum(W.maandagVan(nu()));
  const ll = E.leerlingen(g).filter(l => S.doetMee(g, l))
    .map(l => ({ l, kaarten: S.volleKaartenTussen(g, l.id, van, tot) })).filter(x => x.kaarten.length);
  const kort = { weekday: "short", day: "numeric", month: "short" };
  const naarWeek = (n) => () => { venster.sluit(); openGrabbelen(W.plusDagen(maandag, 7 * n)); };
  const venster = sluitbaarVenster([
    h("h2", {}, ic("cadeau"), " Wie mag grabbelen?"),
    h("div", { class: "sk-grabbel-week" },
      h("button", { class: "knop secundair pijl", onclick: naarWeek(-1), "aria-label": "Vorige week", title: "Vorige week" }, h("span", { class: "grabbel-pijl links" })),
      h("span", {}, h("strong", {}, dezeWeek ? "Deze week" : "Week van " + datumTekst(maandag, { day: "numeric", month: "long" })),
        h("span", { class: "klein" }, datumTekst(maandag, { day: "numeric", month: "short" }) + " – " + datumTekst(zondag, { day: "numeric", month: "short" }))),
      h("button", { class: "knop secundair pijl" + (dezeWeek ? " verborgen" : ""), onclick: naarWeek(1), disabled: dezeWeek || null, "aria-label": "Volgende week", title: "Volgende week" }, h("span", { class: "grabbel-pijl" }))),
    ll.length
      ? h("ul", { class: "sk-grabbel" }, ll.map(({ l, kaarten }) => h("li", {},
          pionBol(S.kaartVan(g, l.id), "mini"),
          h("span", { class: "sk-grabbel-naam" }, h("strong", {}, l.naam),
            h("span", { class: "klein" }, kaarten.map(k => "kaart " + k.kaart + " vol op " + datumTekst(W.vanIso(k.datum), kort)).join(" · "))),
          h("span", { class: "sk-grabbel-aantal", "aria-label": kaarten.length + (kaarten.length === 1 ? " keer grabbelen" : " keer grabbelen") },
            ic("cadeau"), kaarten.length > 1 ? "× " + kaarten.length : null))))
      : h("p", { class: "sk-grabbel-leeg" }, (dezeWeek ? "Deze week" : "Die week") + " heeft nog niemand een volle kaart gehaald."),
    h("p", { class: "klein" }, "Telt alle leerlingen met een stempelkaart, ook wie niet in de getoonde groep zit. Startwaarden van de papieren kaart tellen niet als volle kaart."),
    h("div", { class: "knoppen" }, h("button", { class: "knop", onclick: () => venster.sluit() }, "Klaar"))
  ], { klein: true });
}

function openWieDoetMee() {
  const g = D.data();
  const ll = E.leerlingen(g);
  const venster = sluitbaarVenster([
    h("h2", {}, "Wie heeft een stempelkaart?"),
    h("p", { class: "klein" }, "Standaard heeft de klasgroep een stempelkaart. Bovenaan het scherm kies je daarna welke groep je toont (klas-, taal- of wiskundegroep). Stempels van wie je uitzet, blijven bewaard."),
    h("ul", { class: "sk-wie" }, ll.map(l => {
      const vink = h("input", { type: "checkbox", checked: S.doetMee(g, l) || null });
      vink.addEventListener("change", () => D.wijzig(g2 => S.zetKaart(g2, l.id, { meedoen: vink.checked })));
      return h("li", {}, h("label", {}, vink, pionBol(S.kaartVan(g, l.id), "mini"), " " + l.naam,
        h("span", { class: "klein" }, " " + l.groepen.map(x => E.GROEPEN[x] ? E.GROEPEN[x].toLowerCase() : x).join(", "))));
    })),
    h("div", { class: "knoppen" },
      h("button", { class: "knop secundair", onclick: () => { venster.sluit(); openStartwaarden(); } }, ic("nummers"), "Startwaarden aanpassen"),
      h("button", { class: "knop", onclick: () => venster.sluit() }, "Klaar"))
  ], { klein: true });
}

// ---------- Doelen (leerlijn WO) ----------
const LEERLIJN_NAAM = "Coffee! leerlijn WO.json";
const LEERLIJN_LOKAAL = "coffee_leerlijn";
const du = { zoek: "", leerlijn: "alle", nogNiet: false, selectie: new Set(), thema: null, open: new Set(), dekking: false };

function lokaleLeerlijn() {
  if (staat.leerlijn === undefined || staat.leerlijn === null) {
    try { const x = JSON.parse(localStorage.getItem(LEERLIJN_LOKAAL) || "null"); if (L.isLeerlijn(x)) staat.leerlijn = x; } catch (e) { /* leeg */ }
  }
  return staat.leerlijn || null;
}
function zetLeerlijn(x) {
  staat.leerlijn = x; staat.leerlijnIndex = L.index(x);
  try { localStorage.setItem(LEERLIJN_LOKAAL, JSON.stringify(x)); } catch (e) { /* te groot: enkel in geheugen */ }
}
// Eén keer per sessie de leerlijn op Drive controleren (bron = Drive)
async function controleerLeerlijn() {
  if (staat.leerlijnGecontroleerd) return;
  staat.leerlijnGecontroleerd = true;
  try {
    const b = await G.leesEigenBestand(LEERLIJN_NAAM);
    if (b && L.isLeerlijn(b.inhoud)) {
      const nieuw = JSON.stringify(b.inhoud) !== JSON.stringify(staat.leerlijn);
      zetLeerlijn(b.inhoud);
      if (nieuw && staat.weergave === "doelen") toon();
    } else if (!b && staat.leerlijn) {
      // de kopie op dit toestel staat nog niet op Drive (bv. eerste keer): bewaren
      await G.schrijfEigenBestand(LEERLIJN_NAAM, staat.leerlijn);
    }
  } catch (e) { staat.leerlijnGecontroleerd = false; console.warn("Leerlijn controleren mislukt", e); }
}
const leerlijnIdx = () => { if (!staat.leerlijnIndex && staat.leerlijn) staat.leerlijnIndex = L.index(staat.leerlijn); return staat.leerlijnIndex || new Map(); };
const bouwKeuze = () => staat.inst.bouw || "";

async function laadLeerlijnBestand(bestand, opBezig) {
  let x;
  try { x = JSON.parse(await bestand.text()); } catch (e) { throw new Error("Dit is geen leesbaar leerlijnbestand (json)."); }
  if (!L.isLeerlijn(x)) throw new Error("Dit bestand is geen Coffee!-leerlijn. Kies het bestand \"leerlijn WO … .json\".");
  opBezig && opBezig();
  await G.schrijfEigenBestand(LEERLIJN_NAAM, x);
  zetLeerlijn(x);
  staat.leerlijnGecontroleerd = true;
}

function leerlijnLaadKnop(tekst, klasse = "knop") {
  const invoer = h("input", { type: "file", accept: ".json,application/json", class: "sr-only", "aria-label": "Leerlijnbestand kiezen" });
  const knop = h("button", { class: klasse, onclick: () => invoer.click() }, tekst);
  invoer.addEventListener("change", async () => {
    const f = invoer.files[0]; if (!f) return;
    knop.disabled = true; knop.textContent = "Lezen…";
    try { await laadLeerlijnBestand(f, () => { knop.textContent = "Bewaren op je Drive…"; }); toast("Leerlijn geladen", "Bewaard in je map Coffee! op Drive"); staat.weergave = "doelen"; toon(); }
    catch (e) { knop.disabled = false; knop.textContent = tekst; toast("Niet gelukt", e.message || String(e)); }
  });
  return h("span", {}, knop, invoer);
}

// Tekst met <mark> rond de zoekwoorden (accenten en hoofdletters tellen niet)
function markeer(tekst, termen) {
  if (!termen.length || !tekst) return [tekst];
  let norm = "", map = [];
  for (let i = 0; i < tekst.length; i++) {
    const n = L.normaal(tekst[i]) || (tekst[i] === " " ? " " : "");
    for (const c of n) { norm += c; map.push(i); }
  }
  const stukken = [];
  for (const w0 of termen) {
    const w = norm.includes(w0) ? w0 : L.stam(w0);
    if (!w) continue;
    let p = norm.indexOf(w); while (p >= 0) { stukken.push([map[p], map[p + w.length - 1] + 1]); p = norm.indexOf(w, p + 1); }
  }
  if (!stukken.length) return [tekst];
  stukken.sort((a, b) => a[0] - b[0]);
  const samen = [];
  for (const s of stukken) { if (samen.length && s[0] <= samen[samen.length - 1][1]) samen[samen.length - 1][1] = Math.max(samen[samen.length - 1][1], s[1]); else samen.push([...s]); }
  const uit = []; let pos = 0;
  for (const [a, b] of samen) { if (a > pos) uit.push(tekst.slice(pos, a)); uit.push(h("mark", {}, tekst.slice(a, b))); pos = b; }
  if (pos < tekst.length) uit.push(tekst.slice(pos));
  return uit;
}
const meerRegels = (tekst, termen) => tekst.split("\n").flatMap((r, i) => i ? [h("br"), ...markeer(r, termen)] : markeer(r, termen));

// Actieve selectie: een bewaard thema of de losse selectie
function actiefThema() {
  if (!du.thema) return null;
  const t = (D.data().themas || []).find(x => x.id === du.thema && !x.verwijderd);
  if (!t) du.thema = null;
  return t || null;
}
const gekozen = () => { const t = actiefThema(); return new Set(t ? t.doelen : du.selectie); };
function zetGekozen(id, aan) {
  const t = actiefThema();
  if (t) D.wijzig(g => { const x = g.themas.find(y => y.id === t.id); if (x) L.wisselDoel(x, id, aan); });
  else { if (aan) du.selectie.add(id); else du.selectie.delete(id); werkDoelenBij(); }
}

let werkDoelenBij = () => {};

function toonDoelen(doel) {
  const ll = lokaleLeerlijn();
  controleerLeerlijn();
  if (!ll) {
    doel.replaceChildren(
      h("div", { class: "nu-kop" }, h("h2", {}, "Doelen")),
      h("div", { class: "kaart leeg-staat" },
        h("h3", {}, "Leerlijn laden"),
        h("p", {}, "Kies het leerlijnbestand (json) dat je van Claude kreeg. Coffee! bewaart het in je map Coffee! op je eigen Drive; het komt niet in de openbare code."),
        leerlijnLaadKnop("Leerlijnbestand kiezen…")));
    return;
  }
  const idx = leerlijnIdx();
  const termen = L.zoektermen(du.zoek);
  let bouw = bouwKeuze();

  const zoekveld = h("input", { type: "search", class: "doelen-zoek", value: du.zoek, placeholder: "Zoek in doelen en suggesties, bv. kaart, gevoelens, magneet…", "aria-label": "Zoek in de doelen" });
  let zoekTimer;
  zoekveld.addEventListener("input", () => { clearTimeout(zoekTimer); zoekTimer = setTimeout(() => { du.zoek = zoekveld.value; tekenBoom(); }, 160); });
  zoekveld.addEventListener("keydown", (e) => { if (e.key === "Escape" && zoekveld.value) { e.preventDefault(); zoekveld.value = ""; du.zoek = ""; tekenBoom(); } });

  const knopjes = (opties, waarde, zet, label) => h("div", { class: "filter", role: "group", "aria-label": label },
    opties.map(([k, t]) => h("button", { class: "filterknop" + (waarde() === k ? " actief" : ""), "aria-pressed": waarde() === k ? "true" : "false",
      onclick: (e) => { const vorige = e.currentTarget.parentNode.querySelector(".filterknop.actief"), van = vorige && vorige.getBoundingClientRect(); zet(k); e.currentTarget.parentNode.querySelectorAll(".filterknop").forEach(b => { const a = b === e.currentTarget; b.classList.toggle("actief", a); b.setAttribute("aria-pressed", a ? "true" : "false"); }); glijMarkering(van, e.currentTarget); tekenBoom(); } }, t)));
  const filters = h("div", { class: "doelen-filters" },
    knopjes([["alle", "Alle"], ...ll.leerlijnen.map(l => [l.id, l.naam])], () => du.leerlijn, (k) => { du.leerlijn = k; }, "Leerlijn"),
    knopjes([["", "Alle bouwen"], ...L.BOUWEN.map(b => [b, b])], bouwKeuze, (k) => { staat.inst.bouw = k; bewaarInstellingen(); }, "Bouw"),
    h("label", { class: "schakel" }, (() => { const c = h("input", { type: "checkbox", checked: du.nogNiet || null }); c.addEventListener("change", () => { du.nogNiet = c.checked; tekenBoom(); }); return c; })(), " Enkel nog niet behandeld"));

  const boom = h("section", { class: "doelen-boom", "aria-label": "Leerlijn" });
  const teller = h("p", { class: "klein doelen-teller", role: "status" });
  const kader = h("aside", { class: "doelen-kader", "aria-label": "Geselecteerde doelen" });
  const kaderKnop = h("button", { class: "knop doelen-kaderknop", onclick: () => kader.classList.toggle("open") });

  // ---- de boom ----
  const rijen = new Map(); // id -> { vink, badges }
  function badges(id) {
    const dek = L.dekking(D.data(), ll.schooljaar);
    const lijst = dek.get(id) || [];
    return lijst.map(t => h("button", { class: "themachip" + (t.id === du.thema ? " actief" : ""), title: "Thema " + t.naam + " openen",
      onclick: (e) => { e.preventDefault(); e.stopPropagation(); du.thema = t.id; werkDoelenBij(); } }, t.naam));
  }
  function vinkje(id, label) {
    const c = h("input", { type: "checkbox", class: "doelvink", "aria-label": label, "data-id": id });
    c.checked = gekozen().has(id);
    c.addEventListener("click", (e) => e.stopPropagation());
    c.addEventListener("change", () => zetGekozen(id, c.checked));
    return c;
  }
  function suggestiesBlok(houder, zichtbaar) {
    const blokken = L.suggestiesVoor(houder, bouw);
    if (!blokken.length) return null;
    const lijst = h("div", { class: "sugblokken" }, blokken.map(b => h("div", { class: "sugblok" },
      (!bouw || !b.bouw.length) ? h("div", { class: "bouwlabels" }, b.bouw.length ? b.bouw.map(x => h("span", { class: "bouwlabel", title: L.BOUW_NAAM[x] }, x)) : h("span", { class: "bouwlabel alle" }, "alle bouwen")) : null,
      h("ul", {}, b.items.map(i => h("li", { class: (i.s ? "sug-" + i.s : "") + (i.n ? " sub" : "") }, i.s === "methode" ? ic("boek") : "", ...markeer(i.t, termen)))))));
    const aantal = blokken.reduce((n, b) => n + b.items.length, 0);
    const d = h("details", { class: "suggesties" }, h("summary", {}, "Suggesties" + (bouw ? " " + bouw : "") + " (" + aantal + ")"), lijst);
    if (zichtbaar) d.open = true;
    return d;
  }
  function doelKaart(leer, d, treffer) {
    const sleutel = leer.id + "|" + (d.nr || d.tekst);
    const id = d.nr ? L.doelId(leer.id, d.nr) : null;
    const tussenIds = (d.tussendoelen || []).map(t => L.doelId(leer.id, t.nr));
    const kop = h("summary", { class: "doelkop" },
      id ? vinkje(id, "Hoofddoel " + d.nr + " selecteren") : h("span", { class: "doelvink-leeg" }),
      h("span", { class: "doelnr" + (d.extra ? " extra" : "") }, d.nr || "+"),
      h("span", { class: "doeltekst" }, ...meerRegels(d.tekst, termen)),
      h("span", { class: "doelmeta" }, id ? h("span", { class: "badges", "data-id": id }) : null,
        tussenIds.length ? h("span", { class: "tussenteller", "data-tussen": tussenIds.join(" ") }) : null));
    const details = h("details", { class: "doel" + (d.extra ? " extra" : "") }, kop);
    let gevuld = false;
    const vul = () => {
      if (gevuld) return; gevuld = true;
      details.append(h("div", { class: "doelbody" },
        d.toelichting ? h("p", { class: "toelichting" }, ...meerRegels(d.toelichting, termen)) : null,
        (d.tussendoelen || []).length ? h("ol", { class: "tussendoelen" }, d.tussendoelen.map(t => {
          const tid = L.doelId(leer.id, t.nr);
          const gevonden = treffer && treffer.tussen && treffer.tussen.has(t.nr);
          return h("li", { class: "tussendoel" + (gevonden && termen.length ? " treffer" : "") },
            h("label", { class: "tussenkop" }, vinkje(tid, "Tussendoel " + t.nr + " selecteren"),
              h("span", { class: "doelnr klein-nr" }, t.nr), h("span", { class: "doeltekst" }, ...meerRegels(t.tekst, termen)),
              h("span", { class: "badges", "data-id": tid })),
            suggestiesBlok(t, termen.length && treffer && treffer.tussenSug && treffer.tussenSug.has(t.nr)));
        })) : null,
        suggestiesBlok(d, termen.length && treffer && treffer.sug)));
      werkRijenBij(details);
    };
    details.addEventListener("toggle", () => { if (details.open) { vul(); du.open.add(sleutel); } else du.open.delete(sleutel); });
    if (du.open.has(sleutel) || (termen.length && treffer && (treffer.sug || treffer.tussen.size))) { details.open = true; vul(); }
    return details;
  }
  function werkRijenBij(binnen = boom) {
    const g = gekozen();
    binnen.querySelectorAll(".badges[data-id]").forEach(b => b.replaceChildren(...badges(b.dataset.id)));
    binnen.querySelectorAll(".tussenteller[data-tussen]").forEach(el => {
      const ids = el.dataset.tussen.split(" ");
      const dek = L.dekking(D.data(), ll.schooljaar);
      const n = ids.filter(i => dek.has(i)).length, k = ids.filter(i => g.has(i)).length;
      el.textContent = (k ? "✓ " + k + " gekozen · " : "") + n + "/" + ids.length + " tussendoelen behandeld";
      el.classList.toggle("leeg", !n && !k);
    });
    binnen.querySelectorAll("input.doelvink[data-id]").forEach(c => { c.checked = g.has(c.dataset.id); });
  }
  function tekenBoom() {
    bouw = bouwKeuze();
    const dek = L.dekking(D.data(), ll.schooljaar);
    const termenNu = L.zoektermen(du.zoek);
    termen.splice(0, termen.length, ...termenNu);
    let gevonden = 0;
    const delen = [];
    for (const leer of ll.leerlijnen) {
      if (du.leerlijn !== "alle" && du.leerlijn !== leer.id) continue;
      const domeinen = [];
      for (const dm of leer.domeinen) {
        const rubrieken = [];
        let totaal = 0, behandeld = 0, inDomein = 0;
        for (const r of dm.rubrieken) {
          const kaarten = [];
          for (const d of r.doelen) {
            const tel = d.nr || (d.tussendoelen || []).length;
            const isBehandeld = L.hoofddoelBehandeld(leer.id, d, dek);
            if (tel) { totaal++; if (isBehandeld) behandeld++; }
            if (du.nogNiet && isBehandeld) continue;
            const treffer = L.zoekInDoel(d, termen, bouw);
            if (!treffer) continue;
            kaarten.push(doelKaart(leer, d, termen.length ? treffer : null));
            inDomein++;
          }
          if (kaarten.length) rubrieken.push(h("div", { class: "rubriek" },
            r.naam ? h("h4", { class: "rubriekkop" }, r.groep ? h("span", { class: "groep" }, r.groep + " › ") : null, r.naam) : null,
            r.noot ? h("p", { class: "noot" }, r.noot) : null, kaarten));
        }
        gevonden += inDomein;
        if (!rubrieken.length) continue;
        const sleutel = "dm|" + leer.id + "|" + dm.naam;
        const det = h("details", { class: "domein" },
          h("summary", {}, h("span", { class: "domeinnaam" }, dm.naam),
            h("span", { class: "domeinmeta" }, termen.length || du.nogNiet ? inDomein + " getoond · " : "", behandeld + "/" + totaal + " behandeld",
              h("span", { class: "meter", "aria-hidden": "true" }, h("span", { style: "width:" + (totaal ? Math.round(100 * behandeld / totaal) : 0) + "%" })))),
          dm.noot ? h("p", { class: "noot" }, dm.noot) : null, rubrieken);
        det.open = du.open.has(sleutel) || termen.length > 0 || du.nogNiet;
        det.addEventListener("toggle", () => { if (det.open) du.open.add(sleutel); else du.open.delete(sleutel); });
        domeinen.push(det);
      }
      if (domeinen.length) delen.push(h("div", { class: "leerlijnblok" }, h("h3", {}, leer.naam), domeinen));
    }
    boom.replaceChildren(...(delen.length ? delen : [h("div", { class: "kaart leeg-staat" }, h("p", {}, termen.length ? "Niets gevonden voor “" + du.zoek + "”. Probeer een ander woord of zet de bouw op “Alle bouwen”." : "Alle doelen zijn al behandeld in een thema. 🎉"))]));
    teller.textContent = termen.length ? gevonden + (gevonden === 1 ? " doel gevonden" : " doelen gevonden") : "";
    werkRijenBij();
  }

  // ---- het kader met de selectie ----
  function tekenKader() {
    const t = actiefThema();
    const ids = gekozen();
    const lijst = L.geselecteerd(idx, ids);
    const alleThemas = L.themas(D.data(), ll.schooljaar);
    const kies = h("select", { "aria-label": "Thema" },
      h("option", { value: "" }, "Losse selectie (niet bewaard)"),
      alleThemas.map(x => h("option", { value: x.id, selected: x.id === du.thema || null }, x.naam + " (" + (x.doelen || []).length + ")")));
    kies.addEventListener("change", () => { du.thema = kies.value || null; werkDoelenBij(); });
    const naamVeld = h("input", { type: "text", placeholder: "Naam van het thema, bv. Herfst" });
    const bewaar = () => {
      const naam = naamVeld.value.trim();
      if (!naam) { naamVeld.focus(); return; }
      const nieuw = L.nieuwThema(naam, ll.schooljaar, [...du.selectie]);
      D.wijzig(g => { g.themas = g.themas || []; g.themas.push(nieuw); });
      du.thema = nieuw.id; du.selectie = new Set();
      toast("Thema bewaard", naam);
    };
    naamVeld.addEventListener("keydown", (e) => { if (e.key === "Enter") bewaar(); });
    const kopieer = async () => {
      const { tekst, html } = L.kopieerTekst(idx, ids, { titel: t ? t.naam : "" });
      try {
        if (window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([tekst], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
        else await navigator.clipboard.writeText(tekst);
        toast("Gekopieerd", lijst.length + (lijst.length === 1 ? " doel" : " doelen") + " – plak in je groepswerkplan");
      } catch (e) {
        const vak = h("textarea", { rows: 10, readonly: true }, tekst);
        sluitbaarVenster([h("h2", {}, "Kopieer de doelen"), h("p", { class: "klein" }, "Kopiëren lukte niet automatisch. Selecteer de tekst en kopieer met Ctrl+C."), vak,
          h("div", { class: "knoppen" }, h("button", { class: "knop", onclick: (ev) => ev.target.closest(".venster").remove() }, "Sluiten"))], { klein: true });
        setTimeout(() => vak.select(), 0);
      }
    };
    let groep = null;
    const items = [];
    for (const x of lijst) {
      const kop = x.leerlijn.naam + " – " + x.domein.naam;
      if (kop !== groep) { items.push(h("li", { class: "kadergroep" }, kop)); groep = kop; }
      items.push(h("li", { class: "kaderdoel" + (x.soort === "tussendoel" ? " tussen" : "") },
        h("span", { class: "doelnr klein-nr" }, x.nr), h("span", { class: "kadertekst" }, x.tekst.split("\n")[0]),
        h("button", { class: "linkknop wis", "aria-label": "Doel " + x.nr + " weghalen", title: "Weghalen", onclick: () => zetGekozen(x.id, false) }, "×")));
    }
    kader.replaceChildren(...[
      h("div", { class: "kaderkop" }, h("h3", {}, t ? "Thema" : "Selectie"), h("button", { class: "linkknop sluit-kader", onclick: () => kader.classList.remove("open"), "aria-label": "Kader sluiten" }, "×")),
      kies,
      t ? h("div", { class: "knoppen klein-knoppen" },
        h("button", { class: "knop klein secundair", onclick: () => { const n = prompt("Nieuwe naam voor dit thema:", t.naam); if (n && n.trim()) D.wijzig(g => { const x = g.themas.find(y => y.id === t.id); x.naam = n.trim(); x.gewijzigd = Date.now(); }); } }, "Hernoemen"),
        h("button", { class: "knop klein secundair", onclick: () => { du.selectie = new Set(t.doelen); du.thema = null; werkDoelenBij(); toast("Kopie als losse selectie", "Bewaar ze onder een nieuwe naam"); } }, "Dupliceren"),
        h("button", { class: "knop klein secundair gevaar", onclick: () => { D.wijzig(g => { const x = g.themas.find(y => y.id === t.id); Object.assign(x, { verwijderd: true, gewijzigd: Date.now() }); }, { label: "thema “" + t.naam + "” verwijderd" }); du.thema = null; } }, "Verwijderen")) : null,
      lijst.length ? h("ul", { class: "kaderlijst" }, items) : h("p", { class: "klein kaderleeg" }, t ? "Nog geen doelen in dit thema. Vink doelen aan in de lijst." : "Vink hoofd- of tussendoelen aan; ze verschijnen hier."),
      lijst.length ? h("div", { class: "knoppen kolom" },
        h("button", { class: "knop", onclick: kopieer }, ic("klembord"), "Kopiëren (" + lijst.length + ")"),
        !t ? h("button", { class: "knop secundair", onclick: () => { du.selectie = new Set(); werkDoelenBij(); } }, "Selectie wissen") : null) : null,
      !t && lijst.length ? h("div", { class: "veld bewaar-thema" }, h("label", {}, "Bewaren als thema"), h("div", { class: "rij-invoer" }, naamVeld, h("button", { class: "knop secundair", onclick: bewaar }, "Bewaren"))) : null,
      h("p", { class: "klein" }, "Een doel in een bewaard thema telt als behandeld voor schooljaar " + ll.schooljaar + ".")].filter(Boolean));
    kaderKnop.textContent = (t ? t.naam + ": " : "Selectie: ") + lijst.length + (lijst.length === 1 ? " doel" : " doelen");
  }

  werkDoelenBij = () => { if (!boom.isConnected) return; tekenKader(); werkRijenBij(); };
  levend.add({ el: boom, vul: () => werkDoelenBij() });

  const dekKnop = h("button", { class: "knop secundair", onclick: () => openDekking(ll) }, ic("grafiek"), "Dekking");
  doel.replaceChildren(
    h("div", { class: "nu-kop" }, h("div", {}, h("h2", {}, "Doelen"), h("p", { class: "klein" }, ll.titel)), h("div", { class: "knoppen" }, dekKnop)),
    h("div", { class: "doelen-balk" }, zoekveld, filters, teller),
    h("div", { class: "doelen-raam" }, boom, kader),
    kaderKnop);
  tekenBoom();
  tekenKader();
  if (du.zoek) setTimeout(() => zoekveld.focus(), 0);
}

function openDekking(ll) {
  const dek = L.dekking(D.data(), ll.schooljaar);
  const per = L.dekkingPerDomein(ll, dek);
  const th = L.themas(D.data(), ll.schooljaar);
  const venster = sluitbaarVenster([
    h("h2", {}, "Dekking " + ll.schooljaar),
    h("p", { class: "klein" }, "Een hoofddoel telt als behandeld als het (of een van zijn tussendoelen) in een bewaard thema zit."),
    h("table", { class: "dekkingtabel" }, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Domein"), h("th", { scope: "col" }, "Hoofddoelen behandeld"), h("th", { scope: "col" }, ""))),
      h("tbody", {}, per.map(p => h("tr", {}, h("th", { scope: "row" }, p.leerlijn.naam + " – " + p.domein.naam),
        h("td", {}, p.behandeld + " / " + p.totaal),
        h("td", {}, h("span", { class: "meter breed", role: "img", "aria-label": Math.round(100 * p.behandeld / (p.totaal || 1)) + "%" }, h("span", { style: "width:" + Math.round(100 * p.behandeld / (p.totaal || 1)) + "%" }))))))),
    h("h3", {}, "Thema's"),
    th.length ? h("ul", { class: "themalijst" }, th.map(t => h("li", {}, h("button", { class: "linkknop", onclick: () => { du.thema = t.id; venster.sluit(); staat.weergave = "doelen"; toon(); } }, t.naam), " – " + (t.doelen || []).length + " doelen"))) : h("p", { class: "klein" }, "Nog geen thema's bewaard."),
    h("div", { class: "knoppen" },
      h("button", { class: "knop secundair", onclick: () => { du.nogNiet = true; venster.sluit(); toon(); } }, "Toon wat nog niet behandeld is"),
      h("button", { class: "knop", onclick: () => venster.sluit() }, "Sluiten"))
  ]);
}

// ---------- Bewerken ----------
const VAKKEN = ["T", "W", "WO", "GO", "SOVA", "PROJ", "Func. T", "Func. W", "Schrift", "Voorlezen", "CREA", "LO"];

// Huidige lijn(en) in een tekstvak aanpassen
function lijnBereik(el) {
  const v = el.value;
  const s = v.lastIndexOf("\n", el.selectionStart - 1) + 1;
  let e = v.indexOf("\n", el.selectionEnd);
  if (e < 0) e = v.length;
  return [s, e];
}
function vervangBereik(el, s, e, tekst, cursor) {
  el.value = el.value.slice(0, s) + tekst + el.value.slice(e);
  el.focus();
  const c = cursor != null ? cursor : s + tekst.length;
  el.setSelectionRange(c, c);
  el.dispatchEvent(new Event("input"));
}

// Tekst vervangen zodat Ctrl+Z blijft werken (execCommand), met terugval
function typVervang(el, s, e, tekst) {
  el.focus();
  el.setSelectionRange(s, e);
  let gelukt = false;
  try { gelukt = document.execCommand("insertText", false, tekst); } catch (x) { gelukt = false; }
  if (!gelukt || el.value.slice(s, s + tekst.length) !== tekst) vervangBereik(el, s, e, tekst);
  el.setSelectionRange(s + tekst.length, s + tekst.length);
}

// "-->" en "->" worden een pijl (in alle tekstvelden van de bewerker)
function maakPijlen(el, e) {
  if (e.inputType !== "insertText" || e.data !== ">") return false;
  const pos = el.selectionStart, voor = el.value.slice(0, pos);
  const m = voor.match(/-{1,2}>$/);
  if (!m) return false;
  typVervang(el, pos - m[0].length, pos, "→");
  return true;
}

// ----- Slimme opsomming in een tekstvak -----
const OPSOMMING = /^([ \t]*)([-–•◦▪])([ \t]+|$)/;
function niveauVan(ruimte) { const n = ruimte.replace(/\t/g, B.INSPRING).length; return n >= 6 ? 2 : n >= 2 ? 1 : 0; }
function lijnInfo(el) {
  const v = el.value, pos = el.selectionStart;
  const s = v.lastIndexOf("\n", pos - 1) + 1;
  let e = v.indexOf("\n", pos); if (e < 0) e = v.length;
  const lijn = v.slice(s, e);
  const m = lijn.match(OPSOMMING);
  if (!m) return { s, e, lijn, pos, opsomming: false };
  return { s, e, lijn, pos, opsomming: true, niveau: niveauVan(m[1]), voorLen: m[0].length, inhoud: lijn.slice(m[0].length) };
}
function zetNiveau(el, info, niveau) {
  const nieuwVoor = niveau < 0 ? "" : B.opsommingTeken(niveau);
  const cursorNaInhoud = Math.max(0, info.pos - info.s - info.voorLen);
  typVervang(el, info.s, info.s + info.voorLen, nieuwVoor);
  const c = info.s + nieuwVoor.length + cursorNaInhoud;
  el.setSelectionRange(c, c);
}
function slimmeLijst(el) {
  el.addEventListener("keydown", (e) => {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const info = lijnInfo(el);
    if (e.key === "Tab" && info.opsomming && el.selectionStart === el.selectionEnd) {
      e.preventDefault();
      if (e.shiftKey) zetNiveau(el, info, info.niveau - 1);
      else if (info.niveau < 2) zetNiveau(el, info, info.niveau + 1);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && info.opsomming && el.selectionStart === el.selectionEnd) {
      e.preventDefault();
      if (!info.inhoud.trim()) {
        // lege opsommingsregel: één niveau terug, of de lijst stoppen
        if (info.niveau > 0) zetNiveau(el, info, info.niveau - 1);
        else typVervang(el, info.s, info.e, "");
        return;
      }
      typVervang(el, info.pos, info.pos, "\n" + B.opsommingTeken(info.niveau));
      return;
    }
    if (e.key === "Backspace" && info.opsomming && el.selectionStart === el.selectionEnd && info.pos === info.s + info.voorLen) {
      e.preventDefault();
      zetNiveau(el, info, info.niveau - 1);
    }
  });
  el.addEventListener("input", (e) => {
    if (e.inputType !== "insertText" || e.data !== " ") return;
    // "- " of "* " aan het begin van een lijn wordt een bolletje
    const pos = el.selectionStart, v = el.value;
    const s = v.lastIndexOf("\n", pos - 2) + 1;
    const m = v.slice(s, pos).match(/^([ \t]*)[-*] $/);
    if (m) typVervang(el, s, pos, B.opsommingTeken(niveauVan(m[1])));
  });
}
// Tekstvak groeit mee met wat je typt (je hoeft het niet groter te slepen)
function groeiMee(el) {
  const pas = () => {
    if (!el.isConnected) return;
    el.style.height = "auto";
    el.style.height = (el.scrollHeight + el.offsetHeight - el.clientHeight) + "px";
  };
  el.groei = pas;
  el.addEventListener("input", pas);
  requestAnimationFrame(pas); setTimeout(pas, 60);
  return el;
}
window.addEventListener("resize", () => document.querySelectorAll("textarea.groeit").forEach(t => t.groei && t.groei()));
function voegInBijCursor(el, tekst, vervangVorig = 0) {
  const s = el.selectionStart - vervangVorig;
  vervangBereik(el, s, el.selectionEnd, tekst);
}

function sluitbaarVenster(inhoud, opties = {}) {
  const achtergrond = h("div", { class: "venster" + (opties.klein ? " klein" : "") + (opties.lezen ? " lezen" : "") }, h("div", { class: "venster-inhoud" }, inhoud));
  if (!document.body.classList.contains("geen-scroll")) {
    // breedte van de scrollbalk onthouden vóór hij verdwijnt (zie body.geen-scroll in app.css)
    const sb = window.innerWidth - document.documentElement.clientWidth;
    document.documentElement.style.setProperty("--sb", Math.max(0, sb) + "px");
  }
  document.body.appendChild(achtergrond);
  document.body.classList.add("geen-scroll");
  // sluiten: de klasse "venster" gaat er meteen af (zo telt hij niet meer mee als open venster), daarna vervaagt hij kort
  const sluit = () => {
    if (!achtergrond.isConnected || achtergrond.classList.contains("venster-weg")) return;
    // de scrollbalk pas terugzetten als het venster helemaal weg is: anders wordt het vervagende venster smaller
    // en schuift zijn inhoud tijdens het sluiten nog een halve scrollbalk naar links
    const klaar = () => {
      achtergrond.remove();
      if (!document.querySelector(".venster, .venster-weg")) document.body.classList.remove("geen-scroll");
    };
    if (geenBeweging()) klaar();
    else {
      achtergrond.className = achtergrond.className.replace(/\bvenster\b/, "venster-weg");
      setTimeout(klaar, 160);
    }
  };
  // Niet-opgeslagen wijzigingen (opties.bewaren): bij de eerste aanraking onthoudt het venster hoe zijn velden en keuzes
  // (aria-pressed/-checked) stonden; staat er daarna iets anders, dan vraagt klik ernaast / Esc / terugknop eerst of het weg mag.
  // Of geef opties.gewijzigd mee (een functie). Opslaan- en Annuleren-knoppen gebruiken venster.sluit() en vragen niets.
  const vensterStaat = () => [...achtergrond.querySelectorAll("input, select, textarea, [contenteditable=true], [aria-pressed], [aria-checked]")].map(e =>
    e.hasAttribute("aria-pressed") ? e.getAttribute("aria-pressed") : e.hasAttribute("aria-checked") ? e.getAttribute("aria-checked")
      : e.type === "checkbox" || e.type === "radio" ? String(e.checked) : e.isContentEditable ? e.innerHTML : e.value).join("\u0001");
  let beginStaat = null;
  if (opties.bewaren) {
    const onthoud = () => { if (beginStaat == null) beginStaat = vensterStaat(); };
    ["pointerdown", "keydown", "focusin"].forEach(t => achtergrond.addEventListener(t, onthoud, true));
  }
  const gewijzigd = () => opties.gewijzigd ? opties.gewijzigd() : (opties.bewaren && beginStaat != null && vensterStaat() !== beginStaat);
  const probeer = () => { if (gewijzigd()) vraagWeggooien(sluit); else sluit(); };
  // klikken naast het venster (op de donkere achtergrond) = sluiten; enkel als je daar ook begon te klikken
  // (tekst selecteren en buiten het venster loslaten sluit niet) en niet op de scrollbalk van het venster
  let drukNaast = false;
  achtergrond.addEventListener("pointerdown", (e) => {
    drukNaast = e.target === achtergrond && e.clientX < achtergrond.getBoundingClientRect().left + achtergrond.clientWidth;
  });
  achtergrond.addEventListener("click", (e) => {
    const naast = drukNaast && e.target === achtergrond;
    drukNaast = false;
    if (naast && achtergrond.terug) achtergrond.terug();
  });
  // terugknop van de gsm, Esc en klik ernaast gebruiken allemaal .terug; vensters met eigen sluiten zetten hun eigen
  achtergrond.terug = probeer;
  return { sluit, element: achtergrond, gewijzigd };
}

// "Je wijzigingen zijn nog niet opgeslagen": Verder bewerken (standaard, ook Esc of klik ernaast) of Weggooien
function vraagWeggooien(weggooien) {
  if (document.querySelector(".venster.weggooien-vraag")) return;
  const verder = h("button", { class: "knop", onclick: () => vraag.sluit() }, "Verder bewerken");
  const vraag = sluitbaarVenster([
    h("h3", {}, "Niet opgeslagen"),
    h("p", {}, "Je wijzigingen in dit venster zijn nog niet opgeslagen."),
    h("div", { class: "knoppen" }, verder,
      h("button", { class: "knop secundair gevaar", onclick: () => { vraag.sluit(); weggooien(); } }, "Weggooien"))
  ], { klein: true });
  vraag.element.classList.add("weggooien-vraag");
  vraag.element.setAttribute("role", "alertdialog");
  setTimeout(() => verder.focus(), 0);
}

// Esc sluit het bovenste venster (zoals klik ernaast), tenzij een veld of menu de toets zelf al gebruikte
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.defaultPrevented) return;
  const open = document.querySelectorAll(".venster");
  const boven = open[open.length - 1];
  if (!boven || !boven.terug) return;
  e.preventDefault();
  boven.terug();
});

function openDriveZoeker(gekozen) {
  const veld = h("input", { type: "text", placeholder: "Zoek een bestand in Drive (bv. werkblad breuken)…" });
  const lijst = h("ul", { class: "zoekresultaten" });
  const status = h("p", { class: "klein" }, "Typ minstens 2 letters.");
  let resultaten = [], wacht = null, teller = 0;
  const kies = (f) => { venster.sluit(); gekozen(f); };
  const zoek = async () => {
    const term = veld.value.trim();
    if (term.length < 2) { lijst.replaceChildren(); status.textContent = "Typ minstens 2 letters."; return; }
    const mijn = ++teller;
    status.textContent = "Zoeken…";
    try {
      resultaten = await G.zoekBestanden(term);
      if (mijn !== teller) return;
      status.textContent = resultaten.length ? "" : "Niets gevonden.";
      lijst.replaceChildren(...resultaten.map(f => h("li", { onclick: () => kies(f) },
        f.iconLink ? h("img", { src: f.iconLink, alt: "" }) : null,
        h("span", {}, f.name),
        h("span", { class: "klein" }, new Date(f.modifiedTime).toLocaleDateString("nl-BE", { day: "numeric", month: "short", year: "numeric" })))));
    } catch (e) { status.textContent = "Zoeken mislukt: " + e.message; }
  };
  veld.addEventListener("input", () => { clearTimeout(wacht); wacht = setTimeout(zoek, 300); });
  veld.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && resultaten[0]) { e.preventDefault(); kies(resultaten[0]); }
  });
  const venster = sluitbaarVenster([
    h("h3", {}, ic("paperclip"), "Drive-bestand koppelen"), veld, status, lijst,
    h("div", { class: "knoppen" }, h("button", { class: "knop secundair", onclick: () => venster.sluit() }, "Annuleren"))
  ], { klein: true });
  setTimeout(() => veld.focus(), 0);
}

const mdLink = (f) => "[" + f.name.replace(/[\[\]]/g, "") + "](" + f.webViewLink + ")";

// ---------- Opmaakvak voor het verloop (vet, cursief, onderlijnd, opsomming) ----------
// Je ziet de opmaak meteen. Achter de schermen blijft het dezelfde tekst als vroeger, één regel per lijn:
// "• iets" (opsomming, niveaus met 4 spaties), "Inl"/"Kern"/"Slot" (vaste kopjes), [tekst](url) en <b>/<i>/<u>.
// Inl, Kern en Slot krijgen altijd hun vaste opmaak: de knoppen werken daar niet. Plakken neemt enkel de tekst over.
const PLAK_OPSOMMING = /^([ \t ]*)([•◦▪●○■·∙‣⁃\-–*o§➢►✓]|\d{1,2}[.)])[ \t ]+/;
function opmaakVak({ waarde, plaatshouder, bijInvoer, bijApenstaart, label = "Verloop", metOpmaak = true, altijdOpsomming = false }) {
  const vak = h("div", { class: "opmaakvak", contenteditable: "true", role: "textbox", "aria-multiline": "true", spellcheck: "true",
    "aria-label": label, "data-plaats": plaatshouder || "" });
  try { document.execCommand("defaultParagraphSeparator", false, "div"); document.execCommand("styleWithCSS", false, false); } catch (e) { /* oudere browser */ }

  // --- van tekst naar regels op het scherm ---
  const maakRegel = (niveau, inhoud) => {
    const r = h("div", { class: "r" });
    if (niveau >= 0) r.dataset.niveau = String(niveau);
    for (const st of B.opmaakStukken(inhoud || "")) {
      if (st.url) { r.appendChild(linkStuk(st.url, st.tekst)); continue; }
      let el = document.createTextNode(st.tekst);
      if (st.u) el = h("u", {}, el);
      if (st.i) el = h("i", {}, el);
      if (st.b) el = h("b", {}, el);
      r.appendChild(el);
    }
    if (!r.firstChild) r.appendChild(h("br"));
    return r;
  };
  const linkStuk = (url, tekst) => h("span", { class: "link-stuk", contenteditable: "false", "data-url": url, title: url }, ic(linkIcoon(url)), tekst === url ? linkLabel(url) : tekst);
  const zet = (tekst) => {
    vak.replaceChildren(...(tekst || "").split("\n").map(l => {
      const m = l.match(/^([ \t]*)([-–•◦▪])(?:\s+(.*))?$/);
      return m ? maakRegel(niveauVan(m[1]), m[3] || "") : maakRegel(-1, l.trim());
    }));
    if (!vak.firstChild) vak.appendChild(maakRegel(-1, ""));
    markeer();
  };

  // --- van het scherm terug naar tekst ---
  const regelTekst = (r) => {
    const stukken = [];
    (function loop(n, st) {
      for (const k of n.childNodes) {
        if (k.nodeType === 3) { stukken.push({ tekst: k.nodeValue.replace(/ /g, " ").replace(/[​﻿]/g, ""), ...st }); continue; }
        if (k.nodeType !== 1) continue;
        if (k.classList.contains("link-stuk")) { stukken.push({ link: "[" + k.textContent.replace(/[\[\]]/g, "") + "](" + k.dataset.url + ")" }); continue; }
        if (k.tagName === "BR") continue;
        const tag = k.tagName, css = k.style || {};
        loop(k, {
          b: st.b || tag === "B" || tag === "STRONG" || /^(bold|[6-9]00)$/.test(css.fontWeight || ""),
          i: st.i || tag === "I" || tag === "EM" || css.fontStyle === "italic",
          u: st.u || tag === "U" || /underline/.test(css.textDecoration || css.textDecorationLine || "")
        });
      }
    })(r, { b: false, i: false, u: false });
    let uit = "", vorige = null;
    const sluit = () => { if (vorige) uit += (vorige.u ? "</u>" : "") + (vorige.i ? "</i>" : "") + (vorige.b ? "</b>" : ""); vorige = null; };
    for (const st of stukken) {
      if (st.link) { sluit(); uit += st.link; continue; }
      if (!st.tekst) continue;
      const zelfde = vorige && vorige.b === st.b && vorige.i === st.i && vorige.u === st.u;
      if (!zelfde) { sluit(); if (st.b || st.i || st.u) { uit += (st.b ? "<b>" : "") + (st.i ? "<i>" : "") + (st.u ? "<u>" : ""); vorige = st; } }
      uit += st.tekst;
    }
    sluit();
    // witruimte aan de randen hoort niet bij de opmaak
    return uit.replace(/^\s+|\s+$/g, "").replace(/<([biu])>\s*<\/\1>/g, "");
  };
  const regels = () => { netjes(); return [...vak.children]; };
  const lees = () => regels().map(r => {
    const t = regelTekst(r);
    if (r.classList.contains("fase")) return B.zonderOpmaak(t);
    return r.dataset.niveau != null ? B.opsommingTeken(Number(r.dataset.niveau)) + t : t;
  }).join("\n");

  // losse tekst of <br> rechtstreeks in het vak (bv. na alles wissen) in een regel stoppen
  const netjes = () => {
    for (const k of [...vak.childNodes]) {
      if (k.nodeType === 1 && k.tagName === "DIV") { if (!k.classList.contains("r")) k.classList.add("r"); continue; }
      if (k.nodeType === 3 && !k.nodeValue.trim()) { k.remove(); continue; }
      const r = h("div", { class: "r" }); vak.insertBefore(r, k); r.appendChild(k);
    }
    if (!vak.firstChild) vak.appendChild(maakRegel(-1, ""));
  };
  // Inl/Kern/Slot herkennen; daar mag geen eigen opmaak staan
  const markeer = () => {
    if (altijdOpsomming) for (const r of vak.children) if (r.dataset.niveau == null) r.dataset.niveau = "0";
    for (const r of vak.children) {
      const fase = r.dataset.niveau == null && B.isFase(r.textContent);
      r.classList.toggle("fase", fase);
      if (fase && r.querySelector("b,i,u,strong,em,span:not(.link-stuk)")) {
        const t = r.textContent; r.replaceChildren(document.createTextNode(t));
        const sel = getSelection(); if (sel.rangeCount && r.contains(sel.anchorNode)) { const rg = document.createRange(); rg.selectNodeContents(r); rg.collapse(false); sel.removeAllRanges(); sel.addRange(rg); }
      }
    }
    vak.classList.toggle("leeg", !vak.textContent.trim() && vak.children.length <= 1 && !vak.querySelector(".link-stuk") && (altijdOpsomming || !vak.querySelector("[data-niveau]")));
  };

  // --- hulpjes voor de cursor ---
  const regelVan = (n) => { while (n && n !== vak && !(n.parentNode === vak)) n = n.parentNode; return n && n !== vak ? n : null; };
  const huidigeRegel = () => { const s = getSelection(); return s.rangeCount ? regelVan(s.anchorNode) : null; };
  const gekozenRegels = () => {
    const s = getSelection(); if (!s.rangeCount) return [];
    const a = regelVan(s.getRangeAt(0).startContainer), b = regelVan(s.getRangeAt(0).endContainer);
    if (!a || !b) return [];
    const alle = [...vak.children]; const i = alle.indexOf(a), j = alle.indexOf(b);
    return alle.slice(Math.min(i, j), Math.max(i, j) + 1);
  };
  const tekstVoorCursor = (r) => { const s = getSelection(); const rg = document.createRange(); rg.selectNodeContents(r); rg.setEnd(s.getRangeAt(0).startContainer, s.getRangeAt(0).startOffset); return rg.toString(); };
  const cursorAanEinde = (r) => { const rg = document.createRange(); rg.selectNodeContents(r); rg.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(rg); };
  const cursorAanBegin = (r) => { const rg = document.createRange(); rg.selectNodeContents(r); rg.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(rg); };
  const zetNiveauR = (r, n) => { if (altijdOpsomming) n = Math.max(0, n); if (n < 0) delete r.dataset.niveau; else r.dataset.niveau = String(Math.min(2, n)); };
  const gewijzigd = () => { markeer(); bijInvoer(); };

  // nieuwe regel na de cursor; de rest van de regel gaat mee
  const splits = (r) => {
    const s = getSelection(); const rg = s.getRangeAt(0);
    if (!rg.collapsed) rg.deleteContents();
    const rest = document.createRange(); rest.setStart(rg.startContainer, rg.startOffset); rest.setEnd(r, r.childNodes.length);
    const stuk = rest.extractContents();
    const nieuw = h("div", { class: "r" }); nieuw.appendChild(stuk);
    if (!nieuw.textContent && !nieuw.querySelector(".link-stuk")) nieuw.replaceChildren(h("br"));
    if (!r.textContent && !r.querySelector(".link-stuk")) r.replaceChildren(h("br"));
    r.after(nieuw);
    return nieuw;
  };

  vak.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const r = huidigeRegel(); if (!r) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && ["b", "i", "u"].includes(e.key.toLowerCase())) { e.preventDefault(); if (metOpmaak) opmaak({ b: "bold", i: "italic", u: "underline" }[e.key.toLowerCase()]); return; }
    if (mod || e.altKey) return;
    if (e.key === "Enter") {
      e.preventDefault();
      const leeg = !r.textContent.trim() && !r.querySelector(".link-stuk");
      if (r.dataset.niveau != null && leeg && !e.shiftKey) {        // lege opsomming: niveau terug of stoppen
        if (altijdOpsomming && r.dataset.niveau === "0") return;   // materiaal: altijd een opsomming, lege regel = niets doen
        zetNiveauR(r, Number(r.dataset.niveau) - 1); gewijzigd(); return;
      }
      const nieuw = splits(r);
      if (e.shiftKey) delete nieuw.dataset.niveau;
      else if (r.dataset.niveau != null) nieuw.dataset.niveau = r.dataset.niveau;
      else if (r.classList.contains("fase")) nieuw.dataset.niveau = "0";   // na Inl/Kern/Slot meteen een opsomming
      cursorAanBegin(nieuw); gewijzigd(); return;
    }
    if (e.key === "Tab" && gekozenRegels().some(x => x.dataset.niveau != null)) {
      e.preventDefault();
      for (const x of gekozenRegels()) if (x.dataset.niveau != null) zetNiveauR(x, Number(x.dataset.niveau) + (e.shiftKey ? -1 : 1));
      gewijzigd(); return;
    }
    if (e.key === "Backspace" && r.dataset.niveau != null && !(altijdOpsomming && r.dataset.niveau === "0") && getSelection().isCollapsed && tekstVoorCursor(r) === "") {
      e.preventDefault(); zetNiveauR(r, Number(r.dataset.niveau) - 1); gewijzigd();
    }
  });

  vak.addEventListener("input", (e) => {
    netjes();
    const r = huidigeRegel();
    if (r && e.inputType === "insertText") {
      const voor = tekstVoorCursor(r);
      // "- " of "* " vooraan = opsomming
      if (r.dataset.niveau == null && /^[-*] $/.test(voor.replace(/ /g, " "))) {
        const s = getSelection(); const rg = s.getRangeAt(0); rg.setStart(rg.startContainer, Math.max(0, rg.startOffset - 2)); rg.deleteContents();
        r.dataset.niveau = "0"; if (!r.firstChild) r.appendChild(h("br"));
      }
      // --> of -> wordt een pijl
      else if (e.data === ">" && /-{1,2}>$/.test(voor)) {
        const n = voor.match(/-{1,2}>$/)[0].length;
        const s = getSelection(); const rg = s.getRangeAt(0);
        if (rg.startContainer.nodeType === 3 && rg.startOffset >= n) { rg.setStart(rg.startContainer, rg.startOffset - n); rg.deleteContents(); document.execCommand("insertText", false, "→"); }
      }
      // @ = Drive-bestand koppelen
      else if (e.data === "@" && /(^|\s)@$/.test(voor)) {
        const s = getSelection(); const plek = s.getRangeAt(0).cloneRange();
        bijApenstaart((f) => {
          vak.focus(); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(plek);
          const rg = sel.getRangeAt(0);
          if (rg.startContainer.nodeType === 3 && rg.startOffset > 0 && rg.startContainer.nodeValue[rg.startOffset - 1] === "@") { rg.setStart(rg.startContainer, rg.startOffset - 1); rg.deleteContents(); }
          voegLinkIn(f.webViewLink || f.url, f.name);
        });
      }
    }
    gewijzigd();
  });

  // Plakken: enkel de tekst, in onze opmaak (opsommingen herkennen, rare tekens en lege regels weg)
  vak.addEventListener("paste", async (e) => {
    e.preventDefault();
    const tekst = ((e.clipboardData || window.clipboardData).getData("text/plain") || "").replace(/\r\n?/g, "\n");
    if (!tekst) return;
    const enkel = tekst.trim();
    if (/^https?:\/\/\S+$/.test(enkel)) {
      const plek = getSelection().getRangeAt(0).cloneRange();
      const naam = B.isDriveLink(enkel) ? await G.driveNaam(enkel) : null;
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(plek);
      voegLinkIn(enkel, naam || linkLabel(enkel)); return;
    }
    const lijnen = tekst.replace(/[​﻿­]/g, "").split("\n").map(l => {
      const m = l.match(PLAK_OPSOMMING);
      if (!m) return { niveau: -1, tekst: l.replace(/[ \t]/g, " ").replace(/\s+/g, " ").trim() };
      const ruimte = m[1].replace(/\t/g, "    ").replace(/ /g, " ").length;
      let niveau = ruimte >= 8 ? 2 : ruimte >= 2 ? 1 : 0;
      if (/[○◦o]/.test(m[2])) niveau = Math.max(niveau, 1);
      if (/[■▪§]/.test(m[2])) niveau = 2;
      return { niveau, tekst: l.slice(m[0].length).replace(/[ \t]/g, " ").replace(/\s+/g, " ").trim() };
    }).filter((l, i, alle) => l.tekst || l.niveau >= 0 || (alle[i - 1] && (alle[i - 1].tekst || alle[i - 1].niveau >= 0)));
    while (lijnen.length && !lijnen[lijnen.length - 1].tekst && lijnen[lijnen.length - 1].niveau < 0) lijnen.pop();
    if (!lijnen.length) return;
    const r = huidigeRegel() || vak.lastElementChild;
    if (lijnen.length === 1 && lijnen[0].niveau < 0) { document.execCommand("insertText", false, lijnen[0].tekst); gewijzigd(); return; }
    // meerdere regels: de eerste komt op de cursor, de rest als nieuwe regels.
    // Staat de cursor achteraan een regel met tekst, dan begint wat je plakt op een nieuwe regel.
    let naRest = splits(r);
    let eerste;
    if (tekstVoorCursor(r).trim() && !naRest.textContent.trim() && !naRest.querySelector(".link-stuk")) {
      naRest.remove();
      const leeg = maakRegel(lijnen[0].niveau, ""); r.after(leeg);
      naRest = h("div", { class: "r" }); leeg.after(naRest);
      eerste = lijnen.shift();
      if (eerste.tekst) leeg.replaceChildren(document.createTextNode(eerste.tekst));
      let na = leeg;
      for (const l of lijnen) { const nr = maakRegel(l.niveau, ""); nr.replaceChildren(l.tekst ? document.createTextNode(l.tekst) : h("br")); na.after(nr); na = nr; }
      naRest.remove();
      cursorAanEinde(na); gewijzigd(); return;
    }
    eerste = lijnen.shift();
    if (eerste.tekst) { const lr = document.createRange(); lr.selectNodeContents(r); lr.collapse(false); const br = r.querySelector("br"); if (br && !r.textContent) br.remove(); r.appendChild(document.createTextNode(eerste.tekst)); }
    if (eerste.niveau >= 0 && !tekstVoorCursor(r).trim()) zetNiveauR(r, eerste.niveau);
    let na = r;
    for (const l of lijnen) { const nr = maakRegel(l.niveau, ""); nr.replaceChildren(l.tekst ? document.createTextNode(l.tekst) : h("br")); na.after(nr); na = nr; }
    // de rest van de oorspronkelijke regel plakt aan de laatste nieuwe regel
    if (naRest.textContent || naRest.querySelector(".link-stuk")) { na.append(...naRest.childNodes); }
    naRest.remove();
    cursorAanEinde(na); gewijzigd();
  });

  const voegLinkIn = (url, naam) => {
    const sel = getSelection(); if (!sel.rangeCount) { vak.focus(); cursorAanEinde(vak.lastElementChild); }
    const rg = getSelection().getRangeAt(0); rg.deleteContents();
    const stuk = linkStuk(url, naam || linkLabel(url)), spatie = document.createTextNode(" ");
    rg.insertNode(spatie); rg.insertNode(stuk);
    const na = document.createRange(); na.setStartAfter(spatie); na.collapse(true); sel.removeAllRanges(); sel.addRange(na);
    gewijzigd();
  };

  // Opmaakknoppen: niet op Inl/Kern/Slot
  const opmaak = (cmd) => {
    vak.focus();
    if (gekozenRegels().every(r => r.classList.contains("fase"))) { toast("Inl, Kern en Slot hebben een vaste opmaak"); return; }
    document.execCommand(cmd, false, null);
    gewijzigd(); werkStaat();
  };
  const opsomming = () => {
    vak.focus();
    const rs = gekozenRegels().filter(r => !r.classList.contains("fase"));
    if (!rs.length) { toast("Inl, Kern en Slot hebben een vaste opmaak"); return; }
    const alleOpsomming = rs.every(r => r.dataset.niveau != null);
    rs.forEach(r => zetNiveauR(r, alleOpsomming ? -1 : Math.max(0, Number(r.dataset.niveau || 0))));
    gewijzigd(); werkStaat();
  };
  const knop = (inhoud, label, actie) => h("button", { type: "button", class: "knop klein secundair opmaakknop", title: label, "aria-label": label, "aria-pressed": "false",
    onmousedown: (e) => e.preventDefault(), onclick: actie }, inhoud);
  const kB = knop(h("b", {}, "B"), "Vetgedrukt (Ctrl+B)", () => opmaak("bold"));
  const kI = knop(h("i", {}, "I"), "Cursief (Ctrl+I)", () => opmaak("italic"));
  const kU = knop(h("u", {}, "U"), "Onderlijnd (Ctrl+U)", () => opmaak("underline"));
  const kO = knop([h("span", { class: "opsom-teken", "aria-hidden": "true" }, "•"), "Opsomming"], "Opsomming aan/uit", opsomming);
  const werkStaat = () => {
    if (!vak.contains(getSelection().anchorNode)) return;
    const vast = gekozenRegels().length > 0 && gekozenRegels().every(r => r.classList.contains("fase"));
    for (const [k, cmd] of [[kB, "bold"], [kI, "italic"], [kU, "underline"]]) {
      let aan = false; try { aan = !vast && document.queryCommandState(cmd); } catch (x) { /* niets */ }
      k.setAttribute("aria-pressed", aan ? "true" : "false"); k.disabled = vast;
    }
    kO.setAttribute("aria-pressed", gekozenRegels().length && gekozenRegels().every(r => r.dataset.niveau != null) ? "true" : "false");
    kO.disabled = vast;
  };
  document.addEventListener("selectionchange", werkStaat);
  const balk = h("div", { class: "werkbalk opmaakbalk", role: "toolbar", "aria-label": "Opmaak van " + label.toLowerCase() }, metOpmaak ? [kB, kI, kU] : [], altijdOpsomming ? [] : kO);

  Object.defineProperty(vak, "value", { get: lees, set: zet });
  vak.groei = () => {};
  vak.werkbalk = balk;
  vak.voegLinkIn = (url, naam) => { vak.focus(); const sel = getSelection(); if (!sel.rangeCount || !vak.contains(sel.anchorNode)) cursorAanEinde(vak.lastElementChild); voegLinkIn(url, naam); };
  zet(waarde);
  return vak;
}

// ---------- Bewerken nooit kwijt ----------
// Terwijl je een les bewerkt, bewaart Coffee! een kladversie op dit toestel (localStorage, gaat nergens heen).
// Herstart Coffee! onverwacht (nieuwe versie in een ander venster, de browser die een tabblad in slaap legt …),
// dan biedt Coffee! bij de volgende start aan om verder te bewerken. Opslaan of Annuleren wist de kladversie.
const KLADVERSIE = "coffee-kladversie-les";
let openBewerking = null; // { heeftWijzigingen() } zolang het bewerkvenster open staat
function kladLezen() { try { return JSON.parse(localStorage.getItem(KLADVERSIE) || "null"); } catch (e) { return null; } }
function kladWissen() { try { localStorage.removeItem(KLADVERSIE); } catch (e) { /* niets */ } }
window.addEventListener("beforeunload", (e) => { if (openBewerking && openBewerking.heeftWijzigingen()) { e.preventDefault(); e.returnValue = ""; } });
async function biedKladversieAan() {
  const k = kladLezen();
  if (!k || document.querySelector(".kladbalk")) return;
  if (Date.now() - k.tijd > 14 * 24 * 3600 * 1000) { kladWissen(); return; }
  const zoekRij = async () => {
    const week = (staat.weken || []).find(w => w.bestand.id === k.bestandId);
    if (!week) return null;
    const dagen = await dagenVan(week);
    const r = dagen[k.plaats.dagIndex] && dagen[k.plaats.dagIndex].rijen[k.plaats.rijIndex];
    if (r && r.start === k.start && r.datum && W.isoDatum(r.datum) === k.iso) return r;
    // het Doc veranderde intussen: zoek dezelfde dag en hetzelfde uur
    for (const d of dagen) for (const x of d.rijen) if (x.datum && W.isoDatum(x.datum) === k.iso && x.start === k.start && x.uur === k.uur) return x;
    return null;
  };
  const wat = (k.vak ? hoofdletter(vakVoluit(k.vak)) + ", " : "") + (k.dagTitel ? k.dagTitel.charAt(0) + k.dagTitel.slice(1).toLowerCase() + ", " : "") + (k.uur || "");
  const balk = h("div", { class: "kladbalk", role: "status" },
    ic("potlood"), h("span", {}, h("strong", {}, "Je was een les aan het bewerken"), h("span", { class: "klein" }, wat + " – niet opgeslagen")),
    h("button", { type: "button", class: "knop klein", onclick: async () => {
      const r = await zoekRij().catch(() => null);
      if (!r) { toast("Les niet gevonden", "Die week of dat lesuur staat niet meer in je agenda"); return; }
      balk.remove(); openBewerker(r, k.v);
    } }, "Verder bewerken"),
    h("button", { type: "button", class: "knop klein secundair", onclick: () => { kladWissen(); balk.remove(); } }, "Weggooien"));
  document.body.appendChild(balk);
}

function openBewerker(rij, herstel = null) {
  const origineel = B.rijNaarVelden(rij);
  const v = { ...origineel, ...(herstel || {}) };
  const melding = h("div", { class: "melding" });
  const zeg = (soort, ...inhoud) => { melding.className = "melding " + soort; melding.replaceChildren(...inhoud); };

  const vakVeld = h("input", { type: "text", list: "vakkenlijst", value: v.vak });
  let vakTimer = null;
  vakVeld.addEventListener("input", () => { v.vak = vakVeld.value; clearTimeout(vakTimer); vakTimer = setTimeout(() => { toonVorige(0); toonVorigeNotitie(); }, 400); });
  const onderwerpVeld = h("input", { type: "text", value: v.onderwerp, placeholder: "bv. VLL kern 7 dag 15: herhaling" });
  onderwerpVeld.addEventListener("input", (e) => { if (maakPijlen(onderwerpVeld, e)) return; v.onderwerp = onderwerpVeld.value; });

  // Een geplakte link wordt een knop; bij een Drive-link zoekt Coffee! de bestandsnaam op
  const plakLink = (el) => el.addEventListener("paste", async (e) => {
    const tekst = ((e.clipboardData || window.clipboardData).getData("text") || "").trim();
    if (!/^https?:\/\/\S+$/.test(tekst)) return;
    e.preventDefault();
    const naam = B.isDriveLink(tekst) ? await G.driveNaam(tekst) : null;
    voegInBijCursor(el, "[" + (naam || linkLabel(tekst)).replace(/[\[\]]/g, "") + "](" + tekst + ")");
  });
  plakLink(onderwerpVeld);
  const tekstvak = (naam, rijen, plaatshouder, lijst = true) => {
    const el = h("textarea", { rows: rijen, placeholder: plaatshouder, spellcheck: "true", class: "groeit" });
    plakLink(el);
    if (lijst) slimmeLijst(el);
    el.value = v[naam];
    groeiMee(el);
    el.addEventListener("input", (e) => {
      if (maakPijlen(el, e)) return;
      v[naam] = el.value;
      // @ typen = Drive-bestand koppelen
      const pos = el.selectionStart;
      if (e.inputType === "insertText" && e.data === "@" && (pos === 1 || /\s/.test(el.value[pos - 2] || " "))) {
        openDriveZoeker(f => voegInBijCursor(el, mdLink(f), 1));
      }
    });
    return el;
  };
  const doelenVeld = tekstvak("doelen", 2, "Ik kan …  (één doel per lijn)");
  const verloopVeld = opmaakVak({ waarde: v.verloop, plaatshouder: "Inl, Kern, Slot …",
    bijInvoer: () => { v.verloop = verloopVeld.value; },
    bijApenstaart: (kies) => openDriveZoeker(f => kies({ url: f.webViewLink, webViewLink: f.webViewLink, name: f.name })) });
  // Materiaal: zelfde soort vak als het verloop, zodat een link meteen een knopje (met naam) wordt in plaats van [naam](https://…)
  const materiaalVeld = opmaakVak({ waarde: v.materiaal, plaatshouder: "bv. werkbundel – plak een link of typ @ voor een Drive-bestand", label: "Materiaal", metOpmaak: false, altijdOpsomming: true,
    bijInvoer: () => { v.materiaal = materiaalVeld.value; },
    bijApenstaart: (kies) => openDriveZoeker(f => kies({ url: f.webViewLink, webViewLink: f.webViewLink, name: f.name })) });
  materiaalVeld.classList.add("materiaalvak");

  // ----- Extra: herinneringen (rood) en therapieën/afwezigheden (groen) -----
  // Elk één regel; ze blijven in v.herinnering en v.therapie (één per lijn), dus het terugschrijven blijft hetzelfde.
  const EXTRA = {
    herinnering: { teken: "!", klasse: "rood", naam: "Herinnering", uitleg: "rood in je agenda", plaats: "bv. toestemmingsbriefjes uitdelen" },
    therapie: { teken: "●", klasse: "groen", naam: "Therapie of afwezigheid", uitleg: "groen in je agenda", plaats: "bv. 9.55 u. therapie … / … afwezig" }
  };
  const extraItems = [];
  for (const soort of ["herinnering", "therapie"]) for (const t of (v[soort] || "").split("\n")) if (t.trim()) extraItems.push({ soort, tekst: t.trim() });
  const extraLijst = h("div", { class: "extra-lijst" });
  const schrijfExtra = () => {
    for (const soort of ["herinnering", "therapie"]) v[soort] = extraItems.filter(i => i.soort === soort && i.tekst.trim()).map(i => i.tekst.trim()).join("\n");
   
  };
  const toonExtra = (focus) => {
    const volgorde = extraItems.filter(i => i.soort === "herinnering").concat(extraItems.filter(i => i.soort === "therapie"));
    extraLijst.replaceChildren(...volgorde.map(it => {
      const e = EXTRA[it.soort];
      const veld = h("input", { type: "text", value: it.tekst, placeholder: e.plaats, "aria-label": e.naam });
      plakLink(veld);
      veld.addEventListener("input", (ev) => { if (maakPijlen(veld, ev)) return; it.tekst = veld.value; schrijfExtra(); });
      veld.addEventListener("keydown", (ev) => { if (ev.key === "Enter") ev.preventDefault(); });
      if (it === focus) setTimeout(() => veld.focus(), 0);
      return h("div", { class: "extra-rij " + e.klasse, title: e.naam + " (" + e.uitleg + ")" },
        h("span", { class: "extra-teken", "aria-hidden": "true" }, e.teken), veld,
        h("button", { type: "button", class: "knop klein secundair extra-weg", "aria-label": e.naam + " verwijderen", title: "Verwijderen",
          onclick: () => metStap((it.soort === "herinnering" ? "herinnering" : "therapie/afwezigheid") + " verwijderd", () => { extraItems.splice(extraItems.indexOf(it), 1); schrijfExtra(); toonExtra(); }) }, ic("kruis")));
    }));
  };
  const extraMenu = h("div", { class: "extra-menu", hidden: true },
    Object.entries(EXTRA).map(([soort, e]) => h("button", { type: "button", class: "extra-keuze " + e.klasse,
      onclick: () => { const it = { soort, tekst: "" }; extraItems.push(it); extraMenu.hidden = true; extraKnop.setAttribute("aria-expanded", "false"); toonExtra(it); } },
      h("span", { class: "extra-teken", "aria-hidden": "true" }, e.teken), h("span", {}, h("strong", {}, e.naam), h("span", { class: "klein" }, " (" + e.uitleg + ")")))));
  const extraKnop = h("button", { type: "button", class: "knop secundair extra-knop", "aria-expanded": "false",
    onclick: () => { extraMenu.hidden = !extraMenu.hidden; extraKnop.setAttribute("aria-expanded", extraMenu.hidden ? "false" : "true"); } },
    ic("plus"), "Extra");
  extraMenu.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); extraMenu.hidden = true; extraKnop.setAttribute("aria-expanded", "false"); extraKnop.focus(); } });
  toonExtra();

  // Notitie voor de volgende les: enkel in je gegevensbestand op Drive
  const iso = rij.datum ? W.isoDatum(rij.datum) : null;
  const notities = () => D.data().notities || [];
  const eigen = iso ? N.eigenNotitie(notities(), v.vak || rij.vak, iso, rij.start) : null;
  const notitieVeld = h("input", { type: "text", value: eigen ? eigen.tekst : "", placeholder: "bv. afgewerkt tot oef. 7" });
  const lesBegonnen = !!(rij.datum && nu().getTime() >= rij.datum.getTime() + (rij.start || 0) * 60000);
  const toonNotitieVeld = !!iso && (lesBegonnen || !!(eigen && eigen.tekst));
  notitieVeld.addEventListener("input", (e) => { maakPijlen(notitieVeld, e); });
  const bewaarNotitie = () => {
    if (!iso) return;
    const vak = v.vak.trim() || rij.vak;
    const huidig = N.eigenNotitie(notities(), vak, iso, rij.start);
    if ((huidig ? huidig.tekst : "") === notitieVeld.value.trim()) return;
    D.wijzig(g => N.zetNotitie(g, vak, iso, rij.start, notitieVeld.value));
  };
  notitieVeld.addEventListener("change", bewaarNotitie);
  const vorigeNotitieVak = h("div");
  const toonVorigeNotitie = () => {
    const n = iso ? N.vorigeNotitie(notities(), v.vak, iso, rij.start) : null;
    vorigeNotitieVak.replaceChildren(n ? notitieBlok(n) : "");
  };
  toonVorigeNotitie();

  const knop = (tekst, titel, actie) => h("button", { type: "button", class: "knop klein secundair", title: titel, onclick: actie }, tekst);

  const opslaanKnop = h("button", { class: "knop" }, "Opslaan in Google Docs");
  const annuleerKnop = h("button", { class: "knop secundair" }, "Annuleren");
  // Annuleren, klik ernaast, Esc en de terugknop: eerst vragen als er iets gewijzigd is (vraagWeggooien)
  const probeerSluiten = () => {
    const sluitNu = () => { bewaarNotitie(); venster.sluit(); };
    if (B.gewijzigdeCellen(origineel, v).length) vraagWeggooien(sluitNu); else sluitNu();
  };
  annuleerKnop.addEventListener("click", probeerSluiten);

  opslaanKnop.addEventListener("click", async () => {
    bewaarNotitie();
    const cellen = B.gewijzigdeCellen(origineel, v);
    if (!cellen.length) { venster.sluit(); toon(); return; }
    opslaanKnop.disabled = true; opslaanKnop.textContent = "Bezig met opslaan…";
    try {
      await G.schrijfLes(rij.week.bestand, rij.plaats, rij.bron.tekst, v, cellen);
      vergeetWeek(rij.week.bestand.id);
      // eerst even "✓ Opgeslagen" tonen, dan pas zacht sluiten
     
      annuleerKnop.disabled = true;
      opslaanKnop.classList.add("gelukt"); opslaanKnop.textContent = "✓ Opgeslagen";
      await new Promise(r => setTimeout(r, geenBeweging() ? 300 : 650));
      venster.sluit();
      toon();
    } catch (e) {
      opslaanKnop.disabled = false; opslaanKnop.textContent = "Opslaan in Google Docs";
      if (e instanceof G.ConflictFout) {
        zeg("fout", e.message + " Je wijzigingen zijn niet opgeslagen. Kopieer ze eventueel, en herlaad daarna. ",
          h("button", { class: "knop klein", onclick: () => { vergeetWeek(rij.week.bestand.id); venster.sluit(); toon(); } }, "Herladen"));
      } else if (e instanceof G.AanmeldFout) {
        zeg("fout", "Je aanmelding is verlopen. Verbind opnieuw en klik daarna nog eens op Opslaan. Je wijzigingen blijven staan. ",
          h("button", { class: "knop klein", onclick: async () => { try { await G.meldAan(); zeg("ok", "Verbonden. Klik nu op Opslaan."); } catch (x) { zeg("fout", x.message); } } }, "Opnieuw verbinden"));
      } else {
        zeg("fout", "Opslaan mislukt: " + (e.message || e));
      }
    }
  });

  // IDEM: inhoud van de vorige les overnemen (therapieregels van die dag niet)
  let idemBalk = null;
  if (rij.idem && rij.idemVan) {
    const wanneer = datumTekst(rij.idemVan.datum, { weekday: "short", day: "numeric", month: "short" });
    idemBalk = h("div", { class: "melding info" }, "Deze les staat op IDEM (zoals " + wanneer + "). ",
      h("button", { type: "button", class: "knop klein", onclick: () => metStap("inhoud van " + wanneer + " overgenomen", () => {
        const bv = B.rijNaarVelden(rij.idemVan.rij);
        v.onderwerp = bv.onderwerp; v.doelen = bv.doelen; v.verloop = bv.verloop;
        v.hadDoelen = true; v.hadVerloop = true;
        if (rij.materiaalIdem) v.materiaal = bv.materiaal;
        onderwerpVeld.value = v.onderwerp; doelenVeld.value = v.doelen; verloopVeld.value = v.verloop; materiaalVeld.value = v.materiaal;
        [doelenVeld, verloopVeld, materiaalVeld].forEach(x => x.groei && x.groei());
        idemBalk.hidden = true;
      }) }, "↺ Inhoud van " + wanneer + " overnemen"));
  }

  // ----- Rechterkolom (lade): vorige les van hetzelfde vak | zoeken -----
  const vorigePaneel = h("div", { class: "vorige-paneel" });
  const tabVorige = h("button", { type: "button", class: "paneel-tab actief" }, "Vorige les");
  const tabZoeken = h("button", { type: "button", class: "paneel-tab", title: "Zoek in lessen die je al gaf om ze over te nemen" }, ic("zoeken"), "Zoeken");
  const zoekPaneel = h("div", { class: "vorige-paneel zoek-paneel" });
  const toonPaneel = (welk) => {
    tabVorige.classList.toggle("actief", welk === "vorige"); tabZoeken.classList.toggle("actief", welk === "zoeken");
    vorigePaneel.classList.toggle("verborgen", welk !== "vorige"); zoekPaneel.classList.toggle("verborgen", welk !== "zoeken");
    if (welk === "zoeken") setTimeout(() => zoekVeld.focus(), 0);
  };
  // op een smal scherm blijven de tabbladen zichtbaar als de lade dicht is: een klik schuift hem dan open
  tabVorige.addEventListener("click", () => { if (paneelDicht()) zetPaneel(false); toonPaneel("vorige"); });
  tabZoeken.addEventListener("click", () => { if (paneelDicht()) zetPaneel(false); toonPaneel("zoeken"); });
  // Het paneel schuift als een lade open en dicht; dicht = het formulier krijgt de volle breedte (onthouden per toestel)
  const paneelDicht = () => !!staat.inst.bewerkPaneelDicht;
  const ladeKnop = h("button", { type: "button", class: "lade-knop", "aria-controls": "bewerk-paneel" });
  const zetPaneel = (dicht) => {
    staat.inst.bewerkPaneelDicht = dicht; bewaarInstellingen();
    rechts.classList.toggle("dicht", dicht); bewerker.classList.toggle("paneel-dicht", dicht);
    ladeKnop.setAttribute("aria-expanded", dicht ? "false" : "true");
    ladeKnop.title = dicht ? "Vorige les en zoeken tonen" : "Vorige les en zoeken verbergen (meer plaats om te schrijven)";
    ladeKnop.setAttribute("aria-label", ladeKnop.title);
    ladeKnop.replaceChildren(h("span", { class: "lade-pijl", "aria-hidden": "true" }));
  };
  ladeKnop.addEventListener("click", () => zetPaneel(!paneelDicht()));
  // dicht: twee aparte strookjes; een klik schuift de lade open op dat tabblad
  const strook = (welk, tekst) => h("button", { type: "button", class: "lade-strook", title: tekst + " tonen",
    onclick: () => { zetPaneel(false); toonPaneel(welk); } }, h("span", {}, tekst));
  const ladeStroken = h("div", { class: "lade-stroken" }, strook("vorige", "Vorige les"), strook("zoeken", "Les zoeken"));
  const rechts = h("div", { class: "rechts", id: "bewerk-paneel" },
    h("div", { class: "paneel-tabs", role: "tablist" }, ladeKnop, tabVorige, tabZoeken), ladeStroken,
    h("div", { class: "paneel-inhoud" }, vorigePaneel, zoekPaneel));

  const zetVeld = (naam, waarde, veld) => { v[naam] = waarde; veld.value = waarde; if (veld.groei) veld.groei(); };
  // Ongedaan maken in het bewerkvenster: knoppen als "Doelen overnemen", IDEM of een extra regel wissen vervangen
  // de inhoud in één keer (daar kan de browser zelf niet op terug). Coffee! onthoudt daarom per knopdruk hoe het
  // venster ervoor en erna stond. Ctrl+Z (ook in een tekstvak) draait zo'n stap terug zolang je er nadien niets meer
  // aan veranderde; anders doet Ctrl+Z gewoon wat het altijd doet (je typwerk terugdraaien). Ctrl+Y doet opnieuw.
  const lesStappen = { terug: [], vooruit: [] };
  const VELDNAMEN = ["vak", "onderwerp", "doelen", "verloop", "materiaal", "herinnering", "therapie"];
  const foto = () => ({ velden: Object.fromEntries(VELDNAMEN.map(n => [n, v[n] || ""])), hadDoelen: v.hadDoelen, hadVerloop: v.hadVerloop,
    extra: extraItems.map(i => ({ ...i })), idem: !!(idemBalk && !idemBalk.hidden) });
  const zelfdeFoto = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const zetFoto = (f) => {
    const vakAnders = f.velden.vak !== v.vak;
    Object.assign(v, f.velden); v.hadDoelen = f.hadDoelen; v.hadVerloop = f.hadVerloop;
    vakVeld.value = v.vak; onderwerpVeld.value = v.onderwerp;
    for (const [veld, n] of [[doelenVeld, "doelen"], [verloopVeld, "verloop"], [materiaalVeld, "materiaal"]]) { veld.value = v[n]; if (veld.groei) veld.groei(); }
    extraItems.splice(0, extraItems.length, ...f.extra.map(i => ({ ...i }))); toonExtra();
    if (idemBalk) idemBalk.hidden = !f.idem;
    if (vakAnders) { toonVorige(0); toonVorigeNotitie(); }
  };
  // Voer een knopactie uit en onthoud ze als één stap
  const metStap = (label, doe) => {
    const voor = foto();
    doe();
    const na = foto();
    if (zelfdeFoto(voor, na)) return;
    lesStappen.terug.push({ label, voor, na }); lesStappen.vooruit = [];
    if (lesStappen.terug.length > 30) lesStappen.terug.shift();
    // geen melding bij overnemen of invullen (keuze Joppe); enkel bij iets verwijderen, met "Ongedaan maken"
    if (/verwijderd$/.test(label)) toast(hoofdletter(label), null, 0, { tekst: "Ongedaan maken", icoon: "ongedaan", doe: lesTerug });
  };
  const lesTerug = () => {
    const s = lesStappen.terug[lesStappen.terug.length - 1];
    if (!s || !zelfdeFoto(foto(), s.na)) return false;
    lesStappen.terug.pop(); lesStappen.vooruit.push(s); zetFoto(s.voor);
    toast("Ongedaan: " + s.label);   // klein meldingetje (keuze Joppe); Ctrl+Y doet opnieuw
    return true;
  };
  const lesOpnieuw = () => {
    const s = lesStappen.vooruit[lesStappen.vooruit.length - 1];
    if (!s || !zelfdeFoto(foto(), s.voor)) return false;
    lesStappen.vooruit.pop(); lesStappen.terug.push(s); zetFoto(s.na);
    toast("Opnieuw: " + s.label);
    return true;
  };
  // Knoppen om (delen van) een andere les over te nemen in deze les
  const overneemKnoppen = (bv, extra = {}) => {
    const alles = () => metStap("alles overgenomen", () => {
      if (!v.vak.trim() && bv.vak) { v.vak = bv.vak; vakVeld.value = bv.vak; toonVorige(0); toonVorigeNotitie(); }
      if (bv.onderwerp) zetVeld("onderwerp", bv.onderwerp, onderwerpVeld);
      if (bv.doelen) { v.hadDoelen = true; zetVeld("doelen", bv.doelen, doelenVeld); }
      if (bv.verloop) { v.hadVerloop = true; zetVeld("verloop", bv.verloop, verloopVeld); }
      if (bv.materiaal) zetVeld("materiaal", bv.materiaal, materiaalVeld);
    });
    const neem = (label, doe) => () => metStap(label, doe);
    return h("div", { class: "overnemen" },
      extra.volgende ? h("button", { type: "button", class: "knop klein", title: "Als lesonderwerp invullen", onclick: neem("lesonderwerp ingevuld", () => zetVeld("onderwerp", extra.volgende, onderwerpVeld)) }, "↪ " + extra.volgende) : null,
      extra.alles ? h("button", { type: "button", class: "knop klein", onclick: alles }, "Alles overnemen") : null,
      extra.alles && bv.onderwerp ? h("button", { type: "button", class: "knop klein secundair", onclick: neem("onderwerp overgenomen", () => zetVeld("onderwerp", bv.onderwerp, onderwerpVeld)) }, "Onderwerp overnemen") : null,
      bv.doelen ? h("button", { type: "button", class: "knop klein secundair", onclick: neem("doelen overgenomen", () => { v.hadDoelen = true; zetVeld("doelen", bv.doelen, doelenVeld); }) }, "Doelen overnemen") : null,
      bv.verloop ? h("button", { type: "button", class: "knop klein secundair", onclick: neem("verloop overgenomen", () => { v.hadVerloop = true; zetVeld("verloop", bv.verloop, verloopVeld); }) }, "Verloop overnemen") : null,
      bv.materiaal ? h("button", { type: "button", class: "knop klein secundair", onclick: neem("materiaal overgenomen", () => zetVeld("materiaal", bv.materiaal, materiaalVeld)) }, "Materiaal overnemen") : null);
  };

  // ----- Zoeken in alle lessen (ook de extra mappen) om over te nemen -----
  const zoekVeld = h("input", { type: "search", class: "lessen-zoek", placeholder: "Zoek een les die je al gaf, bv. breuken, kern 7…", "aria-label": "Zoek in lessen die je al gaf" });
  const zoekStatus = h("p", { class: "klein lessen-status", role: "status" });
  const zoekLijst = h("div", { class: "lessen-resultaten" });
  const zoekDetail = h("div", { class: "zoek-detail", hidden: true });
  zoekPaneel.append(zoekVeld, zoekStatus, zoekLijst, zoekDetail);
  let zoekTimer, zoekTeller = 0, zoekToon = 20;
  const toonDetail = (l) => {
    const t = weergaveRij(l.rij);
    const bv = B.rijNaarVelden(t);
    const wanneer = datumTekst(l.datum, { weekday: "long", day: "numeric", month: "long", year: ander(l.datum) ? "numeric" : undefined }) + ", " + W.tijdTekst(l.rij.start);
    zoekDetail.replaceChildren(
      h("div", { class: "vorige-nav" },
        h("button", { type: "button", class: "knop klein secundair", onclick: () => { zoekDetail.hidden = true; zoekLijst.hidden = false; zoekStatus.hidden = false; zoekVeld.hidden = false; zoekVeld.focus(); } }, "← Resultaten"),
        h("div", { class: "vorige-wanneer" }, h("strong", {}, hoofdletter(vakVoluit(l.rij.vak)) || "Les"), h("div", { class: "klein" }, wanneer),
          l.week && l.week.extra ? h("div", { class: "klein" }, ic("map"), l.week.extra) : null)),
      overneemKnoppen(bv, { alles: true }),
      lesKaart(t, { voorbeeld: true }));
    zoekLijst.hidden = true; zoekStatus.hidden = true; zoekVeld.hidden = true; zoekDetail.hidden = false;
  };
  const zoekHier = async () => {
    const termen = L.zoektermen(zoekVeld.value);
    if (!termen.length) {
      zoekLijst.replaceChildren(); zoekStatus.textContent = zoekMappen().length
        ? "Zoekt in al je lessen van dit schooljaar en in je extra mappen. Klik een les aan om ze over te nemen."
        : "Zoekt in al je lessen van dit schooljaar. Lessen van vroeger? Voeg hun map toe bij Instellingen → Extra lessenmappen.";
      return;
    }
    const mijn = ++zoekTeller;
    if (nogTeLaden()) zoekStatus.textContent = "Weken laden…";
    let treffers;
    try { treffers = await zoekLessen(termen, (k, n) => { if (mijn === zoekTeller) zoekStatus.textContent = "Weken laden… " + k + "/" + n; }); }
    catch (e) { if (mijn === zoekTeller) zoekStatus.textContent = "Zoeken lukte niet. Probeer het opnieuw."; return; }
    if (mijn !== zoekTeller) return;
    treffers = treffers.filter(l => l.rij !== rij && (weergaveRij(l.rij).onderwerp || "").trim());
    zoekStatus.textContent = treffers.length ? treffers.length + (treffers.length === 1 ? " les" : " lessen") + " in " + zoekBereik() : "Niets gevonden in " + zoekBereik() + ".";
    zoekLijst.replaceChildren(...treffers.slice(0, zoekToon).map(l => zoekResultaat(l, termen, toonDetail)), treffers.length > zoekToon ? h("button", { type: "button", class: "knop klein secundair", onclick: () => { zoekToon += 20; zoekHier(); } }, "Meer tonen (" + (treffers.length - zoekToon) + ")") : "");
  };
  zoekVeld.addEventListener("input", () => { clearTimeout(zoekTimer); zoekToon = 20; zoekTimer = setTimeout(zoekHier, 200); });
  zoekVeld.addEventListener("keydown", (e) => {
    if (e.key === "Enter") e.preventDefault();
    if (e.key === "Escape" && zoekVeld.value) { e.preventDefault(); e.stopPropagation(); zoekVeld.value = ""; zoekHier(); }
  });
  zoekHier();
  toonPaneel("vorige");
  let eerdereLessen = null;
  async function toonVorige(index) {
    vorigePaneel.replaceChildren(h("p", { class: "laden" }, "Vorige lessen zoeken…"));
    try {
      if (!eerdereLessen) {
        const alle = await lessenUit(wekenRond(rij.week, 6));
        for (const l of alle) if (l.rij.idem && !l.rij.idemVan) { const x = W.vorigeLes(alle, l); if (x) l.rij.idemVan = x; }
        const grens = (rij.datum ? rij.datum.getTime() : Date.now()) + (rij.start || 0) * 60000;
        eerdereLessen = alle.filter(l => l.datum.getTime() + (l.rij.start || 0) * 60000 < grens);
      }
    } catch (e) { vorigePaneel.replaceChildren(h("p", { class: "klein" }, "Vorige lessen konden niet geladen worden.")); return; }
    const vak = W.vakSleutel(v.vak);
    const lijst = vak ? eerdereLessen.filter(l => W.vakSleutel(l.rij.vak) === vak && (weergaveRij(l.rij).onderwerp || "").trim()).reverse() : [];
    if (!vak) { vorigePaneel.replaceChildren(h("p", { class: "klein" }, "Vul een vak in om de vorige les te zien.")); return; }
    if (!lijst.length) { vorigePaneel.replaceChildren(h("p", { class: "klein" }, "Geen eerdere les " + vakVoluit(v.vak) + " gevonden in de laatste zes weken.")); return; }
    index = Math.max(0, Math.min(index, lijst.length - 1));
    const l = lijst[index];
    const toon = weergaveRij(l.rij);
    const bv = B.rijNaarVelden(toon);
    const volgende = index === 0 ? W.volgendeInReeks(toon.onderwerp) : null;
    const wanneer = datumTekst(l.datum, { weekday: "long", day: "numeric", month: "long" }) + ", " + W.tijdTekst(l.rij.start);
    vorigePaneel.replaceChildren(
      h("div", { class: "vorige-nav" },
        h("button", { type: "button", class: "knop klein secundair", disabled: index >= lijst.length - 1, onclick: () => toonVorige(index + 1), "aria-label": "Eerdere les" }, "← Eerder"),
        h("div", { class: "vorige-wanneer" }, h("strong", {}, index === 0 ? "Vorige les " + vakVoluit(v.vak) : (index + 1) + " lessen terug"), h("div", { class: "klein" }, wanneer)),
        h("button", { type: "button", class: "knop klein secundair", disabled: index === 0, onclick: () => toonVorige(index - 1), "aria-label": "Latere les" }, "Later →")),
      overneemKnoppen(bv, { volgende }),
      lesKaart(toon, { voorbeeld: true }));
  }
  toonVorige(0);

  const datumTekstDag = rij.dagTitel ? rij.dagTitel.charAt(0) + rij.dagTitel.slice(1).toLowerCase() : "";
  const formulier = h("div", { class: "formulier" },
    h("div", { class: "rij-velden" },
      h("div", { class: "veld smal" }, h("label", {}, "Vak"), vakVeld,
        h("datalist", { id: "vakkenlijst" }, VAKKEN.map(x => h("option", { value: x })))),
      h("div", { class: "veld" }, h("label", {}, "Lesonderwerp"), onderwerpVeld)),
    vorigeNotitieVak,
    h("div", { class: "veld" }, h("label", {}, "Doelen"), doelenVeld),
    h("div", { class: "veld" }, h("label", { onclick: () => verloopVeld.focus() }, "Verloop"), verloopVeld.werkbalk, verloopVeld),
    h("div", { class: "veld" }, h("label", { onclick: () => materiaalVeld.focus() }, "Materiaal"),
      h("div", { class: "werkbalk" }, materiaalVeld.werkbalk,
        knop([ic("paperclip"), "Drive"], "Drive-bestand koppelen (of typ @)", () => openDriveZoeker(f => materiaalVeld.voegLinkIn(f.webViewLink, f.name)))),
      materiaalVeld),
    h("div", { class: "veld extra-veld" }, h("div", { class: "extra-kop" }, extraKnop,
        h("span", { class: "klein" }, "Herinneringen en therapieën (onderaan in je agenda)")), extraMenu, extraLijst),
    toonNotitieVeld ? h("div", { class: "veld" }, h("label", {}, ic("notitie"), "Notitie voor de volgende les ", h("span", { class: "klein" }, "(enkel in Coffee!)")), notitieVeld) : null,
    h("p", { class: "klein" }, "Tip: typ - en een spatie voor een opsomming, Tab om in te springen, Ctrl+B / I / U voor vet, cursief en onderlijnd, @ om een Drive-bestand te koppelen, --> voor →.")
  );

  const bewerker = h("div", { class: "bewerker" }, formulier, rechts);
  zetPaneel(paneelDicht());
  const venster = sluitbaarVenster([
    h("header", { class: "venster-kop" },
      h("div", {}, h("h2", {}, "Lesuur bewerken"), h("div", { class: "klein" }, datumTekstDag + ", " + rij.uur)),
      h("div", { class: "knoppen" }, annuleerKnop, opslaanKnop)),
    melding, idemBalk,
    bewerker
  ]);
  venster.element.terug = probeerSluiten; // terugknop: zelfde als Annuleren (vraagt eerst of je wijzigingen mag weggooien)
  // Ctrl+Z / Ctrl+Y in dit venster: eerst de stappen van de knoppen hierboven (lesTerug/lesOpnieuw), anders je typwerk.
  // Buiten een tekstvak maakt Ctrl+Z hier nooit iets in de rest van Coffee! ongedaan (dat zou je achter het venster niet zien).
  venster.element.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k !== "z" && k !== "y") return;
    const gelukt = (k === "y" || e.shiftKey) ? lesOpnieuw() : lesTerug();
    if (gelukt || !isTypVak(e.target)) { e.preventDefault(); e.stopPropagation(); }
  });

  // Kladversie op dit toestel bijhouden zolang het venster open staat (zie KLADVERSIE)
  let laatsteKlad = "";
  const bewaarKlad = () => {
    if (!venster.element.isConnected) return;
    if (!B.gewijzigdeCellen(origineel, v).length) { if (laatsteKlad) { kladWissen(); laatsteKlad = ""; } return; }
    const tekst = JSON.stringify(v);
    if (tekst === laatsteKlad) return;
    laatsteKlad = tekst;
    try {
      localStorage.setItem(KLADVERSIE, JSON.stringify({ tijd: Date.now(), bestandId: rij.week.bestand.id, plaats: rij.plaats,
        iso: rij.datum ? W.isoDatum(rij.datum) : null, start: rij.start, uur: rij.uur, dagTitel: rij.dagTitel, vak: v.vak || rij.vak, v }));
    } catch (e) { /* vol: dan zonder kladversie */ }
  };
  const kladTimer = setInterval(() => { if (!venster.element.isConnected) { clearInterval(kladTimer); if (openBewerking === bewerking) openBewerking = null; return; } bewaarKlad(); }, 1000);
  const bewerking = { heeftWijzigingen: () => venster.element.isConnected && B.gewijzigdeCellen(origineel, v).length > 0 };
  openBewerking = bewerking;
  document.addEventListener("visibilitychange", bewaarKlad);
  const sluitVenster = venster.sluit;
  venster.sluit = () => { sluitVenster(); clearInterval(kladTimer); document.removeEventListener("visibilitychange", bewaarKlad); if (openBewerking === bewerking) openBewerking = null; kladWissen(); };
  if (herstel) setTimeout(() => toast("Je kladversie staat terug", "Klik op Opslaan om ze in je Google Doc te zetten"), 300);
 
  setTimeout(() => onderwerpVeld.focus(), 0);
}

// ---------- Probleem melden (driehoekje rechtsonder) ----------
// Coffee! stuurt zelf niets door (privacy). Je schrijft wat er misliep, Coffee! zet er technische gegevens bij
// (scherm, thema, versie, toestel, foutmeldingen; geen namen of inhoud) en je kopieert het naar je chat met Claude.
// De melding wordt ook bewaard in je gegevensbestand (instellingen: { id: "melding-…", soort: "melding", tijd, tekst, opgelost? }),
// zodat je ze later op een ander toestel kan kopiëren (Instellingen → Gemelde problemen).
const FOUTEN = [];
const bewaarFout = (tekst) => { FOUTEN.push({ tijd: new Date(), tekst: String(tekst).slice(0, 300) }); if (FOUTEN.length > 8) FOUTEN.shift(); };
window.addEventListener("error", (e) => bewaarFout((e.message || "fout") + (e.filename ? " (" + e.filename.split("/").pop() + ":" + e.lineno + ")" : "")));
window.addEventListener("unhandledrejection", (e) => bewaarFout("Onafgehandeld: " + ((e.reason && (e.reason.message || e.reason)) || "onbekend")));
const SCHERMNAMEN = { nu: "Nu", week: "Week", todo: "To-do", huiswerk: "Huiswerk", stempels: "Stempelkaart", evaluatie: "Evaluatie", doelen: "Doelen", gwp: "GWP", instellingen: "Instellingen" };
async function technischeGegevens() {
  let versie = "?";
  try { const t = await (await fetch("sw.js", { cache: "no-store" })).text(); versie = (t.match(/VERSIE = "([^"]+)"/) || [])[1] || "?"; } catch (e) { /* offline */ }
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "andere browser";
  const os = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ? "iOS/iPadOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux" : "ander systeem";
  const scherm = SCHERMNAMEN[staat.weergave] || staat.weergave;
  const week = staat.weergave === "week" && staat.weekIndex != null && staat.weken[staat.weekIndex] ? " (week van " + datumTekst(staat.weken[staat.weekIndex].maandag, { day: "numeric", month: "long" }) + ")" : "";
  const venster = document.querySelector(".venster:last-of-type h2");
  return [
    "Versie: " + versie,
    "Scherm: " + scherm + week + (venster ? " – venster \u201c" + venster.textContent.trim().slice(0, 40) + "\u201d" : ""),
    "Thema: " + ((THEMA_INFO[staat.inst.thema] || THEMA_INFO.auto)[2]) + (matchMedia("(prefers-color-scheme: dark)").matches ? " (toestel in donkere stand)" : ""),
    "Toestel: " + os + ", " + browser + ", " + window.innerWidth + "×" + window.innerHeight + (isGeinstalleerd() ? ", als app" : ", in de browser"),
    "Verbinding met Google: " + (staat.slaapt ? "sluimerstand (bewaarde agenda)" : G.isAangemeld() ? "verbonden" : "niet verbonden") + (navigator.onLine ? "" : ", geen internet"),
    staat.testtijd ? "Testtijd: " + staat.testtijd.toLocaleString("nl-BE") : null,
    FOUTEN.length ? "Foutmeldingen in Coffee!:\n" + FOUTEN.map(f => "- " + f.tijd.toLocaleTimeString("nl-BE") + " " + f.tekst).join("\n") : "Foutmeldingen in Coffee!: geen"
  ].filter(Boolean).join("\n");
}
const meldingen = () => (D.data().instellingen || []).filter(i => i.soort === "melding" && !i.verwijderd && !i.opgelost).sort((a, b) => b.tijd - a.tijd);
async function kopieerTekst(tekst) {
  try { await navigator.clipboard.writeText(tekst); return true; }
  catch (e) {
    const vak = h("textarea", { style: "position:fixed;opacity:0" }, tekst); document.body.appendChild(vak); vak.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch (x) { ok = false; }
    vak.remove(); return ok;
  }
}
function meldKnop() {
  return h("button", { type: "button", class: "meld-knop", title: "Probleem melden", "aria-label": "Probleem melden", onclick: openMelden });
}
async function openMelden() {
  if (document.querySelector(".melden-venster")) return;
  const tech = await technischeGegevens();
  const veld = h("textarea", { rows: 4, class: "groeit", placeholder: "Wat deed je, en wat ging er mis? Bv. \u201cIk klikte op Opslaan bij een les en kreeg een foutmelding.\u201d", "aria-label": "Wat ging er mis?" });
  groeiMee(veld);
  const melding = h("div", { class: "melding" });
  const tekstVoorClaude = () => "Probleemmelding Coffee!\nWanneer: " + new Date().toLocaleString("nl-BE", { dateStyle: "long", timeStyle: "short" }) +
    "\n\nWat ging er mis:\n" + veld.value.trim() + "\n\nTechnische gegevens:\n" + tech;
  const bewaar = () => {
    const id = "melding-" + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36));
    const tekst = tekstVoorClaude();
    D.wijzig(g => { g.instellingen = g.instellingen || []; g.instellingen.push({ id, soort: "melding", tijd: Date.now(), tekst, gewijzigd: Date.now() }); });
    return tekst;
  };
  const leeg = () => { if (veld.value.trim()) return false; melding.className = "melding fout"; melding.textContent = "Schrijf eerst kort wat er misliep."; veld.focus(); return true; };
  const venster = sluitbaarVenster([
    h("h2", {}, h("span", { class: "meld-teken", "aria-hidden": "true" }), "Probleem melden"),
    h("p", { class: "klein" }, "Beschrijf wat er misliep. Coffee! stuurt zelf niets door: met \u201cKopiëren voor Claude\u201d zet je de melding op je klembord en plak je ze in je chat met Claude."),
    veld,
    h("details", { class: "meld-details" }, h("summary", {}, "Wat Coffee! erbij zet"), h("pre", {}, tech)),
    h("p", { class: "klein" }, "Kijk even na dat er geen namen van leerlingen in je beschrijving staan."),
    melding,
    h("div", { class: "knoppen" },
      h("button", { class: "knop", onclick: async () => {
        if (leeg()) return;
        const tekst = bewaar();
        const ok = await kopieerTekst(tekst);
        venster.sluit();
        toast(ok ? "Gekopieerd" : "Bewaard", ok ? "Plak het nu in je chat met Claude" : "Kopieer het later via Instellingen → Gemelde problemen");
      } }, ic("klembord"), "Kopiëren voor Claude"),
      h("button", { class: "knop secundair", onclick: () => { if (leeg()) return; bewaar(); venster.sluit(); toast("Bewaard", "Later kopiëren via Instellingen → Gemelde problemen"); } }, "Bewaren voor later"),
      h("button", { class: "knop secundair", onclick: () => venster.sluit() }, "Annuleren"))
  ], { klein: true, bewaren: true });
  venster.element.classList.add("melden-venster");
  setTimeout(() => veld.focus(), 0);
}
function meldingenKaart() {
  const kaart = h("section", { class: "kaart" });
  const teken = () => {
    const lijst = meldingen();
    kaart.replaceChildren(...[
      h("h3", {}, "Gemelde problemen"),
      h("p", { class: "klein" }, lijst.length ? "Meldingen die je met het driehoekje rechtsonder maakte. Kopieer ze naar je chat met Claude; klik op \u201cOpgelost\u201d als het in orde is."
        : "Nog niets gemeld. Loopt er iets mis? Klik op het driehoekje rechtsonder."),
      lijst.length ? h("ul", { class: "zoekmappen" }, lijst.map(m => h("li", {},
        h("span", {}, h("strong", {}, new Date(m.tijd).toLocaleString("nl-BE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })), " ",
          ((m.tekst.split("Wat ging er mis:\n")[1] || "").split("\n")[0] || "").slice(0, 80)),
        h("span", { class: "knoppen" },
          h("button", { class: "knop klein secundair", onclick: async () => toast(await kopieerTekst(m.tekst) ? "Gekopieerd" : "Kopiëren lukte niet", "Plak het in je chat met Claude") }, ic("klembord"), "Kopiëren"),
          h("button", { class: "knop klein secundair", onclick: () => { D.wijzig(g => { const x = g.instellingen.find(i => i.id === m.id); if (x) { x.opgelost = true; x.gewijzigd = Date.now(); } }); teken(); } }, ic("vink"), "Opgelost"))))) : null,
      lijst.length > 1 ? h("button", { class: "knop secundair", onclick: async () => toast(await kopieerTekst(lijst.map(m => m.tekst).join("\n\n---\n\n")) ? "Alles gekopieerd" : "Kopiëren lukte niet", lijst.length + " meldingen") }, ic("klembord"), "Alles kopiëren") : null].filter(Boolean));
  };
  teken();
  return kaart;
}

// ---------- Instellingen: extra lessenmappen ----------
// Poetsen: één permanentie-uur, om de (school)week. Bewaard per toestel, zoals het zwemritme.
function poetsKaart(zeg) {
  const inst = staat.inst;
  const p = inst.poets || null;
  const uurKeuze = h("select", { "aria-label": "Uur waarin de poetsvrouw komt" }, h("option", { value: "" }, "Bezig met je permanentie-uren en vrije uren te zoeken…"));
  const beginVeld = h("input", { type: "date", value: (p && p.begin) || "", "aria-label": "Een dag in een week waarin de poetsvrouw komt" });
  const sleutel = (dag, start) => dag + "|" + start;
  (async () => {
    // de permanentie-uren en vrije uren (LO) uit de week van vandaag (of de dichtstbijzijnde week met een document)
    const docs = (staat.docWeken || []).filter(w => w.dag == null);
    const n = nu().getTime();
    const weken = [...docs].sort((a, b) => Math.abs(a.maandag - n) - Math.abs(b.maandag - n)).slice(0, 3);
    const uren = new Map();
    for (const w of weken) {
      let dagen = [];
      try { dagen = await dagenVan(w); } catch (e) { continue; }
      for (const d of dagen) {
        if (d.weekdag == null || d.weekdag < 0 || d.weekdag > 4) continue;
        for (const r of d.rijen) if ((r.soort === "perm" || r.soort === "vrij") && r.start != null && !uren.has(sleutel(d.weekdag, r.start)))
          uren.set(sleutel(d.weekdag, r.start), { dag: d.weekdag, start: r.start, tekst: WEEKDAGNAMEN[d.weekdag].toLowerCase() + " " + W.tijdTekst(r.start) + (r.soort === "vrij" ? " (LO, vrij)" : r.halfP ? " (½ P)" : " (P)") });
      }
      if (uren.size) break;
    }
    if (p && !uren.has(sleutel(p.dag, p.start)))
      uren.set(sleutel(p.dag, p.start), { dag: p.dag, start: p.start, tekst: WEEKDAGNAMEN[p.dag].toLowerCase() + " " + W.tijdTekst(p.start) });
    const lijst = [...uren.values()].sort((a, b) => a.dag - b.dag || a.start - b.start);
    uurKeuze.replaceChildren(h("option", { value: "" }, lijst.length ? "Geen poetsvrouw" : "Geen permanentie-uren of vrije uren gevonden"),
      ...lijst.map(u => h("option", { value: sleutel(u.dag, u.start) }, u.tekst)));
    if (p) uurKeuze.value = sleutel(p.dag, p.start);
  })();
  return h("section", { class: "kaart" },
    h("h3", {}, "Poetsvrouw"),
    h("p", { class: "klein" }, "Kies het permanentie-uur of vrije uur (LO) waarin de poetsvrouw komt, en een dag in een week waarin ze komt. Coffee! wisselt vanaf dan elke schoolweek af; vakantieweken tellen niet mee. " +
      "In een poetsweek staat er een bezempje bij dat uur, zodat je weet dat alles op voorhand proper en opgeruimd moet zijn."),
    h("label", {}, "Uur"), uurKeuze,
    h("label", {}, "Een dag in een week waarin de poetsvrouw komt"), beginVeld,
    h("button", { class: "knop", onclick: () => {
      if (!uurKeuze.value) { delete inst.poets; bewaarInstellingen(); return zeg("ok", "Poetsvrouw uitgezet."); }
      if (!beginVeld.value) return zeg("fout", "Kies ook een dag in een week waarin de poetsvrouw komt.");
      const [dag, start] = uurKeuze.value.split("|").map(Number);
      inst.poets = { dag, start, begin: beginVeld.value }; bewaarInstellingen(); zeg("ok", "Poetsritme opgeslagen.");
    } }, "Opslaan"));
}

function zoekMappenKaart() {
  const kaart = h("section", { class: "kaart" });
  // meldingen in de kaart zelf (de melding bovenaan de pagina valt buiten beeld als je naar beneden gescrold bent)
  const melding = h("div", { class: "melding", role: "status", "aria-live": "polite" });
  const zeg = (soort, tekst) => { melding.className = "melding " + soort; melding.textContent = tekst; };
  const huidigJaar = W.schooljaarVan(nu());
  const teken = () => {
    const mappen = zoekMappen();
    const padVeld = h("input", { type: "text", placeholder: "bv. Schoolnaam / SCHOOLJAAR 25 - 26 / AGENDA / MIJN MAP", "aria-label": "Pad van de extra map" });
    const jaren = [];
    for (let j = huidigJaar; j >= huidigJaar - 10; j--) jaren.push(j);
    const jaarVeld = h("select", { "aria-label": "Schooljaar van deze map" }, jaren.map(j => h("option", { value: String(j) }, schooljaarTekst(j))));
    jaarVeld.value = String(huidigJaar - 1);
    let zelfGekozen = false;
    jaarVeld.addEventListener("change", () => { zelfGekozen = true; });
    padVeld.addEventListener("input", () => { const j = W.schooljaarUitPad(padVeld.value); if (j && !zelfGekozen && jaren.includes(j)) jaarVeld.value = String(j); });
    const voegToe = async () => {
      if (!padVeld.value.trim()) return zeg("fout", "Typ het pad van de map.");
      zeg("info", "Bezig met zoeken…");
      try {
        const map = await G.zoekPad(padVeld.value);
        if (staat.inst.map && map.id === staat.inst.map.id) return zeg("fout", "Dat is je agendamap van dit jaar; die wordt al doorzocht.");
        if (zoekMappen().some(m => m.id === map.id)) return zeg("fout", "Deze map staat al in de lijst.");
        const jaar = Number(jaarVeld.value);
        const weken = (await G.agendaBestandenDiep(map.id)).filter(b => W.weekUitNaamInSchooljaar(b.name, jaar) || W.dagUitNaamInSchooljaar(b.name, jaar));
        zetZoekMappen(zoekMappen().concat([{ id: map.id, pad: map.pad, schooljaar: jaar }]));
        zeg("ok", "Toegevoegd: " + map.pad + " (" + weken.length + (weken.length === 1 ? " agendadocument" : " agendadocumenten") + ", schooljaar " + schooljaarTekst(jaar) + ")." +
          (weken.length ? "" : " Er staat geen document “Week 17 november” of “1 september” in deze map of de mappen eronder."));
        teken();
      } catch (e) { zeg("fout", e.message); }
    };
    padVeld.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); voegToe(); } });
    kaart.replaceChildren(
      h("h3", {}, "Extra lessenmappen (zoeken)"),
      melding,
      h("p", { class: "klein" }, "Mappen met lesvoorbereidingen van vroeger, bv. je agendamap van vorig schooljaar. Coffee! zoekt er ook in (het vergrootglas in Week en bij het voorbereiden van een les), maar gebruikt ze niet voor Nu, je weekoverzicht of de to-do's. Je kunt er niets in wijzigen. Bewaard in je gegevensbestand op Drive."),
      mappen.length ? h("ul", { class: "zoekmappen" }, mappen.map(m => h("li", {},
        h("span", {}, h("strong", {}, m.pad), h("span", { class: "klein" }, " · schooljaar " + schooljaarTekst(m.schooljaar))),
        h("span", { class: "knoppen" },
        h("button", { class: "linkknop", "aria-label": "Controleer " + m.pad, onclick: async () => {
          zeg("info", "Bezig met tellen…");
          try {
            const n = (await G.agendaBestandenDiep(m.id)).filter(b => W.weekUitNaamInSchooljaar(b.name, m.schooljaar) || W.dagUitNaamInSchooljaar(b.name, m.schooljaar)).length;
            zeg(n ? "ok" : "fout", m.pad + ": " + n + (n === 1 ? " agendadocument" : " agendadocumenten") + " gevonden" + (n ? "." : ". Heten je documenten \u201cWeek 17 november\u201d of \u201c1 september\u201d?"));
          } catch (e) { zeg("fout", e.message); }
        } }, "Controleren"),
        h("button", { class: "linkknop", "aria-label": "Verwijder " + m.pad, onclick: () => { zetZoekMappen(zoekMappen().filter(x => x.id !== m.id)); zeg("ok", "Map verwijderd uit het zoeken (de map zelf blijft op Drive)."); teken(); } }, "Verwijderen")))))
        : h("p", { class: "klein" }, "Nog geen extra mappen."),
      h("label", {}, "Map toevoegen (zelfde schrijfwijze als je agendamap)"), padVeld,
      h("div", { class: "rij-tijden" }, h("label", {}, "Schooljaar", jaarVeld), h("button", { class: "knop", onclick: voegToe }, "Toevoegen")),
      h("p", { class: "klein" }, "Werkt met een document per week (“Week 17 november”) of per dag (“1 september”). Het schooljaar is nodig om die de juiste datum te geven. Coffee! leest het uit het pad als het erin staat (bv. 25 - 26)."));
  };
  teken();
  return kaart;
}

// ---------- Nieuwe week ----------
function nieuweWeekKnop() {
  const laatste = staat.weken[staat.weken.length - 1];
  const voorstel = laatste ? W.plusDagen(laatste.maandag, 7) : W.maandagVan(nu());
  const datumVeld = h("input", { type: "date", value: W.isoDatum(voorstel), "aria-label": "Week van (maandag)" });
  const melding = h("div", { class: "melding" });
  const fout = (t) => { melding.className = "melding fout"; melding.textContent = t; };
  const kies = () => datumVeld.value ? W.maandagVan(W.vanIso(datumVeld.value)) : null;
  const bestaat = (maandag) => staat.weken.find(w => w.maandag.getTime() === maandag.getTime());
  const gaNaar = (maandag) => { const i = staat.weken.findIndex(w => w.maandag.getTime() === maandag.getTime()); staat.weekIndex = i >= 0 ? i : null; toon(); };
  const standaard = h("button", { class: "knop", disabled: !staat.sjabloon, title: staat.sjabloon ? null : "Zet een Google Doc met \u201csjabloon\u201d in de naam in je agendamap" }, ic("document"), "Standaard week");
  standaard.addEventListener("click", async () => {
    const maandag = kies(); if (!maandag) return;
    const al = bestaat(maandag);
    if (al) return fout(al.vakantie ? "Die week is een vakantieweek. Klik daar eerst op \u201ctoch geen vakantie\u201d." : "Die week bestaat al: " + al.bestand.name + ".");
    standaard.disabled = true; standaard.lastChild.textContent = "Bezig…";
    try {
      const nieuw = await G.maakNieuweWeek(staat.inst.map.id, maandag, staat.sjabloon);
      await laadWeken();
      staat.weekIndex = staat.weken.findIndex(w => w.bestand.id === nieuw.id);
      if (staat.weekIndex < 0) staat.weekIndex = null;
      toon();
    } catch (e) { fout(e.message || String(e)); standaard.disabled = false; standaard.lastChild.textContent = "Standaard week"; }
  });
  const vakantie = h("button", { class: "knop secundair" }, ic("zon"), "Vakantieweek");
  vakantie.addEventListener("click", () => {
    const maandag = kies(); if (!maandag) return;
    const al = bestaat(maandag);
    if (al && al.vakantie) return gaNaar(maandag);
    if (al && !confirm("Voor die week bestaat al een weekdocument (" + al.bestand.name + "). Coffee! toont de week dan als vakantie; het document blijft gewoon staan. Doorgaan?")) return;
    const iso = W.isoDatum(maandag);
    zetKalender(k => { if (!k.vakantieweken.includes(iso)) k.vakantieweken.push(iso); });
    gaNaar(maandag);
  });
  const paneel = h("div", { class: "nieuwe-week-paneel", hidden: true, role: "dialog", "aria-label": "Nieuwe week" },
    h("h3", {}, "Nieuwe week"),
    h("label", {}, "Week van (maandag)"), datumVeld,
    h("div", { class: "knoppen" }, standaard, vakantie),
    h("p", { class: "klein" }, staat.sjabloon ? "Standaard: Coffee! kopieert \u201c" + staat.sjabloon.name + "\u201d naar de juiste maandmap. Vakantie: geen document, geen lessen; to-do's plannen kan wel."
      : "Een standaard week maken kan pas als er een Google Doc met \u201csjabloon\u201d in de naam in je agendamap staat. Een vakantieweek kan altijd."),
    melding);
  const sluit = () => { paneel.hidden = true; knop.setAttribute("aria-expanded", "false"); document.removeEventListener("click", buiten, true); };
  const buiten = (e) => { if (!vak.contains(e.target) && !e.target.closest(".venster")) sluit(); };
  const knop = h("button", { class: "knop secundair nieuwe-week-knop", "aria-expanded": "false", "aria-haspopup": "dialog", onclick: () => {
    if (!paneel.hidden) return sluit();
    paneel.hidden = false; knop.setAttribute("aria-expanded", "true"); melding.className = "melding"; melding.textContent = "";
    setTimeout(() => { datumVeld.focus(); document.addEventListener("click", buiten, true); }, 0);
  } }, ic("plus"), h("span", { class: "nieuwe-week-tekst" }, "Nieuwe week"));
  paneel.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); sluit(); knop.focus(); } });
  const vak = h("div", { class: "nieuwe-week" }, knop, paneel);
  return vak;
}

// ---------- GWP (groepswerkplan) ----------
// Per periode van 2 maanden een samenvatting per vak van de lessen die je al gaf, om over te nemen in je GWP.
// Niets wordt bewaard: Coffee! bouwt de samenvatting telkens opnieuw op uit je weekagenda.
const gw = { periode: null, aan: new Set(), uit: new Set() };
const GWP_OPTIES = [["nummers", "Methode + lesnummers"], ["onderwerpen", "Lesonderwerpen"], ["doelen", "Doelen"], ["codes", "Leerlijncodes (WO)"]];
function gwpOpties() {
  const o = staat.inst.gwp || {};
  return Object.fromEntries(GWP_OPTIES.map(([k]) => [k, o[k] !== false]));
}

async function kopieerOpmaak(tekst, html, sub) {
  try {
    if (window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([tekst], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
    else await navigator.clipboard.writeText(tekst);
    toast("Gekopieerd", sub);
  } catch (e) {
    const vak = h("textarea", { rows: 14, readonly: true }, tekst);
    sluitbaarVenster([h("h2", {}, "Kopiëren"), h("p", { class: "klein" }, "Kopiëren lukte niet automatisch. Selecteer de tekst en kopieer met Ctrl+C."), vak,
      h("div", { class: "knoppen" }, h("button", { class: "knop", onclick: (ev) => ev.target.closest(".venster").remove() }, "Sluiten"))], { klein: true });
    setTimeout(() => vak.select(), 0);
  }
}

// Alle weken (eigen map + extra lessenmappen) waarvan een dag in [van, tot) valt
async function gwpWeken() {
  let extra = [];
  try { extra = await extraWeken(); } catch (e) { console.warn(e); }
  return extra.concat(staat.weken);
}
const weekDatum = (w) => w.dag != null ? W.plusDagen(w.maandag, w.dag) : w.maandag;

// Lessen van een periode, IDEM-lessen ingevuld met hun bronles
async function gwpLessen(weken, p, voortgang) {
  const van = W.plusDagen(p.start, -21);   // ook wat weken ervoor, voor IDEM-lessen aan het begin
  const nodig = weken.filter(w => { const d = weekDatum(w); return W.plusDagen(d, 6) >= van && d < p.eind; });
  const rij = nodig.filter(w => !staat.cache.has(w.bestand.id));
  let klaar = nodig.length - rij.length;
  const werker = async () => { while (rij.length) { const w = rij.shift(); try { await dagenVan(w); } catch (e) { console.warn("Week niet geladen", w.bestand.name, e); } klaar++; voortgang(klaar, nodig.length); } };
  if (rij.length) { voortgang(klaar, nodig.length); await Promise.all([werker(), werker(), werker(), werker()]); }
  const lessen = await lessenUit(nodig);
  for (const l of lessen) if (l.rij.idem && !l.rij.idemVan) { const v = W.vorigeLes(lessen, l); if (v) l.rij.idemVan = v; }
  const n = nu();
  return lessen.filter(l => l.datum >= p.start && l.datum < p.eind).map(l => {
    const t = weergaveRij(l.rij);
    const gekleurd = (l.rij.groen || []).concat(l.rij.rood || []).filter(Boolean);
    const zonderKleur = (x) => !gekleurd.some(g => x.includes(g));
    return { datum: l.datum, start: l.rij.start, eind: l.rij.eind, vak: l.rij.vak, onderwerp: t.onderwerp || "",
             doelen: (t.doelen || []).filter(zonderKleur), regels: (t.regels || []).filter(r => !r.kleur).map(r => r.tekst).filter(zonderKleur) };
  }).filter(l => GW.gegeven(l, n));
}

function gwpBlokken(v, opties, themas) {
  const uit = [];
  let lijst = null;
  for (const b of GW.blokken(v, opties, themas)) {
    if (b.soort === "punt") {
      if (!lijst) { lijst = h("ul", { class: "gwp-lijst" }); uit.push(lijst); }
      lijst.appendChild(h("li", { class: b.niveau ? "dieper" : null }, b.tekst));
      continue;
    }
    lijst = null;
    if (b.soort === "kop") uit.push(h("h4", { class: "gwp-reeks" }, b.tekst));
    else if (b.soort === "label") uit.push(h("p", { class: "gwp-label" }, b.tekst));
    else uit.push(h("p", { class: "gwp-codes" }, b.tekst));
  }
  return uit.length ? uit : [h("p", { class: "klein" }, "Niets te tonen met deze keuzes.")];
}

async function toonGwp(doel) {
  const kop = h("div", { class: "nu-kop" }, h("h2", {}, "GWP"));
  const status = h("p", { class: "laden", role: "status" }, "Weken zoeken…");
  doel.replaceChildren(kop, status);
  const weken = await gwpWeken();
  const n = nu();
  const periodes = GW.periodesUit(weken.map(weekDatum)).filter(p => p.start <= n);
  if (!periodes.length) { status.replaceWith(h("div", { class: "kaart leeg-staat" }, h("h3", {}, "Nog geen lessen"), h("p", {}, "Er staan nog geen weekagenda's in een periode die al begonnen is."))); return; }
  const huidig = GW.periodeVan(n);
  let p = GW.vanSleutel(gw.periode);
  if (!p || !periodes.some(x => x.sleutel === p.sleutel)) p = periodes.find(x => huidig && x.sleutel === huidig.sleutel) || periodes[0];
  gw.periode = p.sleutel;

  const kies = h("select", { "aria-label": "Periode", class: "gwp-periode" },
    periodes.map(x => h("option", { value: x.sleutel, selected: x.sleutel === p.sleutel || null }, x.naam + " " + x.schooljaar)));
  kies.addEventListener("change", () => { gw.periode = kies.value; gw.aan.clear(); gw.uit.clear(); toon(); });
  const opties = gwpOpties();
  const vinkjes = h("div", { class: "gwp-opties", role: "group", "aria-label": "Wat tonen" },
    GWP_OPTIES.map(([k, tekst]) => {
      const vak = h("input", { type: "checkbox", checked: opties[k] || null });
      vak.addEventListener("change", () => { staat.inst.gwp = { ...gwpOpties(), [k]: vak.checked }; bewaarInstellingen(); teken(); });
      return h("label", { class: "gwp-optie" }, vak, " ", tekst);
    }));
  const alles = h("button", { class: "knop", disabled: true }, ic("klembord"), "Alles kopiëren");
  kop.appendChild(h("div", { class: "knoppen" }, alles));
  const lijst = h("div", { class: "gwp-vakken" });
  doel.replaceChildren(kop,
    h("p", { class: "klein gwp-uitleg" }, "Een samenvatting per vak van de lessen die je al gaf, om over te nemen in je groepswerkplan. Coffee! bouwt ze telkens opnieuw op uit je weekagenda; aanpassen doe je na het plakken."),
    h("div", { class: "gwp-balk" }, kies, vinkjes), status, lijst);

  const lessen = await gwpLessen(weken, p, (k, t) => { status.textContent = "Weken laden… " + k + "/" + t; });
  if (gw.periode !== p.sleutel || !doel.isConnected) return;
  const vakken = GW.samenvatting(lessen);
  const laatste = lessen.length ? lessen[lessen.length - 1].datum : null;
  status.className = "klein gwp-status";
  status.textContent = lessen.length
    ? lessen.length + (lessen.length === 1 ? " gegeven les" : " gegeven lessen") + " in " + vakken.length + (vakken.length === 1 ? " vak" : " vakken") +
      ", van " + datumTekst(lessen[0].datum, { day: "numeric", month: "long" }) + " tot " + datumTekst(laatste, { day: "numeric", month: "long", year: "numeric" }) + "."
    : "Nog geen gegeven lessen in " + p.naam + " " + p.schooljaar + ".";

  // WO: thema's uit Doelen van dit schooljaar; automatisch aan als de themanaam in een WO-les staat
  const alleThemas = L.themas(D.data()).filter(t => !t.schooljaar || String(t.schooljaar).startsWith(String(p.beginjaar)));
  const auto = new Set(GW.themasInLessen(alleThemas, lessen.filter(l => GW.vakId(l.vak) === "wo")).map(t => t.id));
  const themaAan = (t) => gw.aan.has(t.id) || (auto.has(t.id) && !gw.uit.has(t.id));
  const themasVoor = (v) => v.id === "wo" ? alleThemas.filter(themaAan).map(t => ({ naam: t.naam, codes: (t.doelen || []).map(GW.codeVanDoelId).filter(Boolean) })) : [];
  const titel = "GWP " + p.naam + " " + p.schooljaar;

  function teken() {
    const o = gwpOpties();
    alles.disabled = !vakken.length;
    alles.onclick = () => { const r = GW.alsTekst(vakken, o, themasVoor, { titel }); kopieerOpmaak(r.tekst, r.html, "Alle vakken – plak in je groepswerkplan"); };
    lijst.replaceChildren(...vakken.map(v => {
      const kopieer = h("button", { class: "knop klein secundair", "aria-label": "Kopieer " + v.naam,
        onclick: () => { const r = GW.alsTekst([v], o, themasVoor); kopieerOpmaak(r.tekst, r.html, v.naam + " – plak in je groepswerkplan"); } }, ic("klembord"), "Kopiëren");
      const themaKeuze = v.id === "wo" && o.codes && alleThemas.length ? h("div", { class: "gwp-themas" },
        h("span", { class: "klein" }, "Thema's uit Doelen in deze periode:"),
        alleThemas.map(t => h("button", { class: "filterknop" + (themaAan(t) ? " actief" : ""), "aria-pressed": themaAan(t) ? "true" : "false",
          title: auto.has(t.id) ? "Staat in een WO-les van deze periode" : "Klik om toe te voegen",
          onclick: () => { if (themaAan(t)) { gw.aan.delete(t.id); gw.uit.add(t.id); } else { gw.uit.delete(t.id); gw.aan.add(t.id); } teken(); } }, t.naam))) : null;
      return h("section", { class: "kaart gwp-vak" },
        h("header", {}, h("h3", {}, v.naam), h("span", { class: "klein" }, v.aantal + (v.aantal === 1 ? " les" : " lessen")), h("div", { class: "bewerk" }, kopieer)),
        themaKeuze, ...gwpBlokken(v, o, themasVoor(v)));
    }));
  }
  teken();
}

// ---------- Opbouw van de pagina ----------
function kopbalk() {
  // Pc: een smalle zijbalk links met enkel iconen; met de muis erover schuift hij open als een lade en verschijnen de namen.
  // Tablet zonder muis: dezelfde knoppen als een balk bovenaan (iconen verborgen, behalve bij thema en instellingen).
  const inhoud = (icoon, tekst) => [h("span", { class: "tab-icoon", "aria-hidden": "true" }, ic(icoon)), h("span", { class: "tab-tekst" }, tekst)];
  const knop = (id, icoon, tekst, klasse = "") => h("button", { class: "tab" + klasse + (staat.weergave === id ? " actief" : ""), title: tekst,
    "aria-current": staat.weergave === id ? "page" : null, onclick: () => { staat.weergave = id; toon(); window.scrollTo(0, 0); } }, ...inhoud(icoon, tekst));
  const thema = THEMA_INFO[staat.inst.thema || "auto"];
  const ongedaan = ongedaanKnop("tab kop-ongedaan");
  ongedaan.append(h("span", { class: "tab-tekst" }, "Ongedaan maken"));
  return h("header", { class: "balk" + (staat.testtijd ? " met-testtijd" : "") },
    h("div", { class: "merk" }, h("span", { class: "merk-icoon", "aria-hidden": "true" }, ic("koffie")), h("span", { class: "merk-tekst" }, "Coffee!")),
    staat.testtijd ? h("button", { class: "testtijd", title: "Klik om terug te keren naar de echte tijd", onclick: () => { staat.testtijd = null; toon(); } },
      h("span", { class: "tab-icoon", "aria-hidden": "true" }, ic("klok")),
      h("span", { class: "tab-tekst" }, "Testtijd " + datumTekst(nu(), { weekday: "short", day: "numeric", month: "short" }) + " " + W.tijdTekst(W.minutenVan(nu())) + " ✕")) : null,
    ongedaan,
    h("nav", { "aria-label": "Hoofdmenu" }, knop("nu", "koffie", "Nu"), knop("week", "kalender", "Week"), todoTab(knop), knop("huiswerk", "klembord", "Huiswerk"),
      knop("stempels", "snoep", "Stempels"), knop("evaluatie", "grafiek", "Evaluatie"), knop("doelen", "doel", "Doelen"), knop("gwp", "mappen", "GWP"),
      h("span", { class: "nav-vulling", "aria-hidden": "true" }),
      h("button", { class: "tab thema-knop alleen-icoon", title: thema[1] + " (klik om te wisselen)", "aria-label": thema[1], onclick: volgendThema }, ...inhoud(thema[0], thema[2])),
      knop("instellingen", "tandwiel", "Instellingen", " alleen-icoon"))
  );
}

// Ander tabblad: de donkere markering schuift van het vorige naar het nieuwe tabblad (zijbalk op pc, menu onderaan op gsm).
// De balk wordt telkens opnieuw opgebouwd; daarom onthouden we vooraf waar de markering stond.
function plekActieveTab() {
  const el = [...document.querySelectorAll(".balk nav .tab.actief, .onderbalk .onder-tab.actief")].find(e => e.offsetWidth);
  return el ? el.getBoundingClientRect() : null;
}
function glijTab(van) {
  glijMarkering(van, [...document.querySelectorAll(".balk nav .tab.actief, .onderbalk .onder-tab.actief")].find(e => e.offsetWidth));
}
// Keuzeknoppen (Klasgroep / Taalgroep / Wiskundegroep, Taal / Rekenen, Alle vakken / Taal …): de donkere markering schuift
// naar de nieuwe keuze, zoals in het menu (dec. 2026, vraag Joppe). Werkt ook als het scherm opnieuw opgebouwd wordt.
function plekKeuzes() {
  const uit = new Map(), teller = new Map();
  for (const g of document.querySelectorAll("main .filter[role=group]:not(.schuif-filter)")) {
    const naam = g.getAttribute("aria-label") || "", n = (teller.get(naam) || 0) + 1; teller.set(naam, n);
    const actief = g.querySelectorAll(":scope > .filterknop.actief");
    if (actief.length === 1 && actief[0].offsetWidth) uit.set(naam + "#" + n, actief[0].getBoundingClientRect());
  }
  return uit;
}
function glijKeuzes(van) {
  if (!van || !van.size) return;
  const teller = new Map();
  for (const g of document.querySelectorAll("main .filter[role=group]:not(.schuif-filter)")) {
    const naam = g.getAttribute("aria-label") || "", n = (teller.get(naam) || 0) + 1; teller.set(naam, n);
    const actief = g.querySelectorAll(":scope > .filterknop.actief");
    if (actief.length === 1) glijMarkering(van.get(naam + "#" + n), actief[0]);
  }
}
function glijMarkering(van, el) {
  if (!van || !el || geenBeweging()) return;
  const r = el.getBoundingClientRect();
  const dx = van.left - r.left, dy = van.top - r.top;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
  el.classList.remove("tab-glijdt");
  el.offsetWidth; // zodat de animatie opnieuw start als je snel heen en weer klikt
  el.style.setProperty("--glij-x", dx + "px");
  el.style.setProperty("--glij-y", dy + "px");
  el.classList.add("tab-glijdt");
  clearTimeout(el._glijKlaar);
  el._glijKlaar = setTimeout(() => {
    // zonder overgang terug naar de gewone achtergrond (anders vervaagde die even: het icoon flikkerde)
    el.style.transition = "none";
    el.classList.remove("tab-glijdt");
    el.offsetWidth;
    el.style.transition = "";
  }, 300);
}
// Twee balken hebben dezelfde opbouw (zelfde elementen in dezelfde volgorde)?
function zelfdeVorm(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName || a.childNodes.length !== b.childNodes.length) return false;
  for (let i = 0; i < a.childNodes.length; i++) if (!zelfdeVorm(a.childNodes[i], b.childNodes[i])) return false;
  return true;
}
// Zet de attributen en teksten van b op a (de knoppen doen hetzelfde, dus hun klik-functies mogen blijven)
function zetGelijk(a, b) {
  if (a.nodeType === Node.TEXT_NODE) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  if (a.nodeType !== Node.ELEMENT_NODE) return;
  const glijdt = a.classList.contains("tab-glijdt");
  for (const at of [...a.attributes]) if (!b.hasAttribute(at.name) && at.name !== "style") a.removeAttribute(at.name);
  for (const at of [...b.attributes]) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
  if (glijdt && a.classList.contains("actief")) a.classList.add("tab-glijdt");
  for (let i = 0; i < a.childNodes.length; i++) zetGelijk(a.childNodes[i], b.childNodes[i]);
}

// Gsm: menu onderaan met Nu, Week, To-do en Meer (de rest)
const MEER = [["huiswerk", "klembord", "Huiswerk"], ["stempels", "snoep", "Stempelkaart"], ["evaluatie", "grafiek", "Evaluatie"], ["doelen", "doel", "Doelen"], ["gwp", "mappen", "GWP"], ["instellingen", "tandwiel", "Instellingen"]];
function onderbalk() {
  const ga = (id) => { sluitMeer(); staat.weergave = id; toon(); window.scrollTo(0, 0); };
  const knop = (id, icoon, tekst, extra) => h("button", { class: "onder-tab" + (staat.weergave === id ? " actief" : ""), "aria-current": staat.weergave === id ? "page" : null, onclick: () => ga(id) },
    h("span", { class: "onder-icoon", "aria-hidden": "true" }, ic(icoon)), h("span", { class: "onder-tekst" }, tekst), extra || null);
  const n = T.aantalOpen(todos(), nu());
  const inMeer = MEER.some(m => m[0] === staat.weergave);
  const meerKnop = h("button", { class: "onder-tab" + (inMeer ? " actief" : ""), "aria-haspopup": "true", "aria-expanded": "false", onclick: () => openMeer(meerKnop, ga) },
    h("span", { class: "onder-icoon", "aria-hidden": "true" }, ic("menu")), h("span", { class: "onder-tekst" }, inMeer ? MEER.find(m => m[0] === staat.weergave)[2] : "Meer"));
  return h("nav", { class: "onderbalk", "aria-label": "Hoofdmenu" },
    knop("nu", "koffie", "Nu"), knop("week", "kalender", "Week"),
    knop("todo", "afvinken", "To-do", h("span", { class: "tab-teller" + (n ? "" : " verborgen") }, n ? String(n) : "")),
    meerKnop);
}
function sluitMeer() { const m = document.querySelector(".meer-paneel"); if (m) m.remove(); document.querySelectorAll(".onderbalk [aria-expanded]").forEach(b => b.setAttribute("aria-expanded", "false")); }
function openMeer(knop, ga) {
  if (document.querySelector(".meer-paneel")) return sluitMeer();
  knop.setAttribute("aria-expanded", "true");
  const thema = THEMA_INFO[staat.inst.thema || "auto"];
  const paneel = h("div", { class: "meer-paneel", role: "dialog", "aria-label": "Meer" },
    h("div", { class: "meer-achter", onclick: sluitMeer }),
    h("div", { class: "meer-blad" },
      MEER.map(([id, icoon, tekst]) => h("button", { class: "meer-knop" + (staat.weergave === id ? " actief" : ""), onclick: () => ga(id) },
        h("span", { class: "onder-icoon", "aria-hidden": "true" }, ic(icoon)), tekst)),
      h("button", { class: "meer-knop", onclick: () => { sluitMeer(); volgendThema(); } }, h("span", { class: "onder-icoon", "aria-hidden": "true" }, ic(thema[0])), thema[1]),
      h("div", { class: "meer-lijn", "aria-hidden": "true" }),
      D.kanOngedaan() ? h("button", { class: "meer-knop", onclick: () => { sluitMeer(); maakOngedaan(); } },
        h("span", { class: "onder-icoon", "aria-hidden": "true" }, ic("ongedaan")),
        h("span", { class: "meer-tekst" }, "Ongedaan maken", D.laatsteStap() ? h("span", { class: "meer-sub" }, D.laatsteStap().label) : null)) : null,
      h("button", { class: "meer-knop", onclick: () => { sluitMeer(); openMelden(); } },
        h("span", { class: "onder-icoon meld-icoon", "aria-hidden": "true" }), "Probleem melden")));
  document.body.appendChild(paneel);
  paneel.querySelector(".meer-knop").focus();
  const opEsc = (e) => { if (e.key === "Escape") { sluitMeer(); knop.focus(); document.removeEventListener("keydown", opEsc); } };
  document.addEventListener("keydown", opEsc);
}

let bezigMetTonen = 0;

// ---------- Terugknop (gsm) ----------
// Keuze Joppe: terug sluit eerst een open venster (of het Meer-menu); zonder venster ga je terug naar Nu;
// in Nu sluit terug de app. Daarvoor zet Coffee! één extra stap in de geschiedenis van de browser zolang
// er iets is om naar terug te gaan, en vangt het terugdrukken op (popstate).
const terugStaat = { stap: false, negeer: false };
function terugNodig() {
  if (document.querySelector(".venster, .meer-paneel")) return true;
  return !!staat.inst.map && staat.weergave !== "nu";
}
function terugBijwerken() {
  if (terugStaat.negeer) return;
  const nodig = terugNodig();
  if (nodig && !terugStaat.stap) { history.pushState({ coffee: "terug" }, ""); terugStaat.stap = true; }
  else if (!nodig && terugStaat.stap) { terugStaat.stap = false; terugStaat.negeer = true; history.back(); }
}
window.addEventListener("popstate", () => {
  terugStaat.stap = false;
  if (terugStaat.negeer) { terugStaat.negeer = false; terugBijwerken(); return; }
  const vensters = document.querySelectorAll(".venster");
  if (document.querySelector(".meer-paneel")) sluitMeer();
  else if (vensters.length) { const top = vensters[vensters.length - 1]; if (top.terug) top.terug(); else top.remove(); }
  else if (staat.weergave !== "nu") { staat.weergave = "nu"; toon(); }
  terugBijwerken();
});
// vensters en het Meer-menu komen rechtstreeks in <body>: zo merkt Coffee! wanneer ze open- of dichtgaan
new MutationObserver(() => terugBijwerken()).observe(document.body, { childList: true });
let vorigeWeergave = null;
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
async function toon() {
  const mijnBeurt = ++bezigMetTonen;
  // naar een ander scherm (ook met de terugknop): altijd bovenaan beginnen
  const nieuwScherm = staat.weergave !== vorigeWeergave;
  vorigeWeergave = staat.weergave;
  if (nieuwScherm) window.scrollTo(0, 0);
  if (staat.docWeken) bouwWeken();
  const app = $("app");
  const inhoud = h("main", { class: "weergave-" + staat.weergave });
  sluitMeer();
  E.zetZGrenzen(staat.inst.zGrenzen);
  const vanTab = nieuwScherm ? plekActieveTab() : null;
  const vanKeuzes = nieuwScherm ? null : plekKeuzes();
  // hetzelfde scherm opnieuw opgebouwd (bv. andere groep gekozen): op dezelfde scrollhoogte blijven (sprong anders naar boven)
  const scrollVoor = nieuwScherm ? null : window.scrollY;
  // Ook de rechterkolom van Nu (pc) scrolt apart: onthouden, anders sprong die bij elk verversen (elke 30 s) terug naar boven.
  // En zolang het scherm opnieuw opgebouwd wordt, blijft de pagina even hoog (anders schoot de browser even naar boven).
  const BINNEN_SCROLL = ".nu-rechts";
  const binnenVoor = nieuwScherm ? [] : [...app.querySelectorAll(BINNEN_SCROLL)].map(el => el.scrollTop);
  app.style.minHeight = nieuwScherm ? "" : app.offsetHeight + "px";
  // De zijbalk blijft hetzelfde element (enkel bijgewerkt): opnieuw opbouwen deed de lade onder de muis even dicht- en weer opengaan.
  const oudeBalk = app.querySelector(":scope > .balk"), nieuweBalk = kopbalk();
  if (oudeBalk && zelfdeVorm(oudeBalk, nieuweBalk)) {
    zetGelijk(oudeBalk, nieuweBalk);
    oudeBalk.classList.add("geen-overgang");
    [...app.childNodes].forEach(n => { if (n !== oudeBalk) n.remove(); });
    app.append(inhoud, onderbalk());
  } else app.replaceChildren(nieuweBalk, inhoud, onderbalk());
  if (nieuwScherm) { schuifIn(inhoud, 0, 6, 170); glijTab(vanTab); }
  if (oudeBalk) { oudeBalk.offsetWidth; oudeBalk.classList.remove("geen-overgang"); }
  terugBijwerken();
  try {
    if (staat.weergave === "instellingen") { app.style.minHeight = ""; return toonInstellingen(inhoud); }
    if (!staat.inst.map) { app.style.minHeight = ""; staat.weergave = "instellingen"; return toon(); }
    if (staat.weergave === "week") await toonWeek(inhoud);
    else if (staat.weergave === "todo") await toonTodo(inhoud);
    else if (staat.weergave === "evaluatie") toonEvaluatie(inhoud);
    else if (staat.weergave === "huiswerk") toonHuiswerk(inhoud);
    else if (staat.weergave === "stempels") toonStempels(inhoud);
    else if (staat.weergave === "doelen") toonDoelen(inhoud);
    else if (staat.weergave === "gwp") await toonGwp(inhoud);
    else await toonNu(inhoud);
    if (mijnBeurt === bezigMetTonen && !nieuwScherm) {
      app.style.minHeight = "";
      inhoud.querySelectorAll(BINNEN_SCROLL).forEach((el, i) => { if (binnenVoor[i]) el.scrollTop = binnenVoor[i]; });
    }
    if (mijnBeurt === bezigMetTonen && scrollVoor != null && Math.abs(window.scrollY - scrollVoor) > 1) window.scrollTo(0, scrollVoor);
    if (mijnBeurt === bezigMetTonen) glijKeuzes(vanKeuzes);
    if (nieuwScherm && mijnBeurt === bezigMetTonen) { window.scrollTo(0, 0); inhoud.querySelectorAll(".nu-rechts").forEach(el => { el.scrollTop = 0; }); }
  } catch (e) {
    if (mijnBeurt !== bezigMetTonen) return;
    app.style.minHeight = "";
    toonFout(inhoud, e);
  }
}

function toonFout(doel, e) {
  if (e instanceof G.AanmeldFout) {
    doel.replaceChildren(h("div", { class: "kaart start" },
      h("h3", {}, "Opnieuw verbinden"),
      h("p", {}, e.message + " Klik om opnieuw te verbinden met Google."),
      h("button", { class: "knop groot", onclick: () => start(true) }, ic("koffie"), "Verbinden")));
  } else {
    doel.replaceChildren(h("div", { class: "melding fout" }, "Er liep iets mis: " + (e.message || e)),
      h("button", { class: "knop", onclick: () => { staat.cache.clear(); toon(); } }, "Opnieuw proberen"));
  }
}

// Het laadscherm (kopje dat volloopt) staat in index.html; bij de eerste start bewaren we het om later opnieuw te tonen
const laadSjabloon = document.querySelector("#app .koffie-laden")?.cloneNode(true);
function laadScherm() {
  if (laadSjabloon) $("app").replaceChildren(laadSjabloon.cloneNode(true));
  else $("app").replaceChildren(h("div", { class: "startscherm" }, h("div", { class: "beker" }, "☕"), h("p", {}, "Koffie wordt gezet…")));
}

// Het kopje van het laadscherm, maar vol en stil (met wat stoom)
function stilKopje() {
  const svg = laadSjabloon && laadSjabloon.querySelector("svg");
  if (!svg) return h("div", { class: "beker" }, "☕");
  const k = svg.cloneNode(true);
  k.classList.add("stil"); k.setAttribute("width", "132"); k.setAttribute("height", "132");
  return k;
}

function startScherm(boodschap) {
  $("app").replaceChildren(
    h("div", { class: "startscherm" },
      stilKopje(),
      h("h1", {}, "Coffee!"),
      h("p", {}, "Je lesdag in één oogopslag."),
      boodschap ? h("div", { class: "melding fout" }, boodschap) : null,
      h("button", { class: "knop groot", onclick: () => start(true) }, G.wasAangemeld() ? "Verder met Coffee!" : "Aanmelden met Google"),
      h("p", { class: "klein" }, h("a", { href: "#", onclick: (e) => { e.preventDefault(); staat.weergave = "instellingen"; toon(); } }, "Instellingen")))
  );
}

async function start(viaKlik) {
  if (!staat.inst.clientId) { staat.weergave = "instellingen"; return toon(); }
  try {
    try { await G.initAanmelden(staat.inst.clientId); }
    catch (e) { if (!viaKlik && G.wasAangemeld() && sluimerStart()) { await D.laad(); await toon(); toonVerbindBalk(); biedKladversieAan(); return; } throw e; }
    if (!G.isAangemeld()) {
      if (!viaKlik) {
        // verlopen sleutel: meteen verder met de bewaarde gegevens, verbinden gebeurt bij je eerste klik
        if (G.wasAangemeld() && sluimerStart()) { await D.laad(); await toon(); toonVerbindBalk(); biedKladversieAan(); return; }
        return startScherm();
      }
      await G.meldAan();
    }
    laadScherm();
    staat.gebruiker = await G.gebruiker();
    G.onthoudAccount(staat.gebruiker.emailAddress);
    await D.laad();
    if (staat.inst.map) await laadWeken();
    await toon();
    meldDeadlines(); controleerHerinneringen(); biedKladversieAan(); planPushSturen(3000);
  } catch (e) {
    if (e instanceof G.AanmeldFout) startScherm(e.message);
    else startScherm("Er liep iets mis: " + (e.message || e));
  }
}

// Elke halve minuut het dashboard verversen (enkel bij echte tijd)
setInterval(() => {
  if (staat.weergave === "nu" && !staat.testtijd && (G.isAangemeld() || staat.slaapt) && !document.querySelector("details[open]") && !document.querySelector(".venster") &&
      !(document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) toon();
}, 30000);

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { D.ververs(); toonVerbindBalk(); } });

// ---------- Ingelogd blijven ----------
// Google geeft een sleutel die ± 1 uur geldig is. Nadert het einde (laatste 10 min.), dan vernieuwt Coffee! hem bij je
// volgende klik: een wit venstertje van Google flitst dan even open en dicht. Dat gebeurt hoogstens één keer per sleutel:
// lukt het niet (of geeft Google dezelfde sleutel terug), dan probeert Coffee! het pas opnieuw als de sleutel echt verlopen
// is (dan volstaat één klik op de balk). Zo komt het venstertje niet bij elke klik terug.
const VERNIEUW_MIN = 10;
let laatsteVernieuwing = 0, geprobeerdVoor = null;
const vernieuwBijKlik = () => {
  if (!G.wasAangemeld() || !staat.gebruiker) return;
  const min = G.minutenGeldig();
  if (min > VERNIEUW_MIN) return;
  const id = G.sleutelId();
  if (min > 0 && id && id === geprobeerdVoor) return;
  if (Date.now() - laatsteVernieuwing < (min > 0 ? 30000 : 120000)) return;
  laatsteVernieuwing = Date.now(); geprobeerdVoor = id;
  G.meldAan().then(() => { verbergVerbindBalk(); if (staat.slaapt) wakker(); else if (min <= 0) toon(); }).catch(() => toonVerbindBalk());
};
document.addEventListener("click", vernieuwBijKlik, true);
document.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") vernieuwBijKlik(); }, true);

// Tekst van de balken bovenaan/onderaan: op pc één regel, op de gsm een titel met een korte uitleg eronder
const balkTekst = (pc, titel, uitleg) => [h("span", { class: "tekst-pc" }, pc),
  h("span", { class: "tekst-gsm balk-tekst" }, h("strong", {}, titel), h("span", {}, uitleg))];
function verbergVerbindBalk() { const b = document.querySelector(".verbindbalk"); if (b) b.remove(); }
function toonVerbindBalk() {
  if (!staat.gebruiker || G.isAangemeld() || document.querySelector(".verbindbalk")) return;
  document.body.appendChild(h("button", { class: "verbindbalk", onclick: async (e) => {
    e.stopPropagation();
    try { await G.meldAan(); verbergVerbindBalk(); if (staat.slaapt) wakker(); else toon(); } catch (x) { /* blijft staan */ }
  } }, ic("koffie"), staat.slaapt ? balkTekst("Je ziet de bewaarde agenda. Klik ergens om te verbinden met Google.", "Bewaarde agenda", "Tik om te verbinden met Google")
    : balkTekst("Klik om verder te werken (je Google-verbinding is verlopen)", "Verbinding met Google verlopen", "Tik om verder te werken")));
}
setInterval(toonVerbindBalk, 60000);

// ---------- Als app op je toestel ----------
// De service worker bewaart enkel de code van Coffee! (geen gegevens). Een nieuwe versie meldt zich met een knop.
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; if (staat.weergave === "instellingen") toon(); });
window.addEventListener("appinstalled", () => { installPrompt = null; toast("Coffee! staat op je toestel", "Open het voortaan via het icoon"); });
const isGeinstalleerd = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register("sw.js");
      // Enkel het venster waarin je op de balk klikte, herlaadt. Staat Coffee! ook in een ander venster of tabblad open
      // (bv. midden in het bewerken van een les), dan herlaadt dat NIET vanzelf: daar verschijnt enkel een balk.
      let ikVroegHet = false;
      const meldNieuw = (sw) => {
        if (!sw || !navigator.serviceWorker.controller || document.querySelector(".updatebalk")) return;
        document.body.appendChild(h("button", { class: "updatebalk", onclick: () => {
          if (openBewerking && openBewerking.heeftWijzigingen()) { toast("Eerst je les opslaan", "Sla je les op (of annuleer) en klik dan opnieuw op de balk"); return; }
          ikVroegHet = true; sw.postMessage("nu-bijwerken");
        } }, ic("koffie"), balkTekst("Klik om de nieuwe versie van Coffee! te laden", "Nieuwe versie van Coffee!", "Tik hier om ze te laden")));
      };
      if (reg.waiting) meldNieuw(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const nieuw = reg.installing;
        nieuw && nieuw.addEventListener("statechange", () => { if (nieuw.state === "installed") meldNieuw(nieuw); });
      });
      let herladen = false;
      const hadVersie = !!navigator.serviceWorker.controller; // eerste keer (nog geen versie): niets te herladen
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (herladen || !hadVersie || !navigator.serviceWorker.controller) return;
        if (ikVroegHet) { herladen = true; location.reload(); return; }
        // bijgewerkt vanuit een ander venster: hier niets onderbreken, enkel melden
        document.querySelectorAll(".updatebalk").forEach(b => b.remove());
        document.body.appendChild(h("button", { class: "updatebalk", onclick: () => { herladen = true; location.reload(); } },
          ic("koffie"), balkTekst("Coffee! werd bijgewerkt in een ander venster. Klik om ook hier de nieuwe versie te laden", "Coffee! werd bijgewerkt", "Tik om ook hier de nieuwe versie te laden")));
      });
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    } catch (e) { console.warn("Service worker niet geregistreerd", e); }
  });
}
function installeerKaart() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return h("section", { class: "kaart" },
    h("h3", {}, "Coffee! als app"),
    isGeinstalleerd() ? h("p", { class: "klein" }, "✓ Je gebruikt Coffee! als app op dit toestel.")
      : installPrompt ? [h("p", { class: "klein" }, "Zet Coffee! op je beginscherm of in je taakbalk: eigen icoon, geen adresbalk en sneller starten. Je gegevens blijven op je Drive."),
          h("button", { class: "knop", onclick: async () => { installPrompt.prompt(); try { await installPrompt.userChoice; } catch (e) { /* niets */ } installPrompt = null; toon(); } }, ic("installeren"), "Installeren")]
      : ios ? h("p", { class: "klein" }, "Op iPhone of iPad: open Coffee! in Safari, tik op de deelknop (□↑) en kies “Zet op beginscherm”.")
      : h("p", { class: "klein" }, "In Chrome of Edge: klik op het installeer-icoon in de adresbalk, of kies in het menu (⋮) “Coffee! installeren” / “App installeren”. Op Android: menu (⋮) → “Toevoegen aan startscherm”."));
}

pasThemaToe();
document.body.appendChild(meldKnop());
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", pasThemaToe);

// Testtijd via de adresbalk: ?nu=2026-11-17T09:45
const param = new URLSearchParams(location.search).get("nu");
if (param && !isNaN(new Date(param))) staat.testtijd = new Date(param);

start(false);

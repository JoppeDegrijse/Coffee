// Coffee! – GWP (groepswerkplan): per vak een samenvatting van de lessen die je in een periode van 2 maanden gaf.
//
// Zonder AI: alles wordt met vaste regels uit je weekagenda gehaald.
//  - Methode + lesnummers: "VLL kern 7 dag 3: sch" → reeks "VLL kern 7", dag 3, onderwerp "sch"
//  - Lesonderwerpen: wat na de dubbelpunt staat (of het hele onderwerp bij een losse les), zonder dubbels
//  - Doelen: de regels onder "Doelen:", zonder "Ik kan" en zonder dubbels
//  - Leerlijncodes (WO): codes die in de les zelf staan (bv. "MM HD 3", "WT TD3b") + de doelen van je
//    bewaarde thema's (Doelen) die in deze periode aan bod kwamen
//
// les (invoer) = { datum: Date, start, eind, vak, onderwerp, doelen: [tekst], regels: [tekst] }

import * as W from "./weken.js";

// Periodes van 2 maanden (maand 0 = januari)
export const PERIODES = [
  { maanden: [8, 9], naam: "september – oktober", kort: "sept–okt" },
  { maanden: [10, 11], naam: "november – december", kort: "nov–dec" },
  { maanden: [0, 1], naam: "januari – februari", kort: "jan–feb" },
  { maanden: [2, 3], naam: "maart – april", kort: "mrt–apr" },
  { maanden: [4, 5], naam: "mei – juni", kort: "mei–jun" }
];

// Periode waarin een datum valt (juli/augustus: geen periode)
export function periodeVan(d) {
  const i = PERIODES.findIndex(p => p.maanden.includes(d.getMonth()));
  return i < 0 ? null : maakPeriode(W.schooljaarVan(d), i);
}
export function maakPeriode(beginjaar, i) {
  const p = PERIODES[i];
  const jaar = p.maanden[0] >= 7 ? beginjaar : beginjaar + 1;
  const start = new Date(jaar, p.maanden[0], 1);
  const eind = new Date(jaar, p.maanden[1] + 1, 1);       // exclusief
  return { sleutel: beginjaar + "-" + i, beginjaar, index: i, naam: p.naam, kort: p.kort, start, eind,
           schooljaar: beginjaar + "–" + (beginjaar + 1) };
}
export function vanSleutel(s) {
  const m = /^(\d{4})-(\d)$/.exec(s || "");
  return m && PERIODES[+m[2]] ? maakPeriode(+m[1], +m[2]) : null;
}

// Alle periodes waarin minstens één van de gegeven datums valt, nieuwste eerst
export function periodesUit(datums) {
  const uit = new Map();
  for (const d of datums) {
    for (const dag of [d, W.plusDagen(d, 4)]) {          // een week kan over twee periodes lopen
      const p = periodeVan(dag);
      if (p) uit.set(p.sleutel, p);
    }
  }
  return [...uit.values()].sort((a, b) => b.start - a.start);
}

// ---------- Vakken ----------
// Volgorde in het GWP (zoals in het voorbeelddocument). LO en P zijn geen lessen van jou.
const VOLGORDE = ["w", "wiskunde", "funcw", "t", "taal", "funct", "schrift", "typ10", "voorlezen", "go", "godsdienst",
                  "wo", "proj", "project", "sova", "crea", "muzo"];
const SAMEN = { wiskunde: "w", taal: "t", godsdienst: "go", project: "proj", functionelewiskunde: "funcw", functioneletaal: "funct" };
const NAMEN = { w: "Wiskunde", funcw: "Functionele wiskunde", t: "Taal", funct: "Functionele taal", go: "Godsdienst",
                proj: "Project", schrift: "Schrift", voorlezen: "Voorlezen", wo: "WO", sova: "SOVA", crea: "CREA" };
const GEEN_LES = new Set(["lo", "p", "zwemmen", "turnen"]);

export function vakId(vak) {
  const s = W.vakSleutel(vak);
  return SAMEN[s] || s;
}
export function vakNaam(id, origineel) { return NAMEN[id] || origineel || id; }
const vakRang = (id) => { const i = VOLGORDE.indexOf(id); return i < 0 ? 99 : i; };

// ---------- Tekst opkuisen ----------
export function normaal(t) {
  return (t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}
const OPSOMTEKEN = /^[\s•◦▪●○■\-–*·]+/;
const NIETSZEGGEND = /^(idem|vervolg|zie|\/|-|–|\.+|nvt|n\.v\.t\.?)$/i;

// "Ik kan mkmm-woorden lezen." → "mkmm-woorden lezen"
export function doelTekst(t) {
  let s = (t || "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(OPSOMTEKEN, "").replace(/\s+/g, " ").trim();
  s = s.replace(/^ik\s+kan\s+/i, "").replace(/[.;,\s]+$/, "").trim();
  if (!s || NIETSZEGGEND.test(s) || /^(doelen|verloop|inl|kern|slot)\b:?$/i.test(s)) return "";
  return s.charAt(0).toLowerCase() === s.charAt(0) || /^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);
}

// "WK2, blok 2 les 11: optellen tot 100" → { reeks: "WK2, blok 2", woord: "les", nr: 11, onderwerp: "optellen tot 100" }
// Een losse les (geen lesnummer) → { reeks: null, onderwerp: het hele onderwerp }
export function ontleedOnderwerp(onderwerp) {
  const t = (onderwerp || "").replace(/\s+/g, " ").trim();
  const dp = t.indexOf(":");
  const kern = (dp >= 0 ? t.slice(0, dp) : t).trim();
  const rest = dp >= 0 ? t.slice(dp + 1).trim() : "";
  const m = kern.match(/^(.*?)[\s,.\-–]*\b(les|lesdag|dag|deel|activiteit|week)\s*(\d+)\s*[a-z]?$/i)
         || kern.match(/^(.*\d.*?)[\s,.\-–]+(\d+)$/);    // "WK2 blok 2 11" (zonder "les"): de reeks bevat zelf een getal
  if (!m) return { reeks: null, onderwerp: t };
  const woord = m.length === 4 ? m[2].toLowerCase() : "les";
  const nr = parseInt(m.length === 4 ? m[3] : m[2], 10);
  const reeks = m[1].replace(/[\s,.\-–]+$/, "").trim();
  if (!reeks) return { reeks: null, onderwerp: t };     // "Les 3: Bomen" zonder methode → losse les
  return { reeks, woord, nr, onderwerp: rest };
}

// [1,2,3,5,7,8] → "1–3, 5, 7–8"
export function bereikTekst(nrs) {
  const s = [...new Set(nrs)].sort((a, b) => a - b);
  const uit = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    uit.push(j > i ? s[i] + "–" + s[j] : String(s[i]));
    i = j;
  }
  return uit.join(", ");
}

// ---------- Leerlijncodes ----------
// In de lestekst: "MM HD 3", "MM TD3a", "WT HD1", "WT TD 3b", "MM HD1, HD3, TD4a"
const CODE = /\b(MM|WT|WTN)\s*[:\-]?\s*((?:(?:HD|TD)\s*\d+\s*[a-z]?\b(?:\s*[,\/&]\s*|\s+en\s+|\s+)?)+)/gi;
export function codesInTekst(tekst) {
  const uit = [];
  for (const m of (tekst || "").matchAll(CODE)) {
    const ll = m[1].toUpperCase() === "MM" ? "MM" : "WT";
    for (const c of m[2].matchAll(/(HD|TD)\s*(\d+)\s*([a-z]?)\b/gi)) uit.push(ll + " " + (c[3] ? "TD" : c[1].toUpperCase()) + " " + c[2] + c[3].toLowerCase());   // met letter = tussendoel
  }
  return uit;
}
// Doel-id uit Doelen ("MM-3", "WTN-3a") → "MM HD 3" / "WT TD 3a"
export function codeVanDoelId(id) {
  const m = /^([A-Z]+)-(\d+)([a-z]*)$/.exec(id || "");
  if (!m) return null;
  return (m[1] === "MM" ? "MM" : "WT") + " " + (m[3] ? "TD " : "HD ") + m[2] + m[3];
}
// ["MM HD 3", "MM TD 3a", "WT HD 1"] → "MM HD 3, TD 3a · WT HD 1" (gesorteerd)
export function codesTekst(codes) {
  const per = new Map();
  for (const c of new Set(codes)) {
    const [ll, soort, nr] = c.split(" ");
    if (!per.has(ll)) per.set(ll, []);
    per.get(ll).push({ soort, nr, getal: parseInt(nr, 10) });
  }
  return ["MM", "WT"].filter(ll => per.has(ll)).map(ll => ll + " " + per.get(ll)
    .sort((a, b) => a.getal - b.getal || (a.soort === b.soort ? a.nr.localeCompare(b.nr) : a.soort === "HD" ? -1 : 1))
    .map(x => x.soort + " " + x.nr).join(", ")).join(" · ");
}

// Thema's (uit Doelen) die in de WO-lessen van deze periode voorkomen: de themanaam staat in een les
export function themasInLessen(themas, woLessen) {
  const tekst = " " + woLessen.map(l => normaal([l.onderwerp, ...(l.regels || [])].join(" "))).join(" ") + " ";
  return themas.filter(t => { const n = normaal(t.naam); return n.length >= 3 && tekst.includes(" " + n + " "); });
}

// ---------- De samenvatting ----------
// Lessen die al gegeven zijn: vóór vandaag, of vandaag en al afgelopen
export function gegeven(l, nu) {
  const vandaag = W.middernacht(nu).getTime(), dag = W.middernacht(l.datum).getTime();
  if (dag < vandaag) return true;
  if (dag > vandaag) return false;
  return l.eind != null && l.eind <= W.minutenVan(nu);
}

function uniek(lijst) {
  const gezien = new Set(), uit = [];
  for (const x of lijst) { const k = normaal(x); if (x && k && !gezien.has(k)) { gezien.add(k); uit.push(x); } }
  return uit;
}

// lessen = alle lessen (al in deze periode en al gegeven); geeft [{ id, naam, aantal, reeksen, losse, codes }]
export function samenvatting(lessen) {
  const perVak = new Map();
  for (const l of lessen) {
    const id = vakId(l.vak);
    if (!id || GEEN_LES.has(id)) continue;
    if (!perVak.has(id)) perVak.set(id, { id, naam: vakNaam(id, (l.vak || "").trim()), lessen: [] });
    perVak.get(id).lessen.push(l);
  }
  const vakken = [...perVak.values()].sort((a, b) => vakRang(a.id) - vakRang(b.id) || a.naam.localeCompare(b.naam));
  for (const v of vakken) {
    const reeksen = new Map();
    const losse = { onderwerpen: [], doelen: [], codes: [] };
    for (const l of v.lessen.sort((a, b) => a.datum - b.datum || (a.start || 0) - (b.start || 0))) {
      const o = ontleedOnderwerp(l.onderwerp);
      const doelen = (l.doelen || []).map(doelTekst).filter(Boolean);
      const codes = codesInTekst([l.onderwerp, ...(l.doelen || []), ...(l.regels || [])].join("\n"));
      let doel = losse;
      if (o.reeks) {
        const k = normaal(o.reeks);
        if (!reeksen.has(k)) reeksen.set(k, { titel: o.reeks, woorden: [], nrs: [], onderwerpen: [], doelen: [], codes: [], eerste: l.datum });
        doel = reeksen.get(k);
        doel.nrs.push(o.nr); doel.woorden.push(o.woord);
      }
      if (o.onderwerp && !NIETSZEGGEND.test(o.onderwerp)) doel.onderwerpen.push(o.onderwerp.replace(/[.\s]+$/, ""));
      doel.doelen.push(...doelen);
      doel.codes.push(...codes);
    }
    v.reeksen = [...reeksen.values()].map(r => {
      // meest gebruikte woord ("les" of "dag")
      const woord = r.woorden.sort((a, b) => r.woorden.filter(x => x === b).length - r.woorden.filter(x => x === a).length)[0] || "les";
      return { titel: r.titel, nummers: woord + " " + bereikTekst(r.nrs), onderwerpen: uniek(r.onderwerpen), doelen: uniek(r.doelen), codes: [...new Set(r.codes)] };
    });
    v.losse = { onderwerpen: uniek(losse.onderwerpen), doelen: uniek(losse.doelen), codes: [...new Set(losse.codes)] };
    v.aantal = v.lessen.length;
  }
  return vakken;
}

// ---------- Kopiëren (gewone tekst + opmaak voor Google Docs) ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// opties = { nummers, onderwerpen, doelen, codes } (true/false); themas = [{ naam, codes: [] }] (enkel bij WO)
export function blokken(v, opties, themas = []) {
  const uit = [];   // [{ soort: "kop"|"punt"|"label"|"codes", tekst, niveau }]
  const deel = (titel, x) => {
    const onderwerpen = opties.onderwerpen ? x.onderwerpen : [];
    const doelen = opties.doelen ? x.doelen : [];
    const codes = opties.codes && v.id === "wo" ? x.codes : [];
    if (!titel && !onderwerpen.length && !doelen.length && !codes.length) return;
    if (titel) uit.push({ soort: "kop", tekst: titel });
    for (const o of onderwerpen) uit.push({ soort: "punt", tekst: o });
    if (doelen.length) {
      if (onderwerpen.length) uit.push({ soort: "label", tekst: "Doelen:" });
      for (const d of doelen) uit.push({ soort: "punt", tekst: d, niveau: onderwerpen.length ? 1 : 0 });
    }
    if (codes.length) uit.push({ soort: "codes", tekst: "Leerlijn: " + codesTekst(codes) });
  };
  for (const r of v.reeksen) deel(r.titel + (opties.nummers ? " (" + r.nummers + ")" : ""), r);
  deel(v.reeksen.length ? "Andere lessen" : "", v.losse);
  if (opties.codes && v.id === "wo" && themas.some(t => t.codes.length)) {
    uit.push({ soort: "kop", tekst: "Leerlijn WO (thema's)" });
    for (const t of themas) if (t.codes.length) uit.push({ soort: "codes", tekst: t.naam + ": " + codesTekst(t.codes) });
  }
  // "Andere lessen" zonder inhoud weglaten
  return uit.filter((b, i) => !(b.soort === "kop" && b.tekst === "Andere lessen" && (!uit[i + 1] || uit[i + 1].soort === "kop")));
}

export function alsTekst(vakken, opties, themasVoor = () => [], { titel } = {}) {
  const tekst = [], html = [];
  if (titel) { tekst.push(titel, ""); html.push("<p><b>" + esc(titel) + "</b></p>"); }
  vakken.forEach((v, vi) => {
    if (vi > 0) tekst.push("");
    tekst.push(v.naam.toUpperCase());
    html.push("<p><b>" + esc(v.naam.toUpperCase()) + "</b></p>");
    let lijst = null;
    const sluit = () => { if (lijst !== null) { html.push("</ul>"); lijst = null; } };
    for (const b of blokken(v, opties, themasVoor(v))) {
      if (b.soort === "punt") {
        tekst.push("  ".repeat(b.niveau || 0) + "- " + b.tekst);
        if (lijst === null) { html.push("<ul>"); lijst = 0; }
        html.push("<li" + (b.niveau ? ' style="margin-left:24px"' : "") + ">" + esc(b.tekst) + "</li>");
        continue;
      }
      sluit();
      if (b.soort === "kop") { tekst.push(b.tekst); html.push("<p><u>" + esc(b.tekst) + "</u></p>"); }
      else if (b.soort === "label") { tekst.push(b.tekst); html.push("<p><i>" + esc(b.tekst) + "</i></p>"); }
      else { tekst.push(b.tekst); html.push("<p>" + esc(b.tekst) + "</p>"); }
    }
    sluit();
  });
  return { tekst: tekst.join("\n"), html: html.join("") };
}

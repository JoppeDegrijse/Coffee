// Coffee! – je eigen gegevens (to-do's …): lokaal bijgehouden en bewaard in je Drive.
// Werk je op laptop en gsm, dan worden de versies samengevoegd (per to-do wint de laatste wijziging).
import * as G from "./google.js";
import * as T from "./todo.js";

const LOKAAL = "coffee_gegevens";
const t = { data: T.LEEG(), id: null, basisVersie: null, bezig: false, vuil: false, status: "", timer: null, teller: 0 };
const luisteraars = new Set();

export const data = () => t.data;
export const status = () => t.status;
export function opWijziging(cb) { luisteraars.add(cb); return () => luisteraars.delete(cb); }
const meld = (wat) => luisteraars.forEach(cb => { try { cb(wat); } catch (e) { console.error(e); } });

function bewaarLokaal() {
  try { localStorage.setItem(LOKAAL, JSON.stringify({ data: t.data, id: t.id, basisVersie: t.basisVersie, vuil: t.vuil })); } catch (e) { /* vol of privé */ }
}

export async function laad() {
  let lokaal = null;
  try { lokaal = JSON.parse(localStorage.getItem(LOKAAL) || "null"); } catch (e) { /* leeg */ }
  if (lokaal) Object.assign(t, { data: lokaal.data || T.LEEG(), id: lokaal.id, basisVersie: lokaal.basisVersie, vuil: !!lokaal.vuil });
  try {
    const b = await G.gegevensBestand();
    if (b.id) {
      const op = await G.leesGegevens(b.id);
      const samen = t.vuil ? T.samenvoegen(op, t.data) : T.samenvoegen(t.data.todos.length && t.id === b.id ? t.data : T.LEEG(), op);
      t.data = samen; t.id = b.id; t.basisVersie = b.versie;
    } else {
      t.id = null; t.basisVersie = null;
      if (t.data.todos.length) t.vuil = true;
    }
    t.status = "ok";
  } catch (e) {
    t.status = "fout";
    console.warn("Gegevens laden mislukt", e);
  }
  bewaarLokaal();
  if (t.vuil) planBewaren();
  meld("geladen");
}

// ---------- Ongedaan maken ----------
// Bij elke wijziging onthoudt Coffee! hoe de gewijzigde items er vóór de wijziging uitzagen (per lijst en id).
// Ongedaan maken zet die items terug (met een nieuw tijdstip 'gewijzigd', zodat het ook op je andere toestel doorkomt);
// een nieuw item wordt dan als "verwijderd" gemarkeerd. Opnieuw doen werkt op dezelfde manier, in de andere richting.
// Enkel je eigen gegevens (Drive-bestand), niet wat Coffee! in je Google Doc schrijft.
const MAX_STAPPEN = 50;
const gesch = { terug: [], vooruit: [], bezig: false };
const NAMEN = { todos: ["to-do", "to-do's"], herinneringen: ["herinnering", "herinneringen"], leerlingen: ["leerling", "leerlingen"],
  toetsen: ["toets", "toetsen"], notities: ["notitie", "notities"], huiswerk: ["huistaak", "huistaken"], themas: ["thema", "thema's"],
  instellingen: ["instelling", "instellingen"], stempels: ["stempel", "stempels"], stempelkaarten: ["stempelkaart", "stempelkaarten"] };

function momentopname(data) {
  const m = new Map();
  for (const k of T.VERZAMELINGEN) {
    const per = new Map();
    for (const x of data[k] || []) if (x && x.id != null) per.set(x.id, JSON.stringify(x));
    m.set(k, per);
  }
  return m;
}
// Wat veranderde er tussen de momentopname en nu? → [{ k, id, voor (tekst of null), na (tekst of null) }]
function verschil(voor, data) {
  const uit = [];
  for (const k of T.VERZAMELINGEN) {
    const oud = voor.get(k) || new Map();
    const gezien = new Set();
    for (const x of data[k] || []) {
      if (!x || x.id == null) continue;
      gezien.add(x.id);
      const na = JSON.stringify(x);
      if (oud.get(x.id) !== na) uit.push({ k, id: x.id, voor: oud.has(x.id) ? oud.get(x.id) : null, na });
    }
    for (const [id, tekst] of oud) if (!gezien.has(id)) uit.push({ k, id, voor: tekst, na: null });
  }
  return uit;
}
// Korte omschrijving, bv. "to-do verwijderd" of "3 stempels aangepast"
function omschrijf(wijz) {
  const k = wijz[0].k, zelfde = wijz.every(w => w.k === k);
  const naam = NAMEN[k] || [k, k];
  const wat = (w) => {
    const v = w.voor && JSON.parse(w.voor), n = w.na && JSON.parse(w.na);
    if (!v || v.verwijderd) return n && !n.verwijderd ? "toegevoegd" : "aangepast";
    if (!n || n.verwijderd) return "verwijderd";
    if (k === "todos" && !v.klaar && n.klaar) return "afgevinkt";
    return "aangepast";
  };
  const acties = new Set(wijz.map(wat));
  const actie = acties.size === 1 ? [...acties][0] : "aangepast";
  if (!zelfde) return "wijziging";
  return wijz.length === 1 ? naam[0] + " " + actie : wijz.length + " " + naam[1] + " " + actie;
}
function zetTerug(data, wijz, richting) {
  const nuTijd = Date.now();
  for (const w of wijz) {
    const doelTekst = richting === "terug" ? w.voor : w.na;
    const lijst = data[w.k] = data[w.k] || [];
    const i = lijst.findIndex(x => x && x.id === w.id);
    if (doelTekst == null) {
      // het item bestond toen nog niet: als verwijderd markeren (zo verdwijnt het ook op je andere toestel)
      if (i >= 0) lijst[i] = { ...lijst[i], verwijderd: true, gewijzigd: nuTijd };
    } else {
      const item = { ...JSON.parse(doelTekst), gewijzigd: nuTijd };
      if (i >= 0) lijst[i] = item; else lijst.push(item);
    }
  }
}
const ongedaanLuisteraars = new Set();
export function opGeschiedenis(cb) { ongedaanLuisteraars.add(cb); return () => ongedaanLuisteraars.delete(cb); }
const meldGeschiedenis = (soort, stap) => ongedaanLuisteraars.forEach(cb => { try { cb(soort, stap); } catch (e) { console.error(e); } });
export const kanOngedaan = () => gesch.terug.length > 0;
export const kanOpnieuw = () => gesch.vooruit.length > 0;
export const laatsteStap = () => gesch.terug[gesch.terug.length - 1] || null;

function onthoud(voor, opties) {
  const wijz = verschil(voor, t.data);
  if (!wijz.length) return null;
  const nuTijd = Date.now();
  const vorige = gesch.terug[gesch.terug.length - 1];
  const sleutels = (ws) => ws.map(w => w.k + "|" + w.id).sort().join(",");
  // snel na elkaar hetzelfde item aanpassen (bv. typen in een veld) = één stap
  if (vorige && !opties.apart && nuTijd - vorige.tijd < 1500 && sleutels(vorige.wijz) === sleutels(wijz)) {
    vorige.wijz = vorige.wijz.map(v => ({ ...v, na: wijz.find(w => w.k === v.k && w.id === v.id).na }));
    vorige.tijd = nuTijd;
    vorige.label = opties.label || omschrijf(vorige.wijz);
  } else {
    gesch.terug.push({ wijz, tijd: nuTijd, label: opties.label || omschrijf(wijz) });
    if (gesch.terug.length > MAX_STAPPEN) gesch.terug.shift();
  }
  gesch.vooruit = [];
  return gesch.terug[gesch.terug.length - 1];
}

// Ongedaan maken / opnieuw doen. Geeft de omschrijving van de stap terug (of null als er niets is).
export function ongedaan() { return stap("terug"); }
export function opnieuw() { return stap("vooruit"); }
function stap(richting) {
  const van = richting === "terug" ? gesch.terug : gesch.vooruit;
  const naar = richting === "terug" ? gesch.vooruit : gesch.terug;
  const s = van.pop();
  if (!s) return null;
  zetTerug(t.data, s.wijz, richting);
  naar.push({ ...s, tijd: 0 });
  t.teller++;
  t.vuil = true;
  bewaarLokaal();
  meld("gewijzigd");
  meldGeschiedenis(richting === "terug" ? "ongedaan" : "opnieuw", s);
  planBewaren();
  return s.label;
}

// Wijzig de gegevens: fn krijgt het gegevensobject en past het aan.
// opties.label = eigen omschrijving voor "ongedaan maken"; opties.apart = nooit samenvoegen met de vorige stap.
// Geeft de stap terug (met .label) als er iets veranderde, anders null.
export function wijzig(fn, opties = {}) {
  const voor = momentopname(t.data);
  fn(t.data);
  const s = onthoud(voor, opties);
  if (!s) { meld("gewijzigd"); return null; }
  t.teller++;
  t.vuil = true;
  bewaarLokaal();
  meld("gewijzigd");
  meldGeschiedenis("nieuw", s);
  planBewaren();
  return s;
}

function planBewaren(ms = 800) {
  clearTimeout(t.timer);
  t.timer = setTimeout(bewaar, ms);
}

async function bewaar() {
  if (t.bezig) return planBewaren();
  if (!G.isAangemeld()) { t.status = "offline"; meld("status"); return; }
  t.bezig = true; t.status = "bezig"; meld("status");
  try {
    if (t.id) {
      const versie = await G.gegevensVersie(t.id);
      if (versie !== t.basisVersie) t.data = T.samenvoegen(await G.leesGegevens(t.id), t.data);
    } else {
      const b = await G.gegevensBestand();   // misschien intussen op een ander toestel aangemaakt
      if (b.id) { t.data = T.samenvoegen(await G.leesGegevens(b.id), t.data); t.id = b.id; }
    }
    const teBewaren = T.opruimen(t.data);
    const teller = t.teller;
    t.vuil = false;
    const r = await G.schrijfGegevens(t.id, teBewaren);
    t.id = r.id; t.basisVersie = r.versie;
    // Werd er tijdens het schrijven iets gewijzigd (bv. snel na elkaar stempels), dan die wijzigingen houden;
    // ze worden meteen daarna ook bewaard (vuil staat dan weer aan).
    t.data = teller === t.teller ? teBewaren : T.samenvoegen(teBewaren, t.data);
    t.status = "ok";
  } catch (e) {
    t.vuil = true; t.status = "fout";
    console.warn("Bewaren mislukt", e);
    planBewaren(15000);
  } finally {
    t.bezig = false;
    bewaarLokaal();
    meld("status");
  }
}

// Controleren of er op een ander toestel iets veranderde (bv. als je Coffee! terug opent)
export async function ververs() {
  if (!t.id || t.vuil || t.bezig || !G.isAangemeld()) return false;
  try {
    const versie = await G.gegevensVersie(t.id);
    if (versie === t.basisVersie) return false;
    t.data = T.samenvoegen(t.data, await G.leesGegevens(t.id));
    t.basisVersie = versie;
    bewaarLokaal();
    meld("geladen");
    return true;
  } catch (e) { return false; }
}

// Bij afmelden: de kopie op dit toestel wissen (het bestand in je Drive blijft)
export function wisLokaal() {
  clearTimeout(t.timer);
  try { localStorage.removeItem(LOKAAL); } catch (e) { /* niets */ }
  Object.assign(t, { data: T.LEEG(), id: null, basisVersie: null, vuil: false, status: "" });
  gesch.terug = []; gesch.vooruit = [];
  meldGeschiedenis("leeg", null);
}
export const heeftOnbewaard = () => t.vuil || t.bezig;

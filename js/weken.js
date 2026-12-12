// Coffee! – datumlogica: weken uit bestandsnamen, huidig lesuur, vorige les in een reeks, zwemritme.

const MAANDEN = {
  januari: 0, jan: 0, februari: 1, feb: 1, maart: 2, mrt: 2, april: 3, apr: 3, mei: 4,
  juni: 5, jun: 5, juli: 6, jul: 6, augustus: 7, aug: 7, september: 8, sep: 8, sept: 8,
  oktober: 9, okt: 9, november: 10, nov: 10, december: 11, dec: 11
};
const DAG_MS = 24 * 60 * 60 * 1000;

export function middernacht(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
export function maandagVan(d) {
  const x = middernacht(d);
  const dag = (x.getDay() + 6) % 7;          // maandag = 0
  x.setDate(x.getDate() - dag);
  return x;
}
export function plusDagen(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
export function isoDatum(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
export function vanIso(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }

// "Week 16 november" → maandag van die week (het jaar wordt gekozen dichtst bij 'nu')
export function weekUitNaam(naam, nu = new Date()) {
  const m = naam.toLowerCase().match(/week\s+(\d{1,2})\s+([a-z]+)/);
  if (!m || !(m[2] in MAANDEN)) return null;
  const dag = parseInt(m[1], 10), maand = MAANDEN[m[2]];
  let beste = null;
  for (const jaar of [nu.getFullYear() - 1, nu.getFullYear(), nu.getFullYear() + 1]) {
    const d = new Date(jaar, maand, dag);
    if (d.getMonth() !== maand) continue;     // ongeldige datum
    if (!beste || Math.abs(d - nu) < Math.abs(beste - nu)) beste = d;
  }
  if (!beste) return null;
  // valt de datum in het weekend, dan bedoel je de week die erop volgt
  if (beste.getDay() === 0) return plusDagen(beste, 1);
  if (beste.getDay() === 6) return plusDagen(beste, 2);
  return maandagVan(beste);
}

// Voor mappen van een ander schooljaar: "Week 17 november" in schooljaar 2025–2026 → maandag 17/11/2025.
// augustus–december horen bij het beginjaar, januari–juli bij het jaar erna.
export function weekUitNaamInSchooljaar(naam, beginjaar) {
  const m = naam.toLowerCase().match(/week\s+(\d{1,2})\s+([a-z]+)/);
  if (!m || !(m[2] in MAANDEN)) return null;
  const dag = parseInt(m[1], 10), maand = MAANDEN[m[2]];
  const d = new Date(maand >= 7 ? beginjaar : beginjaar + 1, maand, dag);
  if (d.getMonth() !== maand) return null;
  if (d.getDay() === 0) return plusDagen(d, 1);
  if (d.getDay() === 6) return plusDagen(d, 2);
  return maandagVan(d);
}

// Dagdocumenten (agenda met één document per dag): "1 september" of "Maandag 1 september" → die datum
// in schooljaar beginjaar–beginjaar+1 (null als het geen dagdocument is of in het weekend valt)
export function dagUitNaamInSchooljaar(naam, beginjaar) {
  const m = naam.toLowerCase().trim().match(/^(?:(?:maan|dins|woens|donder|vrij|zater|zon)dag\s+)?(\d{1,2})\s+([a-z]+)\b/);
  if (!m || !(m[2] in MAANDEN)) return null;
  const dag = parseInt(m[1], 10), maand = MAANDEN[m[2]];
  const d = new Date(maand >= 7 ? beginjaar : beginjaar + 1, maand, dag);
  if (d.getMonth() !== maand || d.getDay() === 0 || d.getDay() === 6) return null;
  return d;
}

// Beginjaar van het schooljaar uit een mappad, bv. "Schoolnaam / SCHOOLJAAR 25 - 26 / AGENDA" → 2025 (null als er geen staat)
export function schooljaarUitPad(pad) {
  const m = (pad || "").match(/(?:^|\D)(\d{2}|\d{4})\s*[-–\/]\s*(\d{2}|\d{4})(?:\D|$)/);
  if (!m) return null;
  const a = parseInt(m[1], 10), b = parseInt(m[2], 10);
  const begin = a < 100 ? 2000 + a : a, eind = b < 100 ? 2000 + b : b;
  return eind === begin + 1 && begin > 2000 && begin < 2100 ? begin : null;
}

// Beginjaar van het schooljaar waarin een datum valt
export function schooljaarVan(d) { return d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; }

export function weekVoorDatum(weken, datum) {
  const ma = maandagVan(datum).getTime();
  return weken.find(w => w.maandag.getTime() === ma) || null;
}

export function minutenVan(d) { return d.getHours() * 60 + d.getMinutes(); }
export function tijdTekst(min) {
  if (min == null) return "";
  return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");
}

// Zoekt het huidige en volgende blok van een dag op een bepaald tijdstip
export function huidigBlok(dag, nuMin) {
  if (!dag) return { huidig: null, volgende: null };
  const rijen = dag.rijen.filter(r => r.start != null);
  const huidig = rijen.find(r => nuMin >= r.start && nuMin < r.eind) || null;
  const volgende = rijen.find(r => r.start > nuMin && r !== huidig) || null;
  return { huidig, volgende };
}

// ---------- Vorige les in dezelfde reeks ----------
export function vakSleutel(vak) { return (vak || "").toLowerCase().replace(/[\s.]/g, ""); }

// "VLL kern 7 dag 14" → "vll kern", "WK2, blok 2 les 11" → "wk", "thema 3 les 11: …" → "thema"
export function reeksSleutel(onderwerp) {
  const t = (onderwerp || "").toLowerCase();
  const m = t.match(/^(.*?)\d/);
  if (!m) return null;
  const s = m[1].replace(/[^a-zà-ÿ ]/g, " ").replace(/\s+/g, " ").trim();
  return s.length >= 2 ? s : null;
}

const NIETSZEGGEND = /^(idem|vervolg\b|zie\b)/i;

// lessen = [{ datum, rij }] gesorteerd op tijd; zoekt de vorige les vóór 'huidige'
export function vorigeLes(lessen, huidige) {
  const vak = vakSleutel(huidige.rij.vak);
  if (!vak) return null;
  const tijdstip = huidige.datum.getTime() + (huidige.rij.start || 0) * 60000;
  const eerder = lessen.filter(l =>
    vakSleutel(l.rij.vak) === vak && !l.rij.idem &&
    l.datum.getTime() + (l.rij.start || 0) * 60000 < tijdstip &&
    l.rij.onderwerp && !NIETSZEGGEND.test(l.rij.onderwerp)
  );
  if (!eerder.length) return null;
  const reeks = reeksSleutel(huidige.rij.onderwerp);
  if (reeks) {
    const zelfdeReeks = eerder.filter(l => reeksSleutel(l.rij.onderwerp) === reeks);
    if (zelfdeReeks.length) return { ...zelfdeReeks[zelfdeReeks.length - 1], zelfdeReeks: true };
  }
  return { ...eerder[eerder.length - 1], zelfdeReeks: false };
}

// Volgend lesonderwerp in een reeks: "VLL kern 7 dag 15: herhaling" → "VLL kern 7 dag 16"
// (laatste getal vóór de dubbelpunt + 1; de omschrijving na de dubbelpunt valt weg)
export function volgendeInReeks(onderwerp) {
  const kern = (onderwerp || "").split(":")[0].trim();
  const m = kern.match(/^(.*\D)?(\d+)(\D*)$/);
  if (!m) return null;
  return (m[1] || "") + (parseInt(m[2], 10) + 1) + (m[3] || "");
}

// ---------- Om de week (zwemmen bij ½ P, poetsen) ----------
// referentie = iso-datum van een week "aan" (bv. een zwemweek of poetsweek). Daarna wisselt het elke schoolweek af;
// vakantieweken (isVakantie(maandag) = true) tellen niet mee. Geeft true (aan), false (uit) of null (niet ingesteld).
export function isWisselweek(referentie, datum, isVakantie = () => false) {
  if (!referentie) return null;
  const ref = maandagVan(vanIso(referentie));
  const weken = Math.round((maandagVan(datum) - ref) / (7 * DAG_MS));
  const richting = weken < 0 ? -1 : 1;
  let schoolweken = 0;
  for (let i = 1; i <= Math.abs(weken); i++) {
    if (!isVakantie(plusDagen(ref, richting * i * 7))) schoolweken++;
  }
  return schoolweken % 2 === 0;
}
export const isZwemweek = isWisselweek;

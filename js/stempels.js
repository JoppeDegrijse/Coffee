// Coffee! – stempelkaart: na elke les 0, 1 of 2 stempels per leerling.
//
// Een kaart heeft 60 vakjes. Elk 5e vakje is donker: daar mag je een snoepje nemen.
// Het laatste vakje (het zonnetje) is de verrassingsdoos. Daarna begint automatisch een nieuwe kaart;
// stempels die "over" zijn, komen meteen op de nieuwe kaart.
//
// stempel      = { id, leerlingId, aantal: 1 | 2, op: tijdstip (ms), datum: "YYYY-MM-DD", les?, gewijzigd, verwijderd? }
// stempelkaart = { id: leerlingId, pion?, kleur?, meedoen?: true | false, start?: aantal stempels bij de opstart, gewijzigd }
// De stand van een leerling wordt altijd berekend uit zijn stempels: zo kan je eender welke stempel terug wissen.

export const VAKJES = 60;
export const DONKER_ELKE = 5;

export const PIONNEN = ["🐶", "🐱", "🦊", "🐼", "🐸", "🐵", "🦁", "🐯", "🐨", "🐰", "🐻", "🐷", "🦄", "🐙", "🦖", "🐢",
  "🐝", "🦉", "🐧", "🐬", "🐞", "🦋", "🐳", "🐲", "🚀", "⚽", "🏎️", "🚜", "🌈", "⭐", "🍕", "🤖"];
export const PION_KLEUREN = ["#e8553d", "#f39c32", "#f2c94c", "#4caf6a", "#2f9fd8", "#5b6ee1", "#a05ad6", "#e45d9b", "#8a6a4f", "#4a5560"];

const nieuwId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const hash = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) | 0; return Math.abs(x); };

export const isDonker = (vakje) => vakje % DONKER_ELKE === 0 && vakje < VAKJES;
export const isEinde = (vakje) => vakje === VAKJES;

// ---------- Kaart (pion, wie doet mee) ----------
export function kaartVan(g, leerlingId) {
  const k = (g.stempelkaarten || []).find(x => x.id === leerlingId && !x.verwijderd) || {};
  const n = hash(leerlingId);
  return { id: leerlingId, pion: k.pion || PIONNEN[n % PIONNEN.length], kleur: k.kleur || PION_KLEUREN[n % PION_KLEUREN.length], meedoen: k.meedoen, start: Math.max(0, Number(k.start) || 0) };
}
export function zetKaart(g, leerlingId, velden) {
  g.stempelkaarten = g.stempelkaarten || [];
  let k = g.stempelkaarten.find(x => x.id === leerlingId);
  if (!k) { k = { id: leerlingId }; g.stempelkaarten.push(k); }
  delete k.verwijderd;
  Object.assign(k, velden, { gewijzigd: Date.now() });
}

// Standaard doet de klasgroep mee; je kan dat per leerling aanpassen
export const doetMee = (g, l) => { const k = kaartVan(g, l.id); return k.meedoen != null ? k.meedoen : (l.groepen || []).includes("klas"); };
// groep = "klas" (iedereen met een stempelkaart), "taal" of "rekenen" (enkel wie ook in die groep zit)
export const deelnemers = (g, leerlingen, groep = "klas") =>
  leerlingen.filter(l => doetMee(g, l) && (groep === "klas" || (l.groepen || []).includes(groep)));

// ---------- Stempels ----------
export const alleStempels = (g) => (g.stempels || []).filter(s => !s.verwijderd).sort((a, b) => a.op - b.op);
export const stempelsVan = (g, leerlingId) => alleStempels(g).filter(s => s.leerlingId === leerlingId);
// Totaal = startwaarde (stempels van de papieren kaart) + alle gegeven stempels
export const totaal = (g, leerlingId) => kaartVan(g, leerlingId).start + stempelsVan(g, leerlingId).reduce((s, x) => s + (Number(x.aantal) || 0), 0);
export const heeftStartwaarden = (g) => (g.stempelkaarten || []).some(k => !k.verwijderd && k.start != null);

export function nieuweStempel(leerlingId, aantal, { datum, les = "", op = Date.now() } = {}) {
  const x = { id: nieuwId(), leerlingId, aantal, op, datum, gewijzigd: Date.now() };
  if (les) x.les = les;
  return x;
}
export function verwijder(g, id) {
  const x = (g.stempels || []).find(s => s.id === id);
  if (x) { x.verwijderd = true; x.gewijzigd = Date.now(); }
}

// Stand bij een totaal aantal stempels.
// positie = aantal gevulde vakjes op de huidige kaart (0 = pion op START). Een net volle kaart blijft
// zichtbaar (positie 60) tot de volgende stempel; die komt op een nieuwe kaart.
export function stand(t) {
  if (t > 0 && t % VAKJES === 0) return { kaart: t / VAKJES, positie: VAKJES, volle: t / VAKJES };
  const volle = Math.floor(t / VAKJES);
  return { kaart: volle + 1, positie: t % VAKJES, volle };
}

// Alle stapjes van totaal 'van' naar 'tot', elk met het vakje waarop de pion landt
export function stappen(van, tot) {
  const uit = [];
  for (let t = van + 1; t <= tot; t++) {
    const vakje = ((t - 1) % VAKJES) + 1;
    uit.push({ totaal: t, vakje, kaart: Math.ceil(t / VAKJES), beloning: isEinde(vakje) ? "doos" : isDonker(vakje) ? "snoep" : null });
  }
  return uit;
}

// Volle kaarten die een leerling haalde tussen twee datums ("YYYY-MM-DD", beide inbegrepen), bv. om op vrijdag
// te zien wie mag grabbelen. Per volle kaart: { kaart: kaartnummer, datum } van de stempel die de kaart vol maakte.
// De startwaarde (papieren kaart) telt mee als vertrekpunt, maar levert zelf geen volle kaarten op.
export function volleKaartenTussen(g, leerlingId, van, tot) {
  let t = kaartVan(g, leerlingId).start;
  const uit = [];
  for (const x of stempelsVan(g, leerlingId)) {
    const voor = t; t += Number(x.aantal) || 0;
    for (let k = Math.floor(voor / VAKJES) + 1; k * VAKJES <= t; k++)
      if (x.datum >= van && x.datum <= tot) uit.push({ kaart: k, datum: x.datum });
  }
  return uit;
}

// Hoeveel stempels nog tot het volgende snoepje en tot de verrassingsdoos
export function nogTot(positie) {
  const p = positie >= VAKJES ? 0 : positie;
  const volgendDonker = Math.floor(p / DONKER_ELKE) * DONKER_ELKE + DONKER_ELKE;
  return { snoep: volgendDonker < VAKJES ? volgendDonker - p : null, doos: VAKJES - p };
}

// ---------- Lay-out van de kaart (zoals de papieren kaart) ----------
// Coördinaten in "breedte-eenheden": x van 0 tot 100, y van 0 tot HOOGTE.
// 6 rijen van 8 vakjes met telkens een vakje in de bocht, dan een laatste rij van 5 en het zonnetje.
export const HOOGTE = 116;
export const DIAMETER = 8.4;
export const START = { x: 9, y: 6.5 };
export function layout() {
  const uit = [];
  const rijY = (r) => 13 + r * 14.8;
  const golf = (x, r) => 1.4 * Math.sin((x / 100) * Math.PI * 2 + r * 1.3);
  const xs = (n) => Array.from({ length: n }, (_, i) => 18 + i * (64 / 7));
  for (let r = 0; r < 7; r++) {
    let rij = r < 6 ? xs(8) : xs(5);
    if (r % 2) rij = rij.reverse();
    for (const x of rij) uit.push({ x, y: rijY(r) + golf(x, r) });
    if (r < 6) { const x = r % 2 ? 10 : 90; uit.push({ x, y: (rijY(r) + rijY(r + 1)) / 2 }); }
  }
  uit.push({ x: 76, y: rijY(6), groot: true });
  return uit.map((p, i) => ({ ...p, vakje: i + 1, donker: isDonker(i + 1), einde: isEinde(i + 1) }));
}

// Willekeurige volgorde voor een ronde na de les (Fisher-Yates)
export function schud(lijst, rnd = Math.random) {
  const uit = [...lijst];
  for (let i = uit.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [uit[i], uit[j]] = [uit[j], uit[i]]; }
  return uit;
}

// ---------- Werelden (dec. 2026) ----------
// Om de 2 volle kaarten reist de pion naar een nieuwe wereld; hoe verder, hoe spectaculairder.
// De wereld volgt uit het kaartnummer (dus ook uit de startwaarde van de papieren kaart): niets extra te bewaren.
// Tekeningen: Canva, uitgeknipt naar icons/werelden/*.webp. Enkel op de grote kaart van het kind zelf.
export const KAARTEN_PER_WERELD = 2;
// stempel = teken in een gestempeld vakje; effect = bewegende details (enkel zonder "minder beweging"); deeltjes = confetti bij de nieuwe wereld
export const WERELDEN = [
  { id: "klassiek", stempel: "★", naam: "de Stempelwereld", kort: "Stempelwereld", emoji: "⭐", deeltjes: ["⭐", "✨", "🍬"] },
  { id: "jungle", stempel: "🍃", naam: "de Jungle", kort: "Jungle", emoji: "🌴", deeltjes: ["🌴", "🦜", "🍌", "🐒"], effect: "blaadjes" },
  { id: "woestijn", stempel: "🌵", naam: "de Woestijn", kort: "Woestijn", emoji: "🏜️", deeltjes: ["🌵", "🐪", "☀️", "🦂"], effect: "zand", pionnen: ["🐪", "🦂", "🦎", "🧞"] },
  { id: "onderwater", stempel: "🐟", naam: "de Onderwaterwereld", kort: "Onderwaterwereld", emoji: "🐠", deeltjes: ["🐠", "🐙", "🐚", "🫧"], effect: "bubbels", pionnen: ["🦈", "🐠", "🦀", "🐡"] },
  { id: "paddenstoelen", stempel: "🍄", naam: "het Paddenstoelenbos", kort: "Paddenstoelenbos", emoji: "🍄", deeltjes: ["🍄", "✨", "🧚", "🌿"], effect: "vuurvliegjes", pionnen: ["🧚", "🍄", "🐌", "🦔"] },
  { id: "ijs", stempel: "❄️", naam: "de IJswereld", kort: "IJswereld", emoji: "❄️", deeltjes: ["❄️", "🐧", "⛄", "💎"], effect: "sneeuw", pionnen: ["⛄", "🦭", "🦌", "🧊"] },
  { id: "lava", stempel: "🔥", naam: "de Lavawereld", kort: "Lavawereld", emoji: "🌋", deeltjes: ["🌋", "🔥", "🐉", "🥚"], effect: "vonken", pionnen: ["🐉", "🦕", "🌋", "☄️"] },
  { id: "ruimte", stempel: "🪐", naam: "de Ruimte", kort: "Ruimte", emoji: "🚀", deeltjes: ["🚀", "🪐", "🌟", "👽"], effect: "sterren", pionnen: ["👽", "🛸", "🌙", "🌠"] },
  { id: "goud", stempel: "💎", naam: "het Gouden Rijk", kort: "Gouden Rijk", emoji: "👑", deeltjes: ["👑", "💎", "🌈", "🏰"], effect: "glitter", pionnen: ["👑", "💎", "🏆", "🧙"] },
];
// Pionnen vrijspelen (dec. 2026, vanaf de Woestijn): elke wereld met "pionnen" geeft er nieuwe bij.
export const nieuwePionnen = (index) => (WERELDEN[index] && WERELDEN[index].pionnen) || [];
// Alle pionnen waaruit een leerling in wereld 'index' mag kiezen: de gewone + die van alle gehaalde werelden
export const pionnenVoor = (index) => [...PIONNEN, ...WERELDEN.slice(0, index + 1).flatMap(w => w.pionnen || [])];
// Index van de wereld voor een kaartnummer (kaart 1–3 = 0, 4–6 = 1 …); na de laatste wereld blijf je daar
export const wereldIndex = (kaartNr) => Math.min(WERELDEN.length - 1, Math.floor((Math.max(1, kaartNr) - 1) / KAARTEN_PER_WERELD));
export const wereldVan = (kaartNr) => WERELDEN[wereldIndex(kaartNr)];
// Eerste kaartnummer van een wereld
export const eersteKaart = (index) => index * KAARTEN_PER_WERELD + 1;
// Voorproefje: de volgende wereld en hoeveel kaarten nog vol moeten (0 = de volgende stempel opent hem)
export function volgendeWereld(st) {
  const i = wereldIndex(st.kaart);
  if (i >= WERELDEN.length - 1) return null;
  return { wereld: WERELDEN[i + 1], index: i + 1, nogKaarten: (i + 1) * KAARTEN_PER_WERELD - st.volle };
}

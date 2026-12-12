// Coffee! – aanmelden bij Google en praten met Drive en Docs.
import { verzamelDagen, verzamelDagenDocx, gezieneKleuren, WEEKDAGEN } from "./parser.js";
import { celVerzoeken, veldenNaarRegels } from "./bewerken.js";

const SCOPES = ["https://www.googleapis.com/auth/drive", "https://www.googleapis.com/auth/documents"];
// Google Agenda (enkel lezen) vraagt Coffee! pas als je het aanzet in Instellingen → Google Agenda
const AGENDA_SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
const AGENDA_SLEUTEL = "coffee_agenda_aan";
export const agendaAan = () => { try { return localStorage.getItem(AGENDA_SLEUTEL) === "1"; } catch (e) { return false; } };
export function zetAgenda(aan) { bewaar(AGENDA_SLEUTEL, aan ? "1" : null); if (!aan && token) { token.agenda = false; bewaar(TOKEN_SLEUTEL, token); } }
const gevraagdeScopes = () => SCOPES.concat(agendaAan() ? [AGENDA_SCOPE] : []);
// Gaf je toestemming voor je Google Agenda (bij de laatste aanmelding)?
export const agendaToegestaan = () => !!(token && token.agenda);
let agendaGeweigerd = false;
export const agendaWerdGeweigerd = () => { const x = agendaGeweigerd; agendaGeweigerd = false; return x; };
export const MAP_TYPE = "application/vnd.google-apps.folder";
export const DOC_TYPE = "application/vnd.google-apps.document";
export const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const TOKEN_SLEUTEL = "coffee_token";
const HINT_SLEUTEL = "coffee_account";   // je e-mailadres, zodat Google niet telkens vraagt welk account
// localStorage: de sleutel blijft bewaard als je het tabblad of de browser sluit (tot hij na ± 1 uur verloopt)
const bewaar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); } catch (e) { /* privémodus */ } };

let tokenClient = null;
let token = null;          // { access_token, verloopt }
let wachtend = null;       // { resolve, reject }

export class AanmeldFout extends Error {}
export class ConflictFout extends Error {}

// ---------- Aanmelden ----------
// Wacht op het aanmeldscript van Google (max. 10 s: zonder internet start Coffee! met de bewaarde gegevens)
function wachtOpGoogle() {
  return new Promise((resolve, reject) => {
    const tot = Date.now() + 10000;
    const kijk = () => (window.google && google.accounts && google.accounts.oauth2) ? resolve()
      : Date.now() > tot ? reject(new AanmeldFout("Geen verbinding met Google. Controleer je internet.")) : setTimeout(kijk, 100);
    kijk();
  });
}

export async function initAanmelden(clientId) {
  await wachtOpGoogle();
  const hint = localStorage.getItem(HINT_SLEUTEL) || undefined;
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: gevraagdeScopes().join(" "),
    include_granted_scopes: true,
    login_hint: hint,
    callback: (resp) => {
      const w = wachtend; wachtend = null;
      if (!w) return;
      if (resp.error) return w.reject(new AanmeldFout(resp.error_description || resp.error));
      if (!google.accounts.oauth2.hasGrantedAllScopes(resp, ...SCOPES)) {
        return w.reject(new AanmeldFout("Je gaf niet alle toestemmingen. Vink zowel Drive als Docs aan."));
      }
      token = { access_token: resp.access_token, verloopt: Date.now() + (Number(resp.expires_in) - 120) * 1000,
                agenda: google.accounts.oauth2.hasGrantedAllScopes(resp, AGENDA_SCOPE) };
      // Agenda gevraagd maar niet aangevinkt: weer uitzetten, anders vraagt Google het bij elke vernieuwing opnieuw
      if (agendaAan() && !token.agenda) { bewaar(AGENDA_SLEUTEL, null); agendaGeweigerd = true; }
      bewaar(TOKEN_SLEUTEL, token);
      w.resolve();
    },
    error_callback: (err) => {
      const w = wachtend; wachtend = null;
      if (!w) return;
      const uitleg = err && err.type === "popup_failed_to_open"
        ? "Het aanmeldvenster kon niet openen. Sta pop-ups toe voor deze pagina."
        : err && err.type === "popup_closed" ? "Het aanmeldvenster werd gesloten." : "Aanmelden mislukt.";
      w.reject(new AanmeldFout(uitleg));
    }
  });
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_SLEUTEL) || sessionStorage.getItem(TOKEN_SLEUTEL) || "null");
    if (t && t.verloopt > Date.now()) token = t;
  } catch (e) { /* geen bewaard token */ }
}

export function isAangemeld() { return !!token && token.verloopt > Date.now(); }
export function wasAangemeld() { return !!localStorage.getItem(HINT_SLEUTEL); }
// Minuten tot de sleutel verloopt (negatief = al verlopen)
export function minutenGeldig() { return token ? (token.verloopt - Date.now()) / 60000 : -1; }
// Herkent de huidige sleutel (om hem niet twee keer te vernieuwen)
export function sleutelId() { return token ? token.access_token.slice(-16) : null; }
export function onthoudAccount(email) { if (email) bewaar(HINT_SLEUTEL, email); }

// Moet vanuit een klik gebeuren (Google opent een venstertje; als je al toestemming gaf, sluit het meteen weer)
let bezigMetAanmelden = null;
export function meldAan() {
  if (bezigMetAanmelden) return bezigMetAanmelden;
  if (!tokenClient) return Promise.reject(new AanmeldFout("Geen verbinding met Google. Herlaad Coffee! als je internet terug is."));
  bezigMetAanmelden = new Promise((resolve, reject) => {
    wachtend = { resolve, reject };
    const hint = localStorage.getItem(HINT_SLEUTEL);
    const scope = gevraagdeScopes().join(" ");
    tokenClient.requestAccessToken(hint ? { prompt: "", login_hint: hint, scope } : { prompt: "", scope });
  }).finally(() => { bezigMetAanmelden = null; });
  return bezigMetAanmelden;
}

export function meldAf() {
  if (token) google.accounts.oauth2.revoke(token.access_token, () => {});
  token = null;
  bewaar(TOKEN_SLEUTEL, null);
  bewaar(HINT_SLEUTEL, null);
}

// ---------- API ----------
async function verzoek(url, opties = {}) {
  if (!isAangemeld()) throw new AanmeldFout("Je aanmelding is verlopen.");
  const r = await fetch(url, { ...opties, headers: { ...(opties.headers || {}), Authorization: "Bearer " + token.access_token } });
  if (r.status === 401) { token = null; bewaar(TOKEN_SLEUTEL, null); throw new AanmeldFout("Je aanmelding is verlopen."); }
  if (!r.ok) {
    let detail = "";
    try { detail = (await r.json()).error.message; } catch (e) { /* geen JSON */ }
    const fout = new Error(detail || ("HTTP " + r.status));
    fout.status = r.status;
    throw fout;
  }
  return r;
}
const json = async (url, opties) => (await verzoek(url, opties)).json();

const DRIVE = "https://www.googleapis.com/drive/v3/";

async function lijstAlles(q, velden) {
  const alles = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q, pageSize: "200", fields: "nextPageToken,files(" + velden + ")",
      supportsAllDrives: "true", includeItemsFromAllDrives: "true", corpora: "allDrives"
    });
    if (pageToken) params.set("pageToken", pageToken);
    const res = await json(DRIVE + "files?" + params);
    alles.push(...(res.files || []));
    pageToken = res.nextPageToken || "";
  } while (pageToken);
  return alles;
}

export async function gebruiker() {
  return (await json(DRIVE + "about?fields=user(displayName,emailAddress,photoLink)")).user;
}

export async function gedeeldeDrives() {
  return (await json(DRIVE + "drives?pageSize=100&fields=drives(id,name)")).drives || [];
}

export async function submappen(id) {
  const mappen = await lijstAlles("'" + id + "' in parents and mimeType = '" + MAP_TYPE + "' and trashed = false", "id,name");
  return mappen.sort((a, b) => a.name.localeCompare(b.name, "nl"));
}

const gelijk = (a, b) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

// "Schoolnaam / SCHOOLJAAR 26 - 27 / AGENDA / MIJN MAP" → map-id
export async function zoekPad(pad) {
  const delen = pad.split("/").map(d => d.trim()).filter(Boolean);
  if (!delen.length) throw new Error("Geef een pad op.");
  let huidig;
  const drives = await gedeeldeDrives();
  const drive = drives.find(d => gelijk(d.name, delen[0]));
  if (drive) huidig = drive.id;
  else if (gelijk(delen[0], "Mijn Drive") || gelijk(delen[0], "My Drive")) huidig = "root";
  else throw new Error("Geen gedeelde drive \"" + delen[0] + "\" gevonden. Wel: " + (drives.map(d => d.name).join(", ") || "geen") + ".");
  for (const deel of delen.slice(1)) {
    const kandidaten = await submappen(huidig);
    const volgende = kandidaten.find(m => gelijk(m.name, deel));
    if (!volgende) throw new Error("Map \"" + deel + "\" niet gevonden. Wel: " + (kandidaten.map(m => m.name).join(", ") || "geen mappen") + ".");
    huidig = volgende.id;
  }
  return { id: huidig, pad: delen.join(" / ") };
}

// Alle agenda-documenten in de agendamap en de maandmappen eronder
export async function agendaBestanden(mapId) {
  const maanden = await submappen(mapId);
  const bronnen = [{ id: mapId, name: "" }].concat(maanden);
  const perMap = await Promise.all(bronnen.map(async (m) => {
    const docs = await lijstAlles("'" + m.id + "' in parents and (mimeType = '" + DOC_TYPE + "' or mimeType = '" + DOCX_TYPE +
      "') and trashed = false", "id,name,modifiedTime,mimeType,webViewLink");
    return docs.map(d => Object.assign(d, { map: m.name, mapId: m.id }));
  }));
  return perMap.flat();
}

// Alle documenten in een map en al haar submappen (tot 'diepte' niveaus diep), bv. jaar → maand → week → dag.
// Voor de extra lessenmappen, die soms anders opgebouwd zijn dan de agendamap van dit jaar.
export async function agendaBestandenDiep(mapId, diepte = 5) {
  const uit = [];
  let laag = [{ id: mapId, name: "" }];
  for (let niveau = 0; niveau <= diepte && laag.length; niveau++) {
    const perMap = await Promise.all(laag.map(async (m) => {
      const [docs, mappen] = await Promise.all([
        lijstAlles("'" + m.id + "' in parents and (mimeType = '" + DOC_TYPE + "' or mimeType = '" + DOCX_TYPE + "') and trashed = false", "id,name,modifiedTime,mimeType,webViewLink"),
        niveau < diepte ? submappen(m.id) : Promise.resolve([])]);
      for (const d of docs) uit.push(Object.assign(d, { map: m.name, mapId: m.id }));
      return mappen;
    }));
    laag = perMap.flat();
  }
  return uit;
}

// Een week uitlezen (Google Docs of Word)
export async function leesWeekBestand(bestand) {
  if (bestand.mimeType === DOCX_TYPE) {
    if (!window.JSZip) await laadScript("js/vendor/jszip.min.js");
    const r = await verzoek(DRIVE + "files/" + bestand.id + "?alt=media&supportsAllDrives=true");
    const zip = await JSZip.loadAsync(await r.arrayBuffer());
    const documentXml = await zip.file("word/document.xml").async("string");
    const relsBestand = zip.file("word/_rels/document.xml.rels");
    return verzamelDagenDocx(documentXml, relsBestand ? await relsBestand.async("string") : "");
  }
  return verzamelDagen(await json("https://docs.googleapis.com/v1/documents/" + bestand.id));
}

function laadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error("Kon " + src + " niet laden"));
    document.head.appendChild(s);
  });
}

// ---------- Schrijven ----------
const postJson = (url, body) => json(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const DOCS = "https://docs.googleapis.com/v1/documents/";

// Schrijft gewijzigde cellen van één lesuur terug. plaats = { dagIndex, rijIndex }, verwacht = rij.bron.tekst,
// velden = invulvelden, cellen = welke cellen ("vak", "inhoud", "materiaal")
export async function schrijfLes(bestand, plaats, verwacht, velden, cellen) {
  try {
    await schrijfLesMet(bestand, plaats, verwacht, velden, cellen, true);
  } catch (e) {
    // lukt een Drive-chip niet (bv. geen toegang tot dat bestand), dan als gewone link
    if (e instanceof ConflictFout || e instanceof AanmeldFout || e.status !== 400) throw e;
    await schrijfLesMet(bestand, plaats, verwacht, velden, cellen, false);
  }
}

async function schrijfLesMet(bestand, plaats, verwacht, velden, gekozen, chips) {
  const alle = veldenNaarRegels(velden, { chips });
  const regels = {};
  gekozen.forEach(k => { regels[k] = alle[k]; });
  const doc = await json(DOCS + bestand.id);
  const dagen = verzamelDagen(doc);
  const dag = dagen[plaats.dagIndex];
  const rij = dag && dag.rijen[plaats.rijIndex];
  if (!rij || !rij.bron || rij.bron.tekst !== verwacht) {
    throw new ConflictFout("Dit lesuur werd intussen in Google Docs aangepast.");
  }
  // van achter naar voor, zodat de posities van eerdere cellen kloppen
  const cellen = ["vak", "inhoud", "materiaal"].filter(k => regels[k]).sort((a, b) => rij.bron[b].start - rij.bron[a].start);
  const requests = cellen.flatMap(k => celVerzoeken(rij.bron[k], regels[k], { stijlHerstellen: k !== "vak", kleuren: gezieneKleuren }));
  if (!requests.length) return;
  await postJson(DOCS + bestand.id + ":batchUpdate", { requests, writeControl: { requiredRevisionId: doc.revisionId } });
}

// ---------- Speciale en vrije dagen in het Doc ----------
// Vrije dag: de dagtitel krijgt een tweede regel "- feestdag" (de lessen blijven staan).
// Speciale dag: de uren van dat dagdeel worden één rij: "08.40 u. - 11.55 u." | "SINT" (grijs, over de hele breedte).
// Zachte landing en middagpauze blijven staan. dagIndex = plaats van de dag in het document.
// keuze = { soort: "gewoon"|"vrij"|"speciaal", titel, deel: "dag"|"vm"|"nm" }
const GRIJS = { red: 0.718, green: 0.718, blue: 0.718 };
const MIDDAG = 12 * 60;
function zoekDag(doc, dagIndex, weekdag) {
  const dag = verzamelDagen(doc)[dagIndex];
  if (!dag || dag.weekdag !== weekdag) throw new ConflictFout("Deze dag staat niet meer op dezelfde plaats in je Google Doc. Herlaad Coffee! en probeer opnieuw.");
  return dag;
}
const celInhoud = (doc, tabelStart, rij, kolom) => {
  const tabel = doc.body.content.find(el => el.table && el.startIndex === tabelStart);
  const cel = tabel && tabel.table.tableRows[rij] && tabel.table.tableRows[rij].tableCells[kolom];
  return cel ? { start: cel.content[0].startIndex, end: cel.content[cel.content.length - 1].endIndex } : null;
};
// "08.40 u.\n-\n09.30 u." + "11.05 u. - 11.55 u." → "08.40 u.\n-\n11.55 u." (zelfde schrijfwijze als in je Doc)
function samenUur(eerste, laatste, start, eind) {
  const a = (eerste || "").match(/^([\s\S]*?\d{1,2}[.:u]\d{2}[^\n-–]*?)(\s*[-–]\s*)[\s\S]*$/);
  const b = (laatste || "").match(/[-–]\s*([\s\S]*\d{1,2}[.:u]\d{2}[\s\S]*)$/);
  if (a && b) return a[1].trim() + a[2] + b[1].trim();
  const t = (m) => String(Math.floor(m / 60)).padStart(2, "0") + "." + String(m % 60).padStart(2, "0") + " u.";
  return t(start) + " - " + t(eind);
}
export async function zetBijzondereDag(bestand, dagIndex, weekdag, keuze) {
  let doc = await json(DOCS + bestand.id);
  let dag = zoekDag(doc, dagIndex, weekdag);
  // 1. de tweede regel van de dagtitel (enkel voor een vrije dag)
  if (dag.titelBron) {
    const tb = dag.titelBron;
    const breuk = tb.tekst.search(/[\u000b]/);
    const gewenst = keuze.soort === "vrij" ? "- " + keuze.titel.trim().toLowerCase() : null;
    const huidig = breuk >= 0 ? tb.tekst.slice(breuk + 1).replace(/\n$/, "") : null;
    if (gewenst !== huidig) {
      const requests = [];
      if (breuk >= 0) requests.push({ deleteContentRange: { range: { startIndex: tb.start + breuk, endIndex: tb.end - 1 } } });
      if (gewenst) requests.push({ insertText: { location: { index: breuk >= 0 ? tb.start + breuk : tb.end - 1 }, text: "\u000b" + gewenst } });
      await postJson(DOCS + bestand.id + ":batchUpdate", { requests, writeControl: { requiredRevisionId: doc.revisionId } });
      doc = await json(DOCS + bestand.id);
      dag = zoekDag(doc, dagIndex, weekdag);
    }
  }
  if (keuze.soort !== "speciaal" || dag.tabelStart == null) return;
  // 2. speciale dag: de uren van het dagdeel samen in één rij
  const titel = keuze.titel.trim().toUpperCase();
  const blijft = (r) => r.soort === "blok" && /zachte\s*landing|middag/i.test(r.titel || "");
  const valt = (r) => r.start != null && !blijft(r) && (keuze.deel === "dag" || (keuze.deel === "vm" ? r.start < MIDDAG : r.start >= MIDDAG));
  // aaneengesloten stukken (van onder naar boven verwerken, zodat de rijnummers erboven kloppen)
  const stukken = [];
  for (const r of dag.rijen) {
    if (!valt(r)) { if (stukken.length && !stukken[stukken.length - 1].dicht) stukken[stukken.length - 1].dicht = true; continue; }
    const laatste = stukken[stukken.length - 1];
    if (laatste && !laatste.dicht && r.tabelRij <= laatste.tot + 1) { laatste.tot = Math.max(laatste.tot, r.tabelRij); laatste.rijen.push(r); }
    else stukken.push({ van: r.tabelRij, tot: r.tabelRij, rijen: [r] });
  }
  for (const stuk of stukken.reverse()) {
    const eerste = stuk.rijen[0], laatste = stuk.rijen[stuk.rijen.length - 1];
    const tabel = { index: dag.tabelStart };
    const uur = samenUur(eerste.uurTekst, laatste.uurTekst, eerste.start, laatste.eind);
    // a. rijen weg en de eerste rij over de hele breedte samenvoegen
    const a = [];
    for (let r = stuk.tot; r > stuk.van; r--) a.push({ deleteTableRow: { tableCellLocation: { tableStartLocation: tabel, rowIndex: r, columnIndex: 0 } } });
    if ((eerste.cellen || 0) > 2) a.push({ mergeTableCells: { tableRange: { tableCellLocation: { tableStartLocation: tabel, rowIndex: stuk.van, columnIndex: 1 }, rowSpan: 1, columnSpan: eerste.cellen - 1 } } });
    if (a.length) {
      await postJson(DOCS + bestand.id + ":batchUpdate", { requests: a, writeControl: { requiredRevisionId: doc.revisionId } });
      doc = await json(DOCS + bestand.id);
      dag = zoekDag(doc, dagIndex, weekdag);
    }
    // b. tekst in de twee cellen (achterste eerst) en de grijze achtergrond
    const inhoud = celInhoud(doc, dag.tabelStart, stuk.van, 1), uurCel = celInhoud(doc, dag.tabelStart, stuk.van, 0);
    if (!inhoud || !uurCel) throw new Error("De rij voor de speciale dag werd niet gevonden.");
    const b = [];
    const vervang = (c, tekst, opmaak) => {
      if (c.end - 1 > c.start) b.push({ deleteContentRange: { range: { startIndex: c.start, endIndex: c.end - 1 } } });
      b.push({ insertText: { location: { index: c.start }, text: tekst } });
      if (opmaak) {
        b.push({ updateTextStyle: { range: { startIndex: c.start, endIndex: c.start + tekst.length }, textStyle: { bold: true, italic: false, underline: false, foregroundColor: { color: { rgbColor: { red: 0, green: 0, blue: 0 } } } },
          fields: "bold,italic,underline,foregroundColor,link" } });
        b.push({ updateParagraphStyle: { range: { startIndex: c.start, endIndex: c.start + tekst.length + 1 }, paragraphStyle: { alignment: "CENTER" }, fields: "alignment" } });
        b.push({ deleteParagraphBullets: { range: { startIndex: c.start, endIndex: c.start + tekst.length + 1 } } });
      }
    };
    vervang(inhoud, titel, true);
    vervang(uurCel, uur, false);
    b.push({ updateTableCellStyle: { tableRange: { tableCellLocation: { tableStartLocation: { index: dag.tabelStart }, rowIndex: stuk.van, columnIndex: 1 }, rowSpan: 1, columnSpan: 1 },
      tableCellStyle: { backgroundColor: { color: { rgbColor: GRIJS } }, contentAlignment: "MIDDLE" }, fields: "backgroundColor,contentAlignment" } });
    await postJson(DOCS + bestand.id + ":batchUpdate", { requests: b, writeControl: { requiredRevisionId: doc.revisionId } });
    doc = await json(DOCS + bestand.id);
    dag = zoekDag(doc, dagIndex, weekdag);
  }
}

// ---------- Drive doorzoeken (voor @-koppelingen) ----------
export async function zoekBestanden(term) {
  const veilig = term.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  // enkel je eigen Drive (niet de gedeelde drives van school)
  const params = new URLSearchParams({
    q: "name contains '" + veilig + "' and 'me' in owners and trashed = false and mimeType != '" + MAP_TYPE + "'",
    pageSize: "15", fields: "files(id,name,mimeType,webViewLink,iconLink,modifiedTime)",
    corpora: "user", includeItemsFromAllDrives: "false", supportsAllDrives: "true"
  });
  const res = await json(DRIVE + "files?" + params);
  return (res.files || []).sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
}

// ---------- Nieuwe week uit het sjabloon ----------
const MAANDNAMEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];

// Naam voor een nieuwe maandmap, in dezelfde stijl als de bestaande: "1. september", "2. oktober" … (nummer volgens het
// schooljaar, september = 1) of zonder nummer als je mappen er geen hebben. Hoofdletter zoals de andere mappen.
export function maandMapNaam(mappen, maandIndex) {
  const maand = MAANDNAMEN[maandIndex];
  const plaats = (m) => (m - 8 + 12) % 12 + 1;            // september = 1, oktober = 2 … augustus = 12
  let verschuiving = null;
  for (const m of mappen) {
    const x = m.name.trim().match(/^(\d{1,2})\s*[.)-]?\s*([a-zA-Zà-ÿ]+)/);
    const i = x ? MAANDNAMEN.indexOf(x[2].toLowerCase()) : -1;
    if (i >= 0) { verschuiving = parseInt(x[1], 10) - plaats(i); break; }
  }
  const voorbeeld = mappen.map(m => m.name.trim().replace(/^\d+\s*[.)-]?\s*/, "")).filter(Boolean);
  const hoofdletter = voorbeeld.some(n => /^[A-Z]/.test(n)) && !voorbeeld.some(n => /^[a-z]/.test(n));
  const naam = hoofdletter ? maand.charAt(0).toUpperCase() + maand.slice(1) : maand;
  return verschuiving == null ? naam : (plaats(maandIndex) + verschuiving) + ". " + naam;
}

export async function maakNieuweWeek(mapId, maandag, sjabloon) {
  const maand = MAANDNAMEN[maandag.getMonth()];
  const naam = "Week " + maandag.getDate() + " " + maand;
  // maandmap zoeken of aanmaken (zelfde schrijfwijze als de bestaande mappen)
  const mappen = await submappen(mapId);
  let maandMap = mappen.find(m => m.name.toLowerCase().includes(maand));
  const gewenst = maandMapNaam(mappen, maandag.getMonth());
  if (!maandMap) {
    maandMap = await postJson(DRIVE + "files?supportsAllDrives=true&fields=id,name",
      { name: gewenst, mimeType: MAP_TYPE, parents: [mapId] });
  } else if (gewenst !== maandMap.name && /^[a-zà-ÿ]+$/i.test(maandMap.name.trim()) && /^\d/.test(gewenst)) {
    // een maandmap zonder nummer (bv. "december") krijgt het nummer zoals de andere ("4. december")
    try { maandMap = await json(DRIVE + "files/" + maandMap.id + "?supportsAllDrives=true&fields=id,name", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: gewenst }) }); }
    catch (e) { /* hernoemen lukt niet: dan gewoon in de bestaande map */ }
  }
  // bestaat de week al?
  const bestaand = await lijstAlles("'" + maandMap.id + "' in parents and trashed = false", "id,name");
  if (bestaand.some(b => b.name.trim().toLowerCase() === naam.toLowerCase())) {
    throw new Error("\"" + naam + "\" bestaat al in de map " + maandMap.name + ".");
  }
  const kopie = await postJson(DRIVE + "files/" + sjabloon.id + "/copy?supportsAllDrives=true&fields=id,name,mimeType,modifiedTime,webViewLink",
    { name: naam, mimeType: DOC_TYPE, parents: [maandMap.id] });
  // dagtitels invullen: "MAANDAG 1 OKTOBER" → "MAANDAG 30 NOVEMBER"
  const doc = await json(DOCS + kopie.id);
  const requests = [];
  for (const dag of verzamelDagen(doc)) {
    if (dag.weekdag < 0) continue;
    const datum = new Date(maandag); datum.setDate(datum.getDate() + dag.weekdag);
    const nieuw = WEEKDAGEN[dag.weekdag] + " " + datum.getDate() + " " + MAANDNAMEN[datum.getMonth()].toUpperCase();
    if (dag.titel !== nieuw) requests.push({ replaceAllText: { containsText: { text: dag.titel, matchCase: true }, replaceText: nieuw } });
  }
  if (requests.length) await postJson(DOCS + kopie.id + ":batchUpdate", { requests });
  return Object.assign(kopie, { map: maandMap.name, mapId: maandMap.id });
}

// Naam van een Drive-bestand uit een geplakte link (null als het geen Drive-link is of niet lukt)
export async function driveNaam(url) {
  const m = url.match(/\/d\/([\w-]{10,})/) || url.match(/[?&]id=([\w-]{10,})/) || url.match(/folders\/([\w-]{10,})/);
  if (!m) return null;
  try { return (await json(DRIVE + "files/" + m[1] + "?fields=name&supportsAllDrives=true")).name; } catch (e) { return null; }
}

// ---------- Coffee!-gegevens (to-do's …) in je eigen Drive: map "Coffee!" ----------
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const GEGEVENS_MAP = "Coffee!";
const GEGEVENS_NAAM = "Coffee! gegevens.json";

async function eigenZoek(q, velden = "id,name,version") {
  const params = new URLSearchParams({ q: q + " and trashed = false", fields: "files(" + velden + ")", corpora: "user", pageSize: "10" });
  return (await json(DRIVE + "files?" + params)).files || [];
}

// Zoekt (of maakt) de map en het bestand. Geeft { id, versie } of { id: null } als het bestand nog niet bestaat.
let gegevensMapId = null;
export async function gegevensBestand() {
  const mappen = await eigenZoek("name = '" + GEGEVENS_MAP + "' and mimeType = '" + MAP_TYPE + "' and 'root' in parents");
  gegevensMapId = mappen[0] ? mappen[0].id : null;
  if (!gegevensMapId) return { id: null, versie: null };
  const bestanden = await eigenZoek("name = '" + GEGEVENS_NAAM + "' and '" + gegevensMapId + "' in parents");
  return bestanden[0] ? { id: bestanden[0].id, versie: bestanden[0].version } : { id: null, versie: null };
}

// Ander eigen bestand in de map Coffee! (bv. de leerlijn): lezen en (over)schrijven
export async function leesEigenBestand(naam) {
  if (!gegevensMapId) await gegevensBestand();
  if (!gegevensMapId) return null;
  const b = await eigenZoek("name = '" + naam.replace(/'/g, "\\'") + "' and '" + gegevensMapId + "' in parents");
  if (!b[0]) return null;
  return { id: b[0].id, inhoud: await (await verzoek(DRIVE + "files/" + b[0].id + "?alt=media")).json() };
}
export async function schrijfEigenBestand(naam, inhoud) {
  if (!gegevensMapId) await gegevensBestand();
  const tekst = JSON.stringify(inhoud);
  if (gegevensMapId) {
    const b = await eigenZoek("name = '" + naam.replace(/'/g, "\\'") + "' and '" + gegevensMapId + "' in parents");
    if (b[0]) {
      await json(UPLOAD + "/" + b[0].id + "?uploadType=media&fields=id", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: tekst });
      return b[0].id;
    }
  } else {
    const map = await postJson(DRIVE + "files?fields=id", { name: GEGEVENS_MAP, mimeType: MAP_TYPE, parents: ["root"] });
    gegevensMapId = map.id;
  }
  const grens = "coffee" + Math.random().toString(36).slice(2);
  const body = "--" + grens + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
    JSON.stringify({ name: naam, mimeType: "application/json", parents: [gegevensMapId] }) +
    "\r\n--" + grens + "\r\nContent-Type: application/json\r\n\r\n" + tekst + "\r\n--" + grens + "--";
  const r = await json(UPLOAD + "?uploadType=multipart&fields=id", { method: "POST", headers: { "Content-Type": "multipart/related; boundary=" + grens }, body });
  return r.id;
}

export async function gegevensVersie(id) {
  return (await json(DRIVE + "files/" + id + "?fields=version")).version;
}

export async function leesGegevens(id) {
  return (await verzoek(DRIVE + "files/" + id + "?alt=media")).json();
}

// Bewaart de gegevens; maakt map en bestand aan als ze nog niet bestaan. Geeft { id, versie }.
export async function schrijfGegevens(id, inhoud) {
  const tekst = JSON.stringify(inhoud);
  if (id) {
    const r = await json(UPLOAD + "/" + id + "?uploadType=media&fields=id,version",
      { method: "PATCH", headers: { "Content-Type": "application/json" }, body: tekst });
    return { id: r.id, versie: r.version };
  }
  if (!gegevensMapId) {
    const map = await postJson(DRIVE + "files?fields=id", { name: GEGEVENS_MAP, mimeType: MAP_TYPE, parents: ["root"] });
    gegevensMapId = map.id;
  }
  const grens = "coffee" + Math.random().toString(36).slice(2);
  const body = "--" + grens + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
    JSON.stringify({ name: GEGEVENS_NAAM, mimeType: "application/json", parents: [gegevensMapId] }) +
    "\r\n--" + grens + "\r\nContent-Type: application/json\r\n\r\n" + tekst + "\r\n--" + grens + "--";
  const r = await json(UPLOAD + "?uploadType=multipart&fields=id,version",
    { method: "POST", headers: { "Content-Type": "multipart/related; boundary=" + grens }, body });
  return { id: r.id, versie: r.version };
}

// ---------- Google Agenda (enkel lezen) ----------
// Coffee! haalt je afspraken op om ze te tonen in Nu en de tijdlijn en om to-do-momenten te blokkeren.
// Ze worden nergens bewaard (enkel in het geheugen van het tabblad).
const AGENDA = "https://www.googleapis.com/calendar/v3/";
export async function agendaKalenders() {
  const res = await json(AGENDA + "users/me/calendarList?" + new URLSearchParams({ minAccessRole: "reader", fields: "items(id,summary,summaryOverride,primary,backgroundColor)" }));
  return (res.items || []).map(k => ({ id: k.id, naam: k.summaryOverride || k.summary || k.id, primair: !!k.primary, kleur: k.backgroundColor || null }))
    .sort((a, b) => (b.primair - a.primair) || a.naam.localeCompare(b.naam, "nl"));
}
// Afspraken tussen twee momenten → [{ id, titel, plaats, link, start: Date, eind: Date, heleDag, datum: "YYYY-MM-DD", tot: "YYYY-MM-DD", vrij, kalender }]
export async function agendaAfspraken(kalenderIds, van, tot) {
  const iso = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const uit = [];
  for (const id of kalenderIds) {
    let pageToken = "";
    do {
      const params = new URLSearchParams({ timeMin: van.toISOString(), timeMax: tot.toISOString(), singleEvents: "true", orderBy: "startTime",
        maxResults: "250", fields: "nextPageToken,items(id,status,summary,location,htmlLink,start,end,transparency,eventType)" });
      if (pageToken) params.set("pageToken", pageToken);
      const res = await json(AGENDA + "calendars/" + encodeURIComponent(id) + "/events?" + params);
      for (const e of res.items || []) {
        if (e.status === "cancelled" || e.eventType === "workingLocation") continue;
        const heleDag = !!(e.start && e.start.date);
        const start = heleDag ? new Date(e.start.date + "T00:00") : new Date(e.start.dateTime);
        const eind = heleDag ? new Date(e.end.date + "T00:00") : new Date(e.end.dateTime);
        uit.push({ id: id + "/" + e.id, titel: e.summary || "(geen titel)", plaats: e.location || "", link: e.htmlLink || "",
          start, eind, heleDag, datum: iso(start), tot: iso(heleDag ? new Date(eind.getTime() - 1) : eind),
          vrij: e.transparency === "transparent", kalender: id });
      }
      pageToken = res.nextPageToken || "";
    } while (pageToken);
  }
  return uit.sort((a, b) => a.start - b.start);
}

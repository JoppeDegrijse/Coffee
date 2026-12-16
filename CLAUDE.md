# Coffee! – instructies voor Claude

Coffee! is een persoonlijke webapp van Joppe (leerkracht, buitengewoon onderwijs) om zijn dagelijkse
lesadministratie te beheren: weekagenda uit Google Docs, to-do's, evaluatie, huiswerk, doelen,
stempelkaart en GWP. Joppe is **de enige gebruiker** en geen programmeur: leg wijzigingen uit in gewoon
Nederlands (Vlaams), zonder vakjargon. Alle tekst in de app is Nederlands (nl-BE).

Online: https://joppedegrijse.github.io/Coffee/ (GitHub Pages vanaf `main`).

## Werkwijze (altijd)

1. **Begin met `git pull`.** Er wordt soms vanuit meerdere sessies aan de repo gewerkt. Wordt een push
   geweigerd: `git pull --rebase origin main`, conflicten oplossen, opnieuw pushen.
2. **Vóór elke commit die app-bestanden wijzigt: `python3 tools/sw_bijwerken.py`.** Dat werkt de
   bestandslijst en de versie (hash) in `sw.js` bij. Zonder die stap krijgt Joppe de nieuwe versie niet,
   want de app laadt zijn code uit de cache. (Een git-hook hiervoor werd niet toegelaten; manueel doen.)
   Nieuwe bestanden in `css/`, `js/`, `js/vendor/`, `fonts/` of `icons/` komen er vanzelf bij.
3. **Rechtstreeks op `main` committen en pushen** mag (enige gebruiker, zo gaat het meteen live).
   Geen branches of pull requests nodig, tenzij Joppe erom vraagt.
4. Commitberichten in het Nederlands, kort en beschrijvend.
5. **Controleer na de push of GitHub Pages opnieuw bouwde**
   (`gh api "repos/JoppeDegrijse/Coffee/actions/runs?per_page=3"`: een run "pages build and deployment" met je commit).
   Dec. 2026 bouwde Pages een push niet, waardoor Joppe de nieuwe versie nooit kreeg; een volgende push startte hem wel.
6. **Test met verzonnen namen en een nagebootste agenda.** Na de push: zeg Joppe dat hij in Coffee! op
   "Klik om de nieuwe versie van Coffee! te laden" (balk met kopje-icoon) moet klikken, en wat hij precies moet testen.
7. Twijfel over een ontwerpkeuze? Vraag het Joppe eerst, met 2–3 concrete opties.

## Privacy – topprioriteit, nooit van afwijken

- **Geen AI in Coffee!** en geen eigen of externe server. De browser praat rechtstreeks met Google
  (aanmelden, Drive API, Docs API). Coffee! stuurt nooit iets naar Claude of een andere partij.
- **Deze repo is openbaar.** Er komen nooit namen in (geen leerlingen, geen collega's), geen scores,
  geen map-ID's, geen client-ID, geen namen van gedeelde drives, en niet de leerlijn van school.
  Controleer dit bij elke commit (ook in testbestanden en voorbeelddata).
- **Uitzondering (dec. 2026, uitdrukkelijke keuze Joppe): eigen pushdienst** voor meldingen als Coffee! gesloten is:
  een Cloudflare Worker in Joppes eigen gratis account (`tools/pushdienst/worker.js`, uitleg in `UITLEG.md`). Coffee! versleutelt
  elke melding op het toestel voor het ontvangende toestel (RFC 8291, `js/push.js`); de dienst ziet enkel tijdstip, toesteladres en
  een onleesbaar pakketje. Nooit leesbare tekst naar de pushdienst sturen. Geen andere servers.
- **Content-Security-Policy** in `index.html`: enkel verbinden met `www.googleapis.com`,
  `docs.googleapis.com` en `accounts.google.com/gsi`; scripts enkel van Coffee! zelf + Google-aanmelden.
  Nooit versoepelen zonder uitdrukkelijke toestemming van Joppe.
- **Alles zelf gehost:** lettertypes (OFL) in `fonts/`, JSZip (MIT) in `js/vendor/`. Geen CDN,
  geen Google Fonts, geen analytics, geen externe bibliotheken via internet.
- **Service worker** bewaart enkel eigen code; verzoeken naar Google gaan altijd rechtstreeks en
  worden nooit gecachet. Bij installeren haalt hij alles vers op (`cache: "reload"`), anders kon een nieuwe
  versie oude bestanden uit de browsercache (GitHub Pages: 10 min.) bevatten. Een wijziging aan `sw.js` zelf geeft ook een nieuwe versie.
- **Afmelden** trekt de Google-sleutel in en wist alle lokale gegevens (gegevens, leerlijn,
  sluimerkopie van de agenda, weekgeheugen). Enkel instellingen blijven staan.
- In gesprekken: Joppe deelt geen echte namen of scores. Vraag er ook nooit om; werk met testnamen.

## Architectuur

Statische webapp **zonder bouwstap** (geen npm, geen framework). Gewone JavaScript-bestanden.

| Bestand | Rol |
|---|---|
| `index.html` | pagina + CSP |
| `manifest.webmanifest`, `sw.js`, `icons/` | installeerbare app, cache van eigen code |
| `css/app.css` | basisopmaak van alle schermen (kleuren daarin = enkel vangnet) |
| `css/regenboog.css` | kleuren en lettertypes van Flat White en Espresso (bovenop app.css, altijd actief) |
| `css/iconen.css` | iconen (`ic("naam")`), svg's in `icons/i/` |
| `js/app.js` | schermen en interactie |
| `js/google.js` | aanmelden (OAuth) + Drive/Docs-verzoeken + Google Agenda (lezen) |
| `js/parser.js` | weekagenda uitlezen (Google Docs én Word .docx via JSZip) |
| `js/weken.js` | datumlogica (weken, maandmappen, periodes) |
| `js/bewerken.js` | lesuur ↔ invulvelden ↔ Docs-opdrachten (terugschrijven) |
| `js/todo.js` | to-do's (deadline, herhalen), herinneringen, planmomenten, afspraken blokkeren, samenvoegen |
| `js/notities.js` | notities voor de volgende les |
| `js/gegevens.js` | eigen gegevens laden/bewaren/samenvoegen, ongedaan maken |
| `js/evaluatie.js` | leerlingen, toetsen, punten, niveaus, klasoverzicht, woordleestoetsen |
| `js/huiswerk.js` | huiswerkrooster |
| `js/doelen.js` | leerlijn zoeken, thema's, dekking, kopiëren |
| `js/stempels.js` | stempelkaart (+ werelden om de 2 kaarten) |
| `js/gwp.js` | groepswerkplan: samenvatting per vak per periode |
| `js/thema-vroeg.js` | thema zetten vóór het laden (geen flits) |
| `tools/leerlijn_omzetten.py` | pdf van de leerlijn → json (resultaat NIET in de repo) |
| `tools/sw_bijwerken.py` | versie + bestandslijst in `sw.js` |
| `test.html` | verbindingstest |

### Gegevens
- **Bron van de agenda = Google Docs** op de schooldrive. Coffee! leest het document en schrijft per cel
  terug (Vak / Inhoud / Materiaal van één lesuur). Enkel gewijzigde cellen herschrijven; vóór opslaan het
  document opnieuw lezen en niets overschrijven als het lesuur intussen gewijzigd is (+ revisiecontrole).
- **Eigen gegevens** (to-do's, leerlingen, toetsen, notities, huiswerk, thema's, stempels, gedeelde
  instellingen) staan in Mijn Drive, map "Coffee!", bestand **"Coffee! gegevens.json"**. De leerlijn
  staat er als **"Coffee! leerlijn WO.json"**.
- **Samenvoegen laptop ↔ gsm:** per item wint de laatste wijziging; verwijderen wordt als "verwijderd"
  bijgehouden en na 60 dagen opgeruimd. Nieuwe lijsten in het gegevensbestand moeten hier ook in mee.
- **Instellingen per toestel** (client-ID, agendamap, zwemritme, thema, avondblok, grenzen, bouw,
  GWP-vinkjes …) staan in localStorage. De code bevat geen gegevens of ID's.
- Aanmelden: Google-sleutel (± 1 uur) in localStorage, vernieuwen bij klik/Enter vanaf 10 min vóór het
  verlopen, hoogstens één keer per sleutel (dec. 2026: het witte Google-venstertje flitste anders steeds open; zonder
  eigen sleutelserver is het niet helemaal te vermijden, ± 1× per uur). Verlopen/geen internet → **sluimerstand** met de bewaarde agenda; eerste klik verbindt.
  Geen eigen sleutelserver (bewust niet gekozen: extra partij).

### Weekagenda-formaat
- Agendamap → map per maand (maand van de eerste dag van de week) → document "Week [d] [maand]".
  Maandmappen heten **"1. september", "2. oktober" … "4. december"** (nummer volgens het schooljaar, september = 1;
  `maandMapNaam` in `js/google.js` volgt de stijl van de bestaande mappen). Een map zonder nummer wordt bij de
  volgende nieuwe week van die maand hernoemd.
  Nieuwe week = kopie van het document met "sjabloon" in de naam.
- Per dag: titel "DAG D MAAND" + tabel Uur | Vak | Inhoud | Materiaal. Samengevoegde rijen = pauzes.
- **(P)** = permanentie; **½ P** = om de week permanentie/zwemmen (instelbaar ritme); **LO** = vrij.
- **Om de week (dec. 2026):** zwemmen (½ P) en de **poetsvrouw** wisselen per *schoolweek* af (`W.isWisselweek` in `js/weken.js`);
  vakantieweken tellen niet mee (`isVakantieweek` in `js/app.js`: aangeduid als vakantieweek, vijf vrije dagen, of een week
  zonder weekdocument tussen het eerste en laatste weekdocument). **Poetsvrouw:** Joppe poetst niet zelf; de poetsvrouw komt
  om de week tijdens één uur en alles moet op voorhand proper/opgeruimd zijn. Instellingen → Agenda → Poetsvrouw: één
  permanentie-uur of vrij uur (LO) (weekdag + beginuur) + een dag in een poetsweek (`inst.poets = { dag, start, begin }`, per toestel).
  In een poetsweek: bezempje (`ic("bezem")`) in het P- of LO-label van dat uur (overal, ook in het weekoverzicht) en uitleg
  in het leesvenster (`poetsTekst`). To-do's plannen in dat uur blijft gewoon kunnen.
- Inhoud: Lesonderwerp / Doelen ("Ik kan…") / Verloop (Inl – Kern – Slot).
- Kleuren in het Doc: **groen = therapie/afwezigheid**, **rood = herinnering**.
- **IDEM** = zelfde inhoud als de vorige les van hetzelfde vak.
- Reeksen in lesonderwerpen (bv. "VLL kern 7 dag 14", "thema 3 les 11") → vorige/volgende les.
- Vakafkortingen: T = taal, Func. T = functionele taal, Func. W = functionele wiskunde, GO = godsdienst,
  P = permanentie, PROJ = project, W = wiskunde. In hokjes afgekort, in zinnen voluit.
  **WO, SOVA, CREA en LO blijven altijd afgekort.**
- Bewerkvenster: alle rode en groene regels van de inhoudscel gaan bij het inlezen naar **+ Extra**
  (herinneringen en therapieën/afwezigheden); bij het terugschrijven komen ze onderaan de cel: eerst rood, dan groen.
- **Opmaak in het verloop:** vet, cursief en onderlijnd worden ingelezen (`mdOpmaak` in de parser, als `<b>`/`<i>`/`<u>`)
  en teruggeschreven. Inl/Kern/Slot hebben altijd hun vaste opmaak (onderlijnd), ook als je er iets anders op zet.
- Terugschrijven: echte opsommingstekens (createParagraphBullets, ● ○ ■), vette labels, onderlijnde
  Inl/Kern/Slot, Drive-bestanden als smart chips (insertRichLink, anders gewone link). Lettertype en
  -grootte van het document blijven behouden.

## Uitzicht
- **Twee thema's**, te kiezen in Instellingen → Uitzicht (en met de knop in de kopbalk), plus "Zoals mijn toestel"
  (standaard: Flat White, of Espresso in de donkere stand). Bewaard als `inst.thema` = `flatwhite` | `espresso` | `auto`
  (oude waarden worden omgezet in `laadInstellingen` en `js/thema-vroeg.js`: latte/licht → flatwhite, donker → espresso).
  - **Latte (het bruine thema) is verwijderd** (dec. 2026, Joppe gebruikt enkel nog Flat White en Espresso): geen keuze meer,
    geen Bricolage-lettertype, geen koffieconfetti. `<html data-stijl="regenboog">` staat vast in `index.html`. De kleuren
    bovenaan `css/app.css` zijn enkel nog een vangnet (alles wordt overschreven door `css/regenboog.css`).
    App-iconen (`icons/*.png`, `?v=3`): licht kopje op Flat White-inkt #262A33 (was bruin); manifest en theme-color wit.
    Back-up van de laatste versie mét Latte: branch `claude/serene-lamport-jf0y2m` (commit 7b783eb).
  - **Flat White** (licht) en **Espresso** (donker): `css/regenboog.css`, actief via `<html data-stijl="regenboog">`.
    Strakke bento: lichtgrijze tegels (#F4F5F7) op wit, inkt #262A33, geen schaduwen; kleur komt enkel van de vakken
    (zachte pastels `--t1`…`--t6`). Huidig lesuur = witte tegel met een smalle band in de vakkleur. Tijdlijn van de dag:
    blokjes in de vakkleur, even hoog als ze lang duren. Geen handgeschreven letters, geen hoofdletterlabels.
    Espresso = warme houtskooltinten (pagina #1F1E1D, tegel #2A2927, tekst #F1EFE8). Titels Gabarito (OFL, `fonts/`).
    Espresso heeft heldere pastelaccenten (dec. 2026, keuze Joppe): `--t1-acc`…`--t6-acc` (aqua, boter, mint, lavendel,
    perzik, koraal). Vaklabels = gevulde pastelchip met donkere letters, lestegels = vakkleur 18–21 % gemengd in het donker
    met een lichte rand (pastel 55 %),
    band huidig lesuur = de pastel zelf (onderaan `css/regenboog.css`).
    Confetti bij afgevinkte to-do's: de heldere vakpastels (`REGENBOOG_KLEUREN`) met ✨ ⭐ ✓.
    Logo: het kopje (`ic("koffie")`, kleurt mee met de tekst).
  - **Deadline nadert (dec. 2026, Joppe: "mooier passend kleur")**: eigen abrikoostint, los van het geel van "Aandacht"
    in de evaluatie. Tokens `--deadline-bg/-tekst/-lijn/-acc` bij de kleuren van elk thema (ook in het
    prefers-color-scheme-blok van Espresso). Flat White: zachte abrikoos #FDE6D3, letters #7A3510, wekkertje #E0782F.
    Espresso: chipje gevuld in heldere abrikoos #FFB37F met donkere letters (zoals vaklabels); de melding (toast) is een
    donkere tegel #33322F met een abrikoosrand en abrikoostitel (abrikoos gemengd in het donker werd bruin: niet doen).
    Gebruikt door `.toast.deadline` (`meldDeadlines`: `toast()` geeft het element terug), `.minichip.deadline-chip`
    (`deadlineChip`) en het wekkertje van de kaart "Deadline nadert" in Nu. Altijd met wekkertje (nooit kleur alleen).
  - Proefpagina met de oorspronkelijke drie richtingen: `tools/stijlproef.html` (enkel ter info).
- Lettertypes: Atkinson Hyperlegible (tekst); titels Gabarito.
- Vakken in zachte pastels; kleur betekent in de evaluatie enkel "resultaatniveau".
  Elk vak heeft een vaste tint (`VAKTINTEN` in `js/app.js`, tokens `--t1`…`--t6`), enkel via `vakLabel` in de
  agenda (Nu, Week, zoeken); nooit in evaluatie of huiswerk.
- Pauzes (zachte landing, speeltijd, middagpauze) zijn smalle, stille rijen met een stippellijn; lessen vallen op.
- Stipjes in de daglijst van Nu: ● groen = therapie/afwezig, ! in rood rondje = herinnering (vorm + kleur).
  **Niet in het weekoverzicht** (keuze Joppe: rustiger); daar staan ze enkel in het leesvenster.
- Instellingen staan in groepen met snelkoppelingen bovenaan (`INSTEL_GROEPEN`); een nieuwe instelkaart
  daar ook toevoegen. "Opgeslagen" verschijnt als melding onderaan.
- Flat White en Espresso gebruiken tegels zonder gekleurd boordje links (het rechte boordje was enkel voor Latte).
- Hover-effecten enkel binnen `@media (hover: hover)` (geen blijvende hover op gsm); velden op gsm 16 px
  (anders zoomt de iPhone in).
- **Iconen in plaats van emoji:** gebruik `ic("naam")` (svg's in `icons/i/`, klassen in `css/iconen.css`; ze kleuren
  mee met de tekst). 48 iconen, gemaakt met Claude Imagine; vellen + omzetscript in `tools/iconen/`. Emoji blijven enkel
  voor de klas (pionnen, stempels op het bord, confetti, feestmeldingen) en als tekens in het bewerkvenster
  (❗ rood en 🟢 groen: zo weet Coffee! wat rood/groen wordt in het Doc – niet vervangen). ✓ ★ ⚠ ✕ blijven tekst.
- **Leesbaarheid (nazicht dec. 2026, WCAG AA nagemeten met axe):** voorbije lessen zijn niet meer doorzichtig (contrast was ± 2:1)
  maar flets (`filter: saturate(.35)`, neutrale tegel `--oppervlak-2`, tekst `--tekst-zacht`). Het uur op gekleurde lestegels gebruikt
  `--zacht-op-tint` (token in elk thema; in Espresso lichter). In het weekoverzicht op pc staat "Vandaag" op de rand van de dagkolom (dagtitel blijft op één regel,
  alle dagen beginnen even hoog). Geen teksttekens als icoon in knoppen (▦ ↶ ▶ vervangen door `ic(...)`). Regels onderaan `css/regenboog.css`.
- **Nazicht dec. 2026, tweede ronde (Joppe: "pas aan wat je zelf zou veranderen"):** **Gemist** in het to-do-scherm = zacht rozerode
  tegel (`--rood-zacht`) i.p.v. een rood boordje links. **Balken "nieuwe versie" / "verbinden met Google"** op de gsm = brede kaart
  (links/rechts 12 px) met icoon, vette titel en korte uitleg ("Nieuwe versie van Coffee!" / "Tik hier om ze te laden"), via `balkTekst(pc, titel, uitleg)`
  in `js/app.js` (`.tekst-pc` op pc ongewijzigd: "Klik om de nieuwe versie van Coffee! te laden"); kladversie-balk ook zonder boordje.
  Huiswerktabel is zo breed als haar kolommen, op pc/tablet met ruimere kolommen (min. 128 px) en rijen (Joppe: "te samengedrukt").
  **Materiaal in Nu/leesvenster:** elke regel = bolletje in een eigen kolom + inhoud die netjes doorloopt (`.mat-inhoud`, flex-wrap),
  zodat een lang link-knopje nooit alleen onder een leeg bolletje belandt.
  Kleine knopjes (`button.minichip`) op gsm 32 px hoog. "Niet vergeten vandaag" is een h3.
- **Nooit kleur alleen:** altijd kleur + icoon/letter + getal (ook in het donkere thema).
- Respecteer "minder beweging" (prefers-reduced-motion).
- **Kleine animaties (dec. 2026, keuze Joppe):** kort (± 0,2 s) en zacht (`schuifIn`, `ZACHT`, `geenBeweging()` in `js/app.js`;
  CSS onderaan `css/app.css`). Vensters zoomen zacht in en vervagen bij sluiten (`sluitbaarVenster`: klasse wordt `venster-weg`,
  zodat hij niet meer meetelt als open venster; CSS-regels voor vensters gelden voor `:is(.venster, .venster-weg)`).
  **Niet verspringen (dec. 2026):** een open venster haalt de scrollbalk weg (`body.geen-scroll`); `sluitbaarVenster` onthoudt
  eerst de breedte ervan in `--sb` en de body krijgt evenveel opvulling rechts (meldknop en gecentreerde balken schuiven mee
  terug), anders sprong de pagina bij openen/sluiten een beetje opzij. `geen-scroll` gaat er pas af als het vervagende venster weg is (anders schoof het tijdens het sluiten naar links). Vensters hebben `scrollbar-gutter: stable`, zodat een
  korte en een lange les (← →) op dezelfde plaats staan. Geen `scrollbar-gutter` op `html` gebruiken: dan blijft rechts een
  onverduisterde strook naast het venster.
  Ander tabblad = nieuw scherm verschijnt zacht; Week ← → en "Naar deze week" schuiven de week in vanuit die richting
  (`staat.weekRichting`); leesvenster ← → idem. To-do / Herinnering: schuivend bolletje (`.filter-schuif`). Ander tabblad in de zijbalk (pc), de balk bovenaan (tablet) of het menu onderaan (gsm): de donkere markering schuift
  van het vorige naar het nieuwe tabblad en de kleur vloeit mee (`plekActieveTab`/`glijTab` in `toon()`, klasse `tab-glijdt`, 0,26 s; CSS onderaan `css/regenboog.css`).
  De zijbalk wordt bij een ander scherm **niet opnieuw opgebouwd** maar bijgewerkt (`zelfdeVorm`/`zetGelijk` in `toon()`), anders ging de
  lade onder de muis even dicht en weer open; na het glijden zonder overgang terug naar de gewone achtergrond (anders flikkerde het icoon). Die "geen overgang" geldt enkel voor `.tab` zelf, niet voor de namen erin (anders verschenen ze in een dichte lade). Nieuwe to-do,
  nieuwe herinnering en net ingeplande to-do lichten even op (`lichtOp(id)` vóór `D.wijzig`, klasse `licht-op`; inplannen scrolt
  ernaartoe als hij buiten beeld valt). Huiswerkvakje: popje. Les opslaan: knop wordt groen "✓ Opgeslagen", daarna sluit het
  venster (geen draaiend bolletje, keuze Joppe).
- **Animaties, nazicht dec. 2026 (vraag Joppe, regels van Emil Kowalski):** token `--ease-uit` (cubic-bezier(.23, 1, .32, 1)).
  Klikgevoel (scale .95–.99, 120 ms) op minichips, filterknoppen, zoekknop, ⋯-dagmenu, lesvakjes, toetsrijen, zoekresultaten;
  hover op filterknoppen. Uitklappen (`details`: Klaar, Doelen, lessen) glijdt open/dicht via `::details-content` + `interpolate-size`
  (enkel nieuwe browsers). Ander thema = View Transition (0,25 s, `themaWissel()`). Gewone meldingen (toast) komen zacht binnen
  zonder veren (0,28 s); enkel de feestmelding (`.toast.groot`) veert nog. Afvinken schuift weg met ease-out.
  **Minder beweging:** niets verschuift meer, maar kleur/doorzichtigheid vloeien nog over (globale regel bovenaan `css/app.css`
  laat enkel `transition-property` opacity/kleur toe); toast en vensters vervagen kort (`enkelVervagen`), `lichtOpStil` werkt nu echt.
  **Keuzeknoppen glijden (dec. 2026, vraag Joppe "zoals het menu"):** in elke `.filter[role=group]` met één actieve `.filterknop`
  (Klasgroep/Taalgroep/Wiskundegroep, Taal/Rekenen in Huiswerk, vakken in Evaluatie, filters in Doelen) schuift de donkere markering
  naar de nieuwe keuze: `plekKeuzes()` vóór en `glijKeuzes()` na het opbouwen in `toon()`, `glijMarkering(van, el)` (zelfde CSS als
  de tabbladen: `tab-glijdt`, daarbij `transition: none`, anders vervaagde de achtergrond op de nieuwe plek en flikkerde het op de gsm).
  `toon()` houdt bij hetzelfde scherm de scrollhoogte vast (`scrollVoor`): opnieuw opbouwen sprong anders naar boven. Ook de apart
  scrollende rechterkolom van Nu op pc (`BINNEN_SCROLL`, `.nu-rechts`) en de paginahoogte tijdens het opbouwen (`min-height` op `#app`)
  blijven staan; anders sprong Nu bij het verversen om de 30 s naar boven (probleemmelding dec. 2026). Een nieuwe keuzegroep krijgt dit vanzelf als hij `class: "filter", role: "group"` en een `aria-label` heeft.
  Berichten aan Joppe: "minder beweging" niet meer apart vermelden (wel blijven respecteren).
- **Vensters sluiten (dec. 2026, keuzes Joppe):** klik naast een venster (op de donkere achtergrond), **Esc** en de terugknop van de
  gsm doen hetzelfde: `.terug` van het bovenste venster (`sluitbaarVenster`; één Esc-luisteraar voor alle vensters, een veld of menu
  dat Esc zelf gebruikt doet `preventDefault`/`stopPropagation`). Enkel als de klik ook op de achtergrond begon (tekst selecteren en
  buiten loslaten sluit niet). Vensters met een Bewaren-knop krijgen `{ bewaren: true }`: bij de eerste aanraking onthoudt het venster
  zijn velden en keuzes (`aria-pressed`/`-checked`); is er iets anders, dan eerst `vraagWeggooien`: "Niet opgeslagen" met
  **Verder bewerken** (standaard, ook Esc/klik ernaast) of **Weggooien**. Bewerkvenster: zelfde vraag (ook bij Annuleren).
  Opslaan/Annuleren-knoppen gebruiken `venster.sluit()` en vragen niets. Nieuw venster met invulvelden: `bewaren: true` meegeven.
- **Pc met muis (> 700 px, hover + fijne aanwijzer): zijbalk links** (dec. 2026, keuze Joppe): smalle strook (64 px) met enkel
  iconen; muis 0,6 s erover (`--lade-wacht`, zodat je snel een icoon kan klikken) of Tab → schuift open als een lade (232 px) over de pagina en de namen verschijnen (zoals verticale
  tabbladen in Chrome). Elke knop in `kopbalk()` = `.tab-icoon` + `.tab-tekst`. Tablet zonder muis: gewone balk bovenaan.
- Gsm (≤ 700 px): menu onderaan (☕ Nu, 🗓️ Week, ✅ To-do, ☰ Meer). **Geen kopbalk op de gsm** (dec. 2026, Joppe: logo en
  ongedaan-knop bovenaan zijn overbodig in de app); enkel de testtijd-chip als die aan staat (`.balk.met-testtijd`). **Ongedaan maken**
  (met wat) en **Probleem melden** staan in het Meer-menu; geen driehoekje op de gsm. Strook achter de iPhone-statusbalk (`body::before`).
  Vensters op de gsm: kop (titel + knoppen) blijft bovenaan staan tijdens het scrollen, knoppen op een rij onder de titel; in het
  leesvenster enkel een icoon voor Herinnering en Sluiten (`.tekst-pc` / `.tekst-gsm`). Kleine vensters = blad dat van onderaan komt.
  Meldingen (toast) breed en compact. Alle gsm-regels staan onderaan `css/app.css` binnen `max-width: 700px`; de pc bleef pixel
  per pixel gelijk (getest). Bij gsm-werk: testen op iPhone 13, iPhone SE en Pixel 7 (niets mag uit het scherm steken). Pc (≥ 1100 px): Nu in twee
  kolommen, weekoverzicht in 5 kolommen, **compact zodat een volle dag zonder scrollen past** (± 1536×700):
  per lesvakje bovenaan uur + vaklabel, daaronder het lesonderwerp (altijd plaats voor 2 regels, zodat alle lesvakjes
  even hoog zijn; keuze Claude op vraag van Joppe "netter schikken"), pauzes als dunne regeltjes.
  Daarna rekt `schaalWeek` (js/app.js) elke les evenveel uit (`--les-extra`, max. 80 px; niet de tegels van speciale/vrije
  dagen, en gemeten aan de inhoud, niet aan het kader) zodat de langste dag tot
  onderaan het scherm reikt (ook bij venstergrootte wijzigen); pauzes blijven dun.
- **Nu op de gsm (dec. 2026, keuze Joppe "lopende les eerst"):** bovenaan de lopende les (+ vorige les/daarna) en het dagoverzicht,
  daaronder herinneringen, afdruklijst, deadlines en to-do's (CSS `order` onderaan `css/app.css`, enkel ≤ 700 px; tablet/pc ongewijzigd).
- **Terugknop (gsm):** sluit eerst een open venster of het Meer-menu (bewerkvenster: zoals Annuleren, dus eerst
  de vraag "Niet opgeslagen"), anders terug naar Nu; in Nu sluit de app. Werkt met één extra stap in de
  browsergeschiedenis (`terugBijwerken` in `js/app.js`); een nieuw venster moet via `sluitbaarVenster` (of zelf `.terug` zetten).

## Vaste keuzes per module (kort)
- **To-do's:** inplannen in vrije blokken van de komende 14 dagen: zachte landing (8.00–8.40),
  P-blokken, ½ P enkel in niet-zwemweken, LO, avondblok (ma/di/do/vr, standaard 19:30–21:00),
  woensdagnamiddag, weekend. Enkel in de app, nooit in het Google Doc. Volgorde: **Gemist (bovenaan)**,
  Nog in te plannen, Ingepland, Klaar.
- **To-do's: deadline en herhalen (dec. 2026):** bij het toevoegen (bovenaan het scherm "To-do's en herinneringen") kies je
  een deadline en/of herhalen: elke week op een weekdag, om de … dagen, of elke maand op dag … (`todo.herhaal`). Elke keer is
  een aparte to-do met deadline = die dag en id `reeks + ":" + datum` (geen dubbels tussen toestellen). Afvinken of
  "Deze keer overslaan" maakt de volgende keer aan (`T.volgendeVan`, gemiste keren worden overgeslagen). Een herhalende to-do
  verschijnt pas `T.vooraf` dagen vóór de deadline (max. 7); daarvoor staat hij onder "Herhalend, later".
  Deadline nadert (instelbaar, standaard 3 dagen, `inst.deadlineDagen`): abrikozen chip (zie Uitzicht), kaart "Deadline nadert" in Nu, één melding per dag.
- **To-do's: eigen volgorde door slepen (dec. 2026, keuze Joppe):** in het to-do-scherm heeft elke to-do in "Nog in te plannen"
  en in elk ingepland moment rechts een greepje (zes puntjes, `.greep`): slepen met muis of vinger, of pijltje omhoog/omlaag op
  het greepje (`maakSleepbaar`/`sleepLijst` in `js/app.js`). Bewaard als `todo.volgorde` (getal; bij verslepen krijgt liefst enkel de
  versleepte to-do een getal tussen zijn buren, `T.nieuweVolgorde`, zodat laptop en gsm elkaar niet overschrijven). Sorteren met
  `T.opVolgorde(rest)`: met volgorde eerst, daarna de rest zoals vroeger (op deadline). Geldt ook binnen een blok in Nu (`T.inBlok`).
  Een volgende keer van een herhalende to-do erft de volgorde. Gemist en Klaar blijven op datum. Ctrl+Z werkt.
  Animatie (keuze Joppe "vloeiend"): oppakken = iets groter + schaduw, buren glijden opzij (FLIP, `glijVan`, 180 ms), loslaten =
  zacht op zijn plaats (220 ms; pas daarna bewaren). Ook bij pijltjestoetsen. Bij "minder beweging" geen animatie.
  Coffee! plant niet automatisch in; komt dat ooit, dan moet die volgorde gelden (Joppe: "belangrijk eerst").
- **Herinneringen (dec. 2026):** lijst `herinneringen` in het gegevensbestand: `{ id, tekst, datum, tijd|null, les?: { start, vak } }`.
  Op een dag (hele dag), op een tijdstip of in een les (keuze uit de lesuren van die dag). Ze verschijnen bij dat lesuur
  (rode chip met belletje, `eigenVoorRij`/`roodVan`) in Nu en in het leesvenster van Week (niet als stipje in het weekoverzicht),
  in "Niet vergeten vandaag" in Nu, en rechts in het to-do-scherm samen met de rode regels uit de weekagenda (komende 14 dagen).
  Een eigen herinnering komt **niet** in het Google Doc. Melding op het moment zelf als Coffee! open staat (niet in testtijd).
  Leesvenster van een les: knop "Herinnering".
- **Systeemmeldingen (dec. 2026):** Instellingen → To-do's plannen → "Meldingen op dit toestel" (`inst.systeemMeldingen`, per toestel,
  `js/systeemmelding.js`). Herinneringen (eigen op tijdstip/les, rode regels uit het Doc bij het begin van dat uur, om 7 u. één melding voor
  "hele dag") en één keer per dag de deadlines verschijnen als melding van het toestel zelf (via `showNotification` van de service worker),
  enkel als je niet naar Coffee! kijkt; anders de gewone melding onderaan. Zonder server: Coffee! moet open staan (achtergrond mag).
  Klein icoon in de statusbalk (Android) = wit kopje `icons/badge-96.png` (`badge`). Het adres joppedegrijse.github.io staat erbij zolang Coffee! niet als app geïnstalleerd is. Klik op de melding → Coffee! naar voren, juist scherm (`notificationclick` in `sw.js`, `?scherm=`). Dubbels vermeden via localStorage.
  **Ook als Coffee! gesloten is:** pushdienst (zie Privacy). In het gegevensbestand: `instellingen` → `{ id: "pushdienst", url, geheim }`
  en per toestel `{ id: "pushtoestel-…", soort: "pushtoestel", endpoint, p256dh, auth, naam }`. Elk open toestel stuurt de planning van
  de komende 14 dagen (`bouwPushPlan`: eigen herinneringen, rode regels, hele dag om 7 u., deadlines om 7 u.) per toestel versleuteld
  door (`stuurPushPlan`, na elke wijziging, enkel als er iets veranderde). Push komt binnen in `sw.js` (`push`). Is dit toestel aangemeld,
  dan geen extra systeemmelding vanuit de open app (`pushBedientDitToestel`). Een wijziging vertrekt na 3 s, of meteen als Coffee! naar de achtergrond gaat (`pushNuAlsNodig`). De kaart toont de stand bij de pushdienst (`/status`); staat de eerste melding al > 3 min klaar, dan de waarschuwing dat de Cron Trigger ontbreekt. Afmelden meldt het toestel ook af voor push.
- **Extra meldingen (dec. 2026, keuze Joppe: 1–3 uit een voorstel van 5, elk aan/uit):** `extraMeldingen()` in `js/app.js`, zowel in het
  pushplan als terwijl Coffee! open staat (`controleerExtraMeldingen`). **Ochtend** 7.15 u. op schooldagen (`schooldag()`): speciale dag,
  poetsvrouw, zwemmen, huiswerkdag (taal ma, rekenen do), toets/dictee. **Avond** 19.30 u. vóór een schooldag: lege lessen van morgen
  (`legeLes`) + to-do's van vandaag die nog open staan (gepland vóór 19.30). **To-do** bij de start van een ingepland moment (niet tussen
  21.30 en 7 u.). Schakelaars in de kaart Meldingen, gedeeld in het gegevensbestand: `instellingen` → `{ id: "meldsoorten", ochtend, avond, todo }`
  (ontbreekt = aan). Niet gekozen: vrijdagmelding "volgende week bestaat nog niet", melding "punten nog invullen". Nooit leerlingnamen.
- **Toetsen uit de agenda (dec. 2026):** een les van taal/wiskunde/WO met "toets" of "dictee" (onderwerp of inhoud) krijgt
  de knop "Toets aanmaken in Evaluatie" (of "Toets in Evaluatie →"); bovenaan Evaluatie de kaart "Toetsen in je agenda"
  (voorbije 3 en komende 2 weken) met Aanmaken / Negeren (`instellingen` → `{ id: "toetsvoorstellen", genegeerd }`).
  Datum, vak en groep worden ingevuld; "woordlees", DMT of AVI → woordleestoets. Een aangemaakte toets onthoudt `les: "iso|start"`.
- **Google Agenda (dec. 2026, enkel lezen):** aan te zetten in Instellingen → Google Agenda (extra scope `calendar.readonly`,
  enkel gevraagd als het aan staat; geweigerd → weer uit). Kalenders kiezen (`inst.agendaKalenders`, standaard primary).
  Afspraken staan **enkel in het geheugen** (geen localStorage, geen Drive), om de 10 min opnieuw. Ze verschijnen in Nu
  (kaart "In je Google Agenda vandaag") en in de tijdlijn, en blokkeren to-do-momenten (`T.zonderAfspraken`: het blok houdt
  zijn start/eind als sleutel, maar toont enkel nog het vrije stuk `vrijVan`–`vrijTot`, of valt weg onder 15 min).
  "Beschikbaar"-afspraken en hele-dag-afspraken blokkeren niets. De CSP hoefde niet te veranderen (www.googleapis.com).
  In het Google Cloud-project moet de **Google Calendar API** aanstaan.
- **Ongedaan maken (dec. 2026):** `D.wijzig` onthoudt per wijziging de vorige versie van de gewijzigde items (`js/gegevens.js`,
  max. 50 stappen, snel na elkaar hetzelfde item = één stap). **Ctrl+Z** (buiten tekstvakken) maakt ongedaan, **Ctrl+Y** of
  Ctrl+Shift+Z doet opnieuw; knop ↶ in de kopbalk (ook op gsm); na iets verwijderen een melding met "Ongedaan maken".
  Werkt voor alles in het gegevensbestand, niet voor wat in het Google Doc geschreven werd.
  **In het bewerkvenster (dec. 2026, probleemmelding):** knoppen die velden in één keer vervangen (Doelen/Verloop/Materiaal/Onderwerp/Alles
  overnemen, ↪ volgende les, IDEM-inhoud overnemen, een extra regel wissen) gaan via `metStap(label, doe)` in `openBewerker`: een eigen
  stapellijst (`lesStappen`) met een foto van het venster ervoor en erna. Geen melding bij overnemen/invullen (keuze Joppe), enkel bij een extra regel wissen. Ctrl+Z/Ctrl+Y (hier én overal in Coffee!) geeft enkel een klein meldingetje "Ongedaan: …" / "Opnieuw: …" (keuze Joppe); de knop ↶ toont nog de melding met "Opnieuw doen". Ctrl+Z/Ctrl+Y in dat venster
  (ook in een tekstvak) draait zo'n stap terug zolang de velden nog gelijk zijn aan "erna"; anders gewoon de browser (typwerk).
  Buiten een tekstvak maakt Ctrl+Z in het bewerkvenster nooit iets in het gegevensbestand ongedaan. Nieuwe knop die velden invult: via `metStap`.
  Enkele bevestigingsvragen (extra huistaak, stempel, thema verwijderen) zijn vervangen door de melding met "Ongedaan maken". Geef bij nieuwe
  wijzigingen eventueel `{ label: "… verwijderd" }` mee aan `D.wijzig` (eindigt het label op "verwijderd", dan verschijnt de melding vanzelf).
- **Evaluatie:** niveaus ★ Sterk ≥ 80 %, ✓ Goed 65–79 %, ⚠ Aandacht 50–64 %, ! Zorg < 50 % (instelbaar).
  a = afwezig, v = vrijgesteld. Woordleestoets: goed/fout per minuut, vergelijking met z-score
  (steekproef-SD, n − 1), grenzen standaard ±0,5 en −1 (instelbaar); telt niet mee in de procenten.
- **Overzicht afdrukken (dec. 2026, keuzes Joppe):** knop "Overzicht afdrukken" bovenaan Evaluatie → venster met periode
  (van/tot, leeg = alles) en vinkjes per leerling → afdrukken via de browser ("Opslaan als pdf"; `drukOverzichtAf` in `js/app.js`,
  gegevens uit `E.afdrukLeerling`). Staand A4, elke leerling een eigen pagina, per vak een tabel: toets (score zoals ingegeven +
  omgezet naar 10, afgerond op 0,5) met de onderdelen eronder; afw / vrij / – (niet ingevuld); vrijgesteld en niet ingevulde onderdelen
  tellen niet mee in het totaal (* bij onvolledig). Gemiddelde op 10 per vak, **geen klasgemiddelde** (blad kan naar ouders).
  Woordleestoetsen apart (goed/fout, niet op 10). Enkel toetsen waar al iemand punten voor heeft. Altijd zwart op wit, ook in Espresso.
  Print-CSS onderaan `css/app.css` (`#afdruk`, klassen `pdf-…`). Niets wordt bewaard.
- **Huiswerk:** taal op maandag, rekenen op donderdag, enkel weken met een agenda; rood → groen ✓ →
  oranje L → rood.
- **Doelen:** leerlijn WO wordt door Joppe zelf geladen (niet in de repo); hoofd- en tussendoelen
  aanvinken, thema's bewaren, dekking tonen, kopiëren met opmaak voor Google Docs.
- **Stempelkaart:** 60 vakjes, elk 5e donker (= snoepje), 0–2 stempels per leerling per les, pion naar
  keuze; volle kaart = grabbelen. Bovenaan kies je de groep: Klasgroep (iedereen met een kaart), Taalgroep of
  Wiskundegroep (`inst.skGroep`, per toestel); "Wie doet mee?" bepaalt wie een kaart heeft. De knop
  "Volgende: naam →" staat er altijd (onzichtbaar tot er gestempeld is), zodat niets verspringt.
  **Wie mag grabbelen? (dec. 2026, vraag Joppe):** knop bovenaan het stempeloverzicht → venster met wie in een week (ma–zo,
  standaard deze week, ‹ › voor een andere week) een volle kaart haalde, met kaartnummer en dag (`S.volleKaartenTussen`,
  `openGrabbelen`). Alle leerlingen met een kaart, los van de gekozen groep; startwaarden tellen niet als volle kaart. Niets bewaard.
- **Stempelkaart: werelden (dec. 2026, keuzes Joppe):** om de **2 volle kaarten** (was 3; Joppe dec. 2026: "per 2 kaarten", `KAARTEN_PER_WERELD`) reist de pion naar een nieuwe wereld:
  Stempelwereld (de gewone kaart) → Jungle → Woestijn → Onderwater → Paddenstoelenbos → IJswereld → Lava → Ruimte → Gouden Rijk
  (daarna blijft hij daar). `S.WERELDEN`, `S.wereldIndex(kaartNr)`, `S.volgendeWereld(stand)` in `js/stempels.js`; de wereld volgt uit
  het kaartnummer (startwaarde telt mee), niets extra bewaard. De wereldtekening staat **enkel op de grote kaart van het kind zelf**
  (zwakkere kinderen niet ontmoedigen); in het overzicht enkel een klein badgeje met de wereld-emoji rechtsonder op de pion
  (`wereldPion`, niet in de Stempelwereld; Joppe dec. 2026: "zichtbaar, maar niet te opvallend"). **Altijd de lichte tekening, ook in Espresso.** Tekeningen: **allemaal via Canva**
  (Joppe vond Claude Imagine en daarna Hugging Face/Qwen-Image minder mooi; Canva-stijl = rijk geïllustreerd, avontuurlijk, licht midden).
  Woestijn = **Egypte** (piramides, sfinx, obelisken, scarabeeën). De Canva-koppeling geeft enkel een klein voorbeeld: Joppe
  downloadt elke tekening via de Canva-link en laadt ze op in de chat. Bronnen in `tools/werelden/bron/`,
  `tools/werelden/werelden_maken.py` snijdt ze naar `icons/werelden/*.webp` (900×1044). Vakjes wit met rand in de wereldkleur
  (`WERELD_STIJL` in `js/app.js`, CSS-variabelen `--w-ring/-donker/-stempel`), snoepvakjes in de donkere wereldkleur.
  **Bewegende details in elke wereld** (dec. 2026, Joppe: "dynamischer, de lava zie ik amper"; `WERELD_EFFECT`, hoe verder hoe meer: blaadjes,
  waaiend zand, bellen, vuurvliegjes, sneeuw + noorderlicht, grote vonken + gloed, sterren + vallende ster, glitter + glans). De laag ligt
  boven de vakjes, onder de pion. **Vakjes per wereld een andere vorm** (CSS `.w-<wereld> .sk-vakje`): blaadje, zandstenen tegel, dobberende
  luchtbel, gloeien, ijskristal (45° gedraaid), gloeiende rand, zacht sterrenlicht (geen ellips/ringetje: Joppe vond dat vreemd), gouden munt.
  **Teken in een gestempeld vakje per wereld** (`stempel` in `S.WERELDEN`): ★ 🍃 🌵 🐟 🍄 ❄️ 🔥 🪐 💎; snoep- en doosvakjes blijven 🍬/🎁.
  Ruimte: duidelijke vallende sterren (`.sk-vallend`, kop + gouden staart, 5 stuks in `zetWereld`). Alles stil bij "minder beweging". Extra's: **feest bij een nieuwe wereld** (`wereldFeest`: poort sluit en gaat open, banner,
  confetti met wereld-emoji; bij minder beweging enkel de banner), **reisroute onder de kaart** (`wereldRoute`, keuze Joppe; vroeger
  een blokje rechts): alle 9 werelden als rondjes met een herkenbaar stukje van de tekening (per wereld `background-position`),
  gehaald = vinkje, huidige = groter met ring in de wereldkleur, volgende = vervaagd met slotje, latere = "?" (nog geheim);
  eronder "Nog 1 volle kaart tot de Woestijn". Het bord is daarvoor iets lager (`100vh - 270px`), **accessoire op de pion** per wereld (eigen svg's in `ACCESSOIRES`:
  safarihoed, strohoed, duikbril, paddenstoelhoed, muts, helm, ruimtehelm, kroon) en een **proefkaart** in Instellingen → Uitproberen →
  "Stempelkaart-werelden" (elke wereld bekijken + feest afspelen, niets bewaard).
  **Pionnen vrijspelen (dec. 2026, keuze Joppe: vanaf de Woestijn):** elke wereld vanaf de Woestijn heeft 4 eigen pionnen
  (`pionnen` in `S.WERELDEN`, `S.nieuwePionnen(i)`, `S.pionnenVoor(i)`). Pionkiezer: gewone pionnen + per wereld een rij; nog niet
  gehaalde werelden blijven **geheim** (Joppe: kinderen mogen de namen niet zien): enkel de eerstvolgende wereld toont grijze schaduwen met slotje "Vrij in de volgende wereld" (zonder naam), alle latere werelden samen één blok "Nog N geheime pionnen in verdere werelden" met vraagtekens. (De reisroute noemt wel de eerstvolgende wereld.) Bij het bereiken van zo'n wereld (grote kaart na
  `wereldFeest`, ook via +1/+2 in het overzicht en in de proefkaart): venster **"Nieuwe pionnen vrijgespeeld!"** (`pionnenFeest`:
  slotje schudt en springt open, de 4 pionnen ploppen tevoorschijn voor draaiende stralen, confetti met de nieuwe pionnen) met
  **Later** / **Nieuwe pion kiezen** (opent de kiezer met "Nieuw!" bij die rij). Minder beweging: alles stil. Niets extra bewaard. Niet gekozen (nog): verzamelalbum met medailles.
- **Bewerkvenster (lesuur):** het **verloop** is een opmaakvak (`opmaakVak` in `js/app.js`): je ziet vet, cursief,
  onderlijnd en opsommingen meteen; knoppen B, I, U en Opsomming (+ Ctrl+B/I/U), geen Drive-knop (@ werkt wel).
  De knoppen werken niet op Inl/Kern/Slot. Plakken neemt enkel de tekst over en zet opsommingstekens uit Word
  (●, o, ▪, -, 1. …) om naar onze opsomming met het juiste niveau. Achter de schermen blijft het verloop dezelfde
  tekstregels (`• …`, 4 spaties per niveau, `[tekst](url)`) plus `<b>`/`<i>`/`<u>`.
  De andere tekstvakken groeien mee (`groeiMee`, niet zelf slepen). Herinneringen (rood) en
  therapieën/afwezigheden (groen) staan niet als losse vakken maar onder de knop **+ Extra**: één rij per regel,
  bestaande rode/groene regels uit het Doc staan er al en zijn aan te passen of te wissen (blijft `v.herinnering` /
  `v.therapie`, dus het terugschrijven is ongewijzigd). **Notitie voor de volgende les** enkel bij lessen die bezig of
  voorbij zijn (of als er al een notitie is).
- **Weken en bijzondere dagen:** knop **+ Nieuwe week** rechtsboven in Week → paneel met datum en twee keuzes:
  **Standaard week** (kopie van het sjabloon, zoals vroeger) of **Vakantieweek** (geen document; elke dag "Vakantie",
  to-do's plannen kan; "toch geen vakantie" maakt het ongedaan). Per weekdag de knop **⋯** naast de dagtitel:
  gewone schooldag, **speciale dag** (op school, geen lessen: hele dag, voormiddag of namiddag; bv. Sinterklaas,
  bosdag, schoolreis) of **vrije dag** (geen school, bv. feestdag of studiedag; to-do's plannen kan de hele dag,
  slot-soort `vrijedag`). Alles in het gegevensbestand: `instellingen` → `{ id: "kalender", vakantieweken: [maandag-ISO],
  dagen: { iso: { soort, titel, deel? } } }`. Coffee! verbergt de vervallen uren (`echteDag`, `vervalt`: voormiddag =
  alles wat vóór 12 u. begint). Met het vinkje **"Ook aanpassen in mijn Google Doc"** (standaard aan, `G.zetBijzondereDag`):
  vrije dag → tweede regel onder de dagtitel "- pedagogische studiedag" (zachte regeleinde, lessen blijven staan);
  speciale dag → de rijen van dat dagdeel worden één samengevoegde grijze rij "08.40 u. - 11.55 u." | "SINT"
  (zachte landing en middagpauze blijven; waarschuwing als er lessen met inhoud verdwijnen; niet ongedaan te maken).
  Een dagtitel met zo'n tweede regel in het Doc = vrije dag, ook zonder kalender-item (`staat.docDagen`). Vervallen lessen tellen niet mee voor vorige les,
  GWP en zoeken; vakantieweken niet voor huiswerk.
- **Bewerkvenster: lade en materiaal (dec. 2026, keuze Joppe):** het rechterpaneel (Vorige les / Zoeken) is een lade: knop › / ‹
  linksboven in de lade (handiger om te sluiten; rustig knopje met getekend pijltje en een dun scheidingslijntje vóór de tabbladen), dicht = twee smalle strookjes "Vorige les" en "Les zoeken" (een klik schuift de lade open op dat tabblad) en het formulier neemt de volle breedte (`inst.bewerkPaneelDicht`, per toestel). Het
  tabblad Voorbeeld is weg. **Materiaal** is ook een `opmaakVak` (`metOpmaak: false, altijdOpsomming: true`: elke regel is
  altijd een opsomming, geen knop Opsomming en geen B/I/U, want vet in materiaal wordt niet ingelezen; enkel de knop Drive): een geplakte link of Drive-bestand verschijnt meteen als knopje (`link-stuk`);
  achter de schermen blijft het `[naam](url)`.
- **Bewerken nooit kwijt (dec. 2026):** zolang het bewerkvenster open staat en er iets gewijzigd is, bewaart Coffee! elke seconde
  een kladversie op het toestel (localStorage `coffee-kladversie-les`; gewist bij Opslaan, Annuleren en Afmelden). Herstart Coffee!
  onverwacht, dan verschijnt onderaan "Je was een les aan het bewerken" met **Verder bewerken** / **Weggooien** (`biedKladversieAan`).
  Een nieuwe versie herlaadt enkel het venster waarin je op de balk klikte (andere vensters/tabbladen krijgen enkel een balk), en niet
  zolang er een onbewaarde les open staat; de browser vraagt bij sluiten/herladen eerst of je de wijzigingen wil weggooien.
- **Leesvenster (les groot bekijken):** pijltjes ← → (ook met de pijltoetsen) naar de vorige/volgende les in volgorde:
  in Week over de hele week, in Nu over de dag. Pauzes, blokken en vervallen uren worden overgeslagen (`openLesVenster(rij, datum, reeks)`).
- **Volgende schooldag** (in Nu): een speciale dag telt als schooldag en toont zijn tegel (bv. "Sinterklaas · voormiddag").
- **Probleem melden:** driehoekje rechtsonder op elk scherm (op gsm: in het Meer-menu). Coffee! stuurt zelf niets door:
  Joppe beschrijft het probleem, Coffee! zet er technische gegevens bij (versie uit `sw.js`, scherm, thema, toestel,
  verbinding, laatste foutmeldingen; geen namen of inhoud) en **Kopiëren voor Claude** zet alles op het klembord.
  De melding wordt ook bewaard (`instellingen` → `{ id: "melding-…", soort: "melding", tijd, tekst, opgelost? }`) en staat
  in Instellingen → Uitproberen → **Gemelde problemen** (kopiëren / opgelost). Plakt Joppe een "Probleemmelding Coffee!"
  in de chat: probeer het na te bootsen met de nagebootste agenda, los het op en zeg wat hij moet testen.
- **Weekgeheugen (dec. 2026, sneller zoeken):** elke ingelezen week wordt op het toestel bewaard (IndexedDB `coffee-weken`,
  met het `modifiedTime` van Drive). Zoeken (ook in het bewerkvenster) en het GWP halen een week die al voorbij is
  (vóór de vorige maandag) daarna uit dat geheugen, tenzij het document intussen gewijzigd is. Deze en volgende weken worden
  altijd vers gelezen; na opslaan in het Doc: `vergeetWeek(id)`. Verandert de uitvoer van de parser: `WEEKGEHEUGEN_VERSIE` verhogen.
- **GWP:** per periode van 2 maanden, per vak, enkel al gegeven lessen, zonder AI (vaste regels in
  `js/gwp.js`), enkel kopiëren (niets bewaren).

## Nog open (ideeën, enkel bouwen op vraag)
1. Privacymodus voor het digibord (therapieën, notities en huiswerk verbergen tijdens projecteren).
2. Voorbereidingsstatus ("Volgende week: 14 van 22 lessen voorbereid").
3. Eén snelknop "+" overal.
4. Sneltoetsen op pc (Ctrl+Z bestaat al).
5. Observaties per leerling.
6. Voortgang per methode, vervangfiche, terugkerende schoolkalender, overgang nieuw schooljaar (voorgesteld dec. 2026).

Het volledige stappenplan met alle beslissingen staat in Joppes claude.ai-project "Leerkrachtendashboard".
Houd dit bestand bij wanneer er een belangrijke beslissing bijkomt (zonder namen!).

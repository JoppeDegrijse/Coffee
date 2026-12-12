# Pushdienst voor Coffee! instellen

Met de pushdienst krijg je meldingen van Coffee! zoals bij elke andere app, ook als Coffee! gesloten is.
Je doet dit maar één keer. Reken op ongeveer 15 minuten.

## Hoe het werkt (en waarom het privé blijft)

- Elke keer dat Coffee! open staat, maakt het een lijst van de meldingen van de komende 14 dagen.
  Denk aan herinneringen, rode regels uit je weekagenda en deadlines.
- Coffee! **versleutelt** de tekst van elke melding op je toestel. Alleen je gsm of pc kan ze weer openen.
- De pushdienst bewaart enkel *wanneer* er een seintje moet vertrekken, het adres van je toestel en een pakketje
  dat hij zelf niet kan lezen. Op het juiste moment stuurt hij dat pakketje door via de pushdienst van Google (Chrome).
- De pushdienst draait in **je eigen gratis Cloudflare-account**. Niemand anders kan erbij.

## Stappen in Cloudflare

De menu's van Cloudflare veranderen soms van naam. Zoek een gelijkaardige knop als je er een niet vindt.

1. **Account maken.** Ga naar <https://dash.cloudflare.com/sign-up> en maak een gratis account.
2. **Naam voor je workers.dev-adres.** Cloudflare vraagt je ergens een eigen subdomein voor `workers.dev`.
   Kies een **neutrale naam zonder je eigen naam** (bv. `koffiepot123`). Het adres komt later in de openbare code van Coffee!.
3. **Worker maken.** Ga naar *Compute (Workers)* → *Workers & Pages* → *Create* → *Start with Hello World* (of *Create Worker*).
   Geef hem de naam **`coffee-push`** en klik op *Deploy*.
4. **Opslag maken.** Ga naar *Storage & Databases* → *Workers KV* → *Create* (of *Create namespace*).
   Geef hem de naam **`coffee-push-plan`**.
5. **Opslag koppelen.** Open je worker `coffee-push` → tabblad *Bindings* (of *Settings* → *Bindings*) → *Add binding* →
   *KV namespace*. Vul bij *Variable name* **`PLAN`** in (in hoofdletters) en kies `coffee-push-plan`. Klik op *Save* of *Deploy*.
6. **Elke minuut laten kijken.** Ga in je worker naar *Settings* → *Trigger Events* (of *Triggers* → *Cron Triggers*) → *Add* →
   *Cron Triggers*. Vul **`* * * * *`** in (vijf sterretjes met een spatie ertussen = elke minuut) en bewaar.
7. **De code plakken.** Klik in je worker op *Edit code*. Wis alles wat er staat en plak de volledige inhoud van
   [`worker.js`](https://raw.githubusercontent.com/JoppeDegrijse/Coffee/main/tools/pushdienst/worker.js).
   Klik op *Deploy*.
8. **Adres kopiëren.** Bovenaan je worker staat het adres, iets als `https://coffee-push.koffiepot123.workers.dev`.
   Stuur dat adres naar Claude. Claude zet het in de beveiliging van Coffee! (de *Content-Security-Policy*). Anders mag Coffee!
   niet met je pushdienst praten.

## Daarna in Coffee!

1. Klik op "Klik om de nieuwe versie van Coffee! te laden".
2. Ga naar *Instellingen* → *Meldingen op dit toestel* en zet de meldingen aan, als dat nog niet gebeurd is.
3. Plak bij *Ook als Coffee! gesloten is* het adres van je pushdienst en klik op **Koppelen**. Dit doe je maar op één toestel.
4. Klik op **Dit toestel aanmelden**. Doe dit op **elk toestel** waarop je meldingen wil: je gsm en je pc.
5. Klik op **Testmelding via pushdienst** om te kijken of het werkt.

## Goed om te weten

- **Gsm (Android):** de meldingen komen ook als Coffee! en Chrome dicht zijn. Gebruik je Coffee! als app op je
  beginscherm, dan staat het icoon van Coffee! bij de melding. Komen meldingen te laat? Kijk dan bij de instellingen van je gsm
  of de *batterijbesparing* voor Chrome uitstaat.
- **Pc:** Chrome of Edge moet op de achtergrond draaien. Coffee! zelf mag dicht zijn. In Chrome kies je daarvoor
  *Instellingen* → *Systeem* → *Doorgaan met het uitvoeren van apps op de achtergrond als Google Chrome is gesloten*.
- De planning wordt bijgewerkt telkens Coffee! op een van je toestellen open staat. Een herinnering die je op je pc maakt,
  komt dus ook op je gsm binnen, zonder dat je Coffee! op je gsm moet openen.
- Een melding kan tot een minuut na het juiste moment komen, want de pushdienst kijkt elke minuut.
- Het gratis abonnement van Cloudflare volstaat ruim.
- Ontkoppelen kan in *Instellingen* → *Meldingen*. Wil je alles weg, verwijder dan de worker en de KV-opslag in Cloudflare.

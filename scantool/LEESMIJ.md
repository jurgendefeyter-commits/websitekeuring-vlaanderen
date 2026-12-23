# Websitekeuring: de keuringstool op je eigen pc

Deze map bevat de keuringstool (Node.js en Playwright). Ze doorloopt een website, herkent het soort site (webshop, booking website, quote request website of company website), stelt testcases en klantreizen voor die jij goedkeurt, voert ze uit en maakt een technisch rapport en een samenvatting van één pagina voor de zaakvoerder, als HTML en PDF.

De tool heeft twee versies voor websites, en een portalkeuring voor webapps achter een login (zie stap 4b). Je kiest bij het opstarten:

| | Veilige versie (standaard) | Uitgebreide versie |
| --- | --- | --- |
| Pagina's lezen | hoogstens 50, 1 per seconde, hoogstens 10 per sectie | hoogstens 100, 3 per seconde |
| Links naar niet bezochte pagina's controleren | hoogstens 100 | alle |
| Externe links controleren | nooit | als je het vraagt |
| Gevoelige adressen opvragen (/.env, /.git, /wp-login.php, /phpinfo.php, readme.txt van plugins, /wp-json/ ...) | nee: alleen adressen die een bezoeker ook opvraagt | ja (ongeveer 50) |
| Leeg formulier indienen om te zien of het geweigerd wordt | nee | ja |
| Webshop: één product in het mandje leggen | nee: alleen kijken of de bestelknop, het mandje en de kassa werken | ja |
| Zoeken, formulieren invullen zonder te versturen, menu op gsm | ja | ja |
| Links naar andere websites openen om te zien of ze nog naar de bedoelde site leiden (één pagina per domein, hoogstens 30) | ja | ja |

Gebruik de veilige versie zolang je geen beroepsaansprakelijkheidsverzekering hebt, of als de eigenaar alleen mondeling toestemming gaf. De uitgebreide versie alleen met schriftelijke toestemming. Wat de veilige versie niet controleert, staat in het rapport onder "Niet gecontroleerd".

In beide versies logt de tool nergens in; bij een portalkeuring meld jij je zelf aan. Klantreizen stoppen altijd vlak vóór de laatste klik: de tool bestelt, betaalt, reserveert of verstuurt nooit iets. Een webshop-klantreis legt hoogstens één product in een winkelmandje; dat is geen bestelling.

Keur alleen sites waarvoor de eigenaar toestemming gaf.

## 1. Wat je nodig hebt

| Wat | Waarvoor | Waar |
| --- | --- | --- |
| Node.js 22 LTS (minstens 20) | draait de tool; npm zit erbij | https://nodejs.org (kies "LTS") |
| Een terminal | de commando's hieronder typen | Windows: PowerShell · Mac: Terminal |
| Internet | de site keuren, Playwright installeren, de lekkendatabank ophalen | |
| Een gratis account bij Wordfence | de databank met gekende lekken in WordPress-plugins | https://www.wordfence.com |
| Een teksteditor (optioneel) | rapporten of instellingen bekijken | bv. Visual Studio Code |

Controleer na de installatie van Node.js in een nieuwe terminal:

```
node -v
npm -v
```

`node -v` moet v20 of hoger tonen.

## 2. Eenmalig installeren

Pak de ZIP uit, bijvoorbeeld naar `Documenten\websitekeuring`. Open een terminal in de map `scantool`:

- Windows: open de map in Verkenner, klik in de adresbalk, typ `powershell` en druk op Enter.
- Mac: open Terminal, typ `cd ` (met spatie) en sleep de map in het venster, dan Enter.

Voer dan uit, in deze volgorde:

```
npm install
npx playwright install chromium
```

Het eerste haalt de onderdelen op (map `node_modules`, ongeveer 20 MB). Het tweede haalt de browser die de tool gebruikt (ongeveer 150 MB). Op Linux is soms ook `npx playwright install-deps chromium` nodig; op Windows en Mac niet.

## 3. Wordfence-sleutel aanmaken en instellen

De tool vergelijkt de plugin- en WordPress-versies die ze op een site ziet met de lekkendatabank van Wordfence Intelligence. Die databank is gratis, ook voor commercieel gebruik, maar vraagt een API-sleutel.

1. Maak een gratis account aan op https://www.wordfence.com en log in.
2. Open het onderdeel Wordfence Intelligence en zoek de pagina over de Vulnerability Data Feed (API). Maak daar een API-sleutel aan en kopieer hem.
3. Bewaar de sleutel in je wachtwoordmanager. Zet hem nooit in een bestand dat je doorstuurt of online zet.

De databank ophalen (in de map `scantool`):

Windows (PowerShell):

```
$env:WORDFENCE_API_KEY="plak-hier-je-sleutel"
npm run lekken-bijwerken
```

Mac:

```
WORDFENCE_API_KEY="plak-hier-je-sleutel" npm run lekken-bijwerken
```

De tool bewaart de databank in `data/lekken-index.json`. Doe dit één keer per week, of vlak voor een keuring. Zonder die databank werkt de keuring ook, maar staat in het rapport "gekende lekken niet gecontroleerd".

Lukt het ophalen niet (bijvoorbeeld HTTP 401 of 403), kijk dan na of de sleutel volledig gekopieerd is. Wordfence wijzigt soms hoe de sleutel meegestuurd moet worden; de tool stuurt hem als `Authorization: Bearer <sleutel>` naar `https://www.wordfence.com/api/intelligence/v3/vulnerabilities/production`.

## 4. Het menu (de gewone manier)

Windows: dubbelklik op `Websitekeuring.cmd` in de map `scantool`. Of in een terminal in die map:

```
npm start
```

Eerst kies je de versie:

```
Kies de versie:
  1  Veilige versie (aanbevolen zonder beroepsverzekering)
  2  Uitgebreide versie
  3  Portalkeuring (webapp achter een login)
Keuze [1]:
```

Enter kiest de veilige versie. Voor de uitgebreide versie vraagt de tool of de eigenaar schriftelijk toestemming gaf. Boven het menu staat altijd welke versie actief is. Wisselen kan met keuze 8.

Daarna krijg je:

```
  1  Nieuwe keuring
  2  Herkeuring van een eerder gekeurde site
  3  Testcases kiezen voor een site (zonder te testen)
  4  Rapporten openen
  5  Lekkendatabank bijwerken (Wordfence)
  6  Uitproberen met de testsite
  7  Uitleg
  8  Andere versie kiezen (veilig of uitgebreid)
  0  Stoppen
```

Typ het nummer en druk op Enter. Bij een vraag met `(J/n)` is Enter hetzelfde als ja, bij `(j/N)` hetzelfde als nee.

- **1 Nieuwe keuring** vraagt het adres, of de eigenaar toestemming gaf, en of je de standaardinstellingen wilt. Daarna loopt de keuring (zie hieronder).
- **2 Herkeuring** toont de sites die al gekeurd zijn met de laatste datum en score. Kies er een; de tool gebruikt hetzelfde adres en dezelfde testcases als de vorige keer en vergelijkt met de vorige keuring.
- **3 Testcases kiezen** gebruikt de laatste scan van een site om de testcases voor de volgende keuring klaar te zetten, zonder iets te testen. Handig na een gesprek met de klant.
- **4 Rapporten openen** opent de map van een keuring in Verkenner.
- **5 Lekkendatabank bijwerken** haalt de Wordfence-databank op (stap 3). Staat de sleutel niet in `WORDFENCE_API_KEY`, dan vraagt het menu hem en kan het hem op deze pc onthouden in `data\wordfence-sleutel.txt`. Het menu waarschuwt als de databank ouder is dan 7 dagen.
- **6 Uitproberen met de testsite** start een testsite op je eigen pc en keurt ze meteen (zie stap 5).

### Zo verloopt een keuring

1. **Scan.** De tool bekijkt de pagina's en doet de passieve securitycontroles. Tegelijk kijkt ze na wat de wet vraagt: start de site met meten vóór de bezoeker toestemming gaf, is er een privacyverklaring, staat het ondernemingsnummer erop (en klopt het), staan adres en e-mail erop, heeft een webshop verkoopvoorwaarden, uitleg over terugsturen en een knop om een aankoop online te herroepen, en kan een bezoeker op de gsm inzoomen. Dat komt in het rapport onder "Privacy en wettelijke vermeldingen" en in de samenvatting als aparte score.
2. **Sitetype.** De tool herkent het soort site en zegt waaraan, bijvoorbeeld "WooCommerce gevonden in de broncode; 2 productpagina's met een knop om te bestellen". Een webshop wordt het pas met echt winkelbewijs (mandje, productpagina of bestelknop). Alleen een winkelscript in de broncode geeft "mogelijk webshop". Zo is een woord als "Boeken" in het menu ook niet genoeg voor een booking website.
3. **Sitetype bevestigen.** De tool stelt twee vragen. Eerst: "Wat is het hoofdtype van deze site?" Enter houdt wat de tool herkende.

```
  1  Company website        6  Content website (blog, nieuws)
  2  Webshop (B2C)          7  Landing page
  3  Webshop (B2B)          8  Portfolio
  4  Booking website        9  Web application
  5  Quote request website 10  Other (marktplaats, forum, documentatie, iets anders)
```

Daarna: "Zit er nog iets in?" Typ de nummers van de extra types, bijvoorbeeld `2 6` voor een bedrijf dat ook een webshop en een blog heeft. Typ `0` als er niets extra is. De site krijgt dan de klantreizen van het hoofdtype en van elk extra type.

Het type bepaalt ook welke regels gelden: verkoopvoorwaarden, het herroepingsrecht (14 dagen) en de online herroepingsknop worden alleen nagekeken bij een webshop voor consumenten, ook als die webshop een extra type is. Je keuze wordt per site bewaard; bij een herkeuring vraagt de tool het niet opnieuw. Zonder bevestiging staat "niet bevestigd" in het rapport.

Web application en Other hebben geen eigen klantreizen. Dan lopen de algemene controles (en bij een web application ook het zoeken van de contactgegevens), en het rapport zegt dat erbij. Bestaat een site vooral uit een aanmeldscherm, dan stelt de tool voor om over te schakelen naar de portalkeuring.
4. **Testcases goedkeuren.** Je ziet een lijst zoals deze:

```
 Nr  Kies  Prio    Testcase
  1  [x]   High    Alle menu-items openen een werkende pagina  /
  2  [x]   Medium  Zoekfunctie geeft een resultatenpagina  /
  3  [x]   High    Contactformulier weigert een lege inzending  /contact
  4  [-]   High    Contactformulier komt echt aan bij de eigenaar  /contact  (na afspraak, niet automatisch)
  6  [x]   High    Klantreis webshop: klant zoekt een product en vindt het  /
  7  [x]   High    Klantreis webshop: product in het mandje en door tot vlak vóór betalen (met afhaling)  /product/rundsgehakt/  !! Legt één product in een winkelmandje (geen bestelling).
  8  [x]   Medium  Klantreis gsm: het menu werkt op een smartphone  /
```

`[x]` wordt uitgevoerd, `[ ]` niet, `[-]` kan niet automatisch. Wat je kunt typen:

| Typ | Wat het doet |
| --- | --- |
| `2 5` of `3-6` | die testcases aan- of uitzetten |
| `a` / `g` | alles aan / alles uit |
| `v` | het voorstel van de tool terugzetten |
| `i 7` | uitleg bij testcase 7 |
| `+` | eigen testcase toevoegen: een pagina moet een tekst tonen, een pagina moet werken, of iets om met de hand te testen (komt als notitie in het rapport) |
| `x 9` | eigen testcase 9 verwijderen |
| `t` | het hoofdtype en de extra types zelf kiezen als de tool zich vergist |
| Enter of `ok` | starten |
| `s` | stoppen zonder te testen |

Je keuze wordt per site bewaard in `runs/<domein>/testcases-keuze.json`. Bij een herkeuring vraagt de tool "Dezelfde testcases als bij de vorige keuring gebruiken?", zodat de vergelijking eerlijk blijft.

5. **Playwright-tests.** De gekozen testcases lopen in een onzichtbare browser.
6. **Rapport.** Zoals vroeger, met het sitetype bovenaan (en of je het bevestigde) en de klantreizen bij "Geteste klantprocessen". Veiligheidsonderdelen die in de veilige versie maar deels gecontroleerd werden en niets opleverden, staan als "beperkt gecontroleerd" zonder score, in plaats van 100 "in orde".

### Klantreizen per sitetype

| Sitetype | Klantreis | Stopt vóór |
| --- | --- | --- |
| Webshop | product zoeken en terugvinden in de resultaten | – |
| Webshop | productpagina, één product in het mandje, mandje openen, naar de kassa; bij afhaling: kijkt of afhalen te kiezen is | "Bestelling plaatsen" (niets ingevuld) |
| Booking website | reservatieknoppen op de startpagina werken, formulier openen, invullen met testgegevens. Externe dienst (Zenchef, Resengo, Calendly ...): kijkt alleen of de module laadt | bevestigen |
| Quote request website | offerteknoppen op de startpagina werken, formulier openen, alle velden invullen met testgegevens, knop staat klaar | verzenden |
| Company website, Portfolio, Web application | via het menu naar Contact, daar staat telefoon, e-mail of formulier | – |
| Content website | een artikel openen vanuit de lijst en kunnen lezen; er staat een datum bij; zoeken vindt het artikel; de RSS-feed werkt | – |
| Landing page | op een gsm is meteen een knop of formulier te zien; het formulier invullen met testgegevens | verzenden |
| Landing page | een campagnelink met UTM-codes opent de pagina en de codes blijven staan | – |
| Portfolio | een project openen vanuit het overzicht; de beelden laden | – |
| Elke site | menu op gsm-formaat openen en een menu-item kiezen | – |

Testgegevens zijn altijd herkenbaar: naam "Test Websitekeuring", e-mail test@websitekeuring.vlaanderen, telefoon 0470000000 en bij een bericht "TEST door websitekeuring.vlaanderen: dit formulier wordt niet verstuurd."

**De harde grens** zit in `src/veiligheid.js` en geldt voor elke test:

- Alles wat iets verstuurt (POST, PUT ...) wordt in de browser geblokkeerd. Enige uitzondering: in de webshop-klantreis het verzoek dat één product in het mandje legt.
- Verzoeken die een bestelling of conceptbestelling aanmaken, en elke betaaldienst (Mollie, Stripe, PayPal, Bancontact ...), worden altijd geblokkeerd, ook als gewone paginaweergave.
- Knoppen als "Bestelling plaatsen", "Betalen", "Verzenden", "Bevestigen" worden nooit aangeklikt.
- `npm run zelftest` controleert die regels in een paar seconden.

Een echte bestelling, betaling of inzending testen kan alleen op een testomgeving en met schriftelijke toestemming van de eigenaar. Dat zit bewust niet in de tool.

In de veilige versie vervalt het mandje: de webshop-klantreis kijkt dan alleen of de productpagina een bruikbare bestelknop toont en of het mandje en de kassa openen. Ook "Contactformulier weigert een lege inzending" staat dan op `[-]` (alleen in de uitgebreide versie).

In de uitgebreide versie: laat de eigenaar weten dat er tijdens de keuring één product in een winkelmandje kan belanden. Dat mandje verdwijnt vanzelf; er komt geen bestelling of mail bij hem binnen. Wil hij dat niet, zet de klantreis dan uit bij het goedkeuren.

### Zonder menu

```
npm run keuring -- https://www.voorbeeld.be
```

Let op de twee streepjes na `keuring`. Zonder menu is de **veilige versie** de standaard; voeg `--uitgebreid` toe voor de uitgebreide versie. Ook dan krijg je de stap "testcases goedkeuren". Handige opties:

| Optie | Betekenis | Standaard |
| --- | --- | --- |
| `--uitgebreid` | de uitgebreide versie (zie de tabel bovenaan) | uit: veilige versie |
| `--max-paginas 50` | hoogstens zoveel pagina's bekijken | 50 veilig, 100 uitgebreid |
| `--vertraging 2000` | wachttijd tussen pagina's in milliseconden (zachter voor kleine servers) | 1000 veilig, 300 uitgebreid |
| `--per-sectie 10` | hoogstens zoveel pagina's per sectie, bv. per /product/ | 10 veilig, 25 uitgebreid |
| `--extern` | ook externe links controleren (alleen uitgebreid) | uit |
| `--geen-vragen` | niets vragen: het voorstel (of de bewaarde keuze voor die site) gebruiken | uit |

Voorbeeld: `npm run keuring -- https://www.voorbeeld.be --max-paginas 30 --vertraging 2000`

Een keuring duurt meestal 2 tot 10 minuten. De uitkomst staat in `runs/<domein>/<datum-en-uur>/`:

- `samenvatting.pdf`: één pagina voor de zaakvoerder
- `rapport.pdf` en `rapport.html`: het technische rapport voor de webdeveloper
- `bevindingen.json`, `scores.json`, `scan.json`, `testcases.json`: ruwe gegevens

**Links naar andere websites:** de tool opent per extern domein één gelinkte pagina, zoals een bezoeker die op de link klikt (zonder afbeeldingen, zonder iets aan te klikken). Leidt de link naar een pornosite, een gok- of spamsite (meestal een vervallen domeinnaam die iemand anders opkocht), dan is dat Very High: dezelfde dag melden. Een domeinnaam die te koop staat is Medium; een omleiding naar een andere website is een aanwijzing om na te kijken. Van een ongepaste pagina bewaart de tool alleen de gevonden kenmerken, nooit de tekst of de titel. Facebook, Instagram, LinkedIn, YouTube en andere grote platformen worden overgeslagen.

Toont de terminal `!! DEZELFDE DAG MELDEN`, dan is er iets ernstigs gevonden (bijvoorbeeld een plugin met een ernstig lek of een leesbare geheime sleutel). Bel of mail de eigenaar dezelfde dag; wacht niet op het rapport.

**API-inventaris:** achteraan het technische rapport staat een bijlage met alle koppelingen (API's) die de site zelf gebruikt. De kolom "Openbaar bedoeld?" staat meestal op "te bevestigen": vraag de eigenaar of de webdeveloper om dat aan te vullen. Een melding "Koppeling toont mogelijk persoonsgegevens" is een aanwijzing; kijk eerst of de gegevens ook gewoon op de pagina staan voor je ze als lek meldt. De tool bewaart alleen veldnamen en aantallen, nooit de gegevens zelf.

**Veilig na uitgebreid:** doe je een herkeuring met de veilige versie na een uitgebreide keuring, dan tellen meldingen die alleen de uitgebreide versie kan vinden (bv. een leesbaar /.env) niet als "hersteld". Het rapport zegt hoeveel er niet opnieuw gecontroleerd zijn. De samenvatting toont dan geen scoreverschil, omdat de twee versies niet hetzelfde meten. Gebruik voor een herkeuring dus best dezelfde versie als voor de keuring.

**Herkeuring:** kies in het menu "Herkeuring", of voer dezelfde opdracht later opnieuw uit voor hetzelfde domein. De tool vergelijkt dan automatisch met de vorige keuring in `runs/` en toont wat hersteld, open of nieuw is. Verwijder of verplaats de map `runs/<domein>` dus niet tussen keuring en herkeuring.

## 4b. Portalkeuring: een webapp achter een login

Kies bij het opstarten **3**, of typ `npm run portaal -- https://dev.voorbeeld.be/app/map`. Keur alleen een portal waarvoor de eigenaar schriftelijk toestemming gaf, liefst op een testomgeving.

1. Er opent een browservenster. Meld je daar zelf aan, ook met een code als dat nodig is. De tool leest of bewaart je wachtwoord niet, en de sessie verdwijnt als het venster sluit.
2. Zie je het eerste scherm? Druk dan in de terminal op Enter.
3. De tool toont de schermen die ze in het menu vond. Mist er een, open het in het venster en typ `+`. Typ nummers om schermen weg te laten. Enter start.
4. De tool opent elk scherm, noteert fouten, mislukte gegevensverzoeken en laadtijd, en doet de gewone securitycontroles. Ze kijkt ook of de schermen zonder aanmelding dicht zijn. Klik intussen niet in het venster.
5. Daarna wisselt de tool nog eens tussen de schermen zonder te herladen, zoals een gebruiker dat doet, en meet ze hoe lang dat duurt. Een scherm dat na herladen trager is dan 3 seconden, opent ze nog twee keer; de middelste van de drie metingen telt.
6. Op elk scherm opent de tool ook de tabbladen (hoogstens vijf) en de eerste rij van een tabel. Alleen openen: opslaan blijft geblokkeerd.
7. Op elk scherm draait een toegankelijkheidstoets (axe-core, WCAG 2.2 niveau A en AA). Op de eerste drie schermen loopt de tool ook met de Tab-toets langs de elementen om te zien of de focus zichtbaar is.
8. Daarna bootst de tool een storing na, alleen in het browservenster: eerst krijgt elke gegevensvraag een antwoord 503, dan valt het netwerk weg en sluit de live verbinding. Ze kijkt of de portal een waarschuwing toont en of de live verbinding vanzelf terugkomt. De server merkt daar niets van.
9. Op het einde vraagt de tool of ze de drie actieve controles mag doen (zie verder). Het antwoord is standaard nee.
10. Rapport, samenvatting en ticketlijst staan in `runs/<adres>_portaal/`, in het Nederlands en in het Engels.

**Diepere controles.** Naast de schermen leest de tool:

- hoe lang een aanmeldtoken en de sessiecookies geldig blijven, en welke aanmeldmethodes in het token staan. Ze leest alleen namen en vervaltijden, nooit de waarde van een token;
- of een wachtwoord, pincode of sleutel volledig in een API-antwoord staat. Alleen de veldnaam komt in het rapport, nooit de waarde;
- welke software en versies de portal toont (bijvoorbeeld Angular of Jetty), en of daar bekende lekken voor zijn. Daarvoor stuurt de tool alleen de naam en het versienummer van de software naar de openbare databank OSV.dev, niets over de portal. Is OSV.dev niet bereikbaar, dan staat dat bij "Niet gecontroleerd";
- of de portal kaarten ophaalt bij een GeoServer. De versie is van buitenaf niet te lezen: het rapport vraagt het team om ze te bevestigen. Er wordt niets uitgeprobeerd.

Het technische rapport heeft hiervoor een eigen deel, "Diepere controles".

**Actieve controles (alleen als je ja zegt).** Dit zijn de enige controles waarbij de tool een vraag stuurt die de portal zelf niet zou sturen. Het blijven gewone leesvragen (GET):

- *API's zonder aanmelding*: de leesadressen die de portal zelf opvroeg, elk één keer zonder sessie, één per seconde en hoogstens 60. Alleen de statuscode en de veldnamen worden bewaard. Remt de server af of antwoordt hij drie keer na elkaar niet, dan stopt de tool.
- *Herkomst (CORS)*: één leesvraag per dienst met een vreemde herkomst, om te zien of de API elke website toelaat. Het oordeel is per dienst. Een open API is gewoon als klanten ze vanuit hun eigen domein gebruiken en de aanmelding in een kop zit: dan is het een vraag aan het team. Zwaar weegt het alleen bij een dienst waar de browser een aanmeldcookie ook vanaf vreemde websites meestuurt (SameSite=None).
- *Afmelden*: helemaal op het einde klikt de tool op afmelden en herhaalt ze één leesvraag met de oude sessie. Die sessie zit alleen in het geheugen en verdwijnt met het venster. Vindt de tool geen afmeldknop, dan vraagt ze je om zelf af te melden. Werkt de oude sessie nog, dan wacht de tool 5 minuten en vraagt ze het nog één keer: laat het venster zolang open. Pas als de sessie dan nog werkt, staat het ticket vast als High. Hield de tool tijdens het afmelden zelf een verzoek tegen, dan staat er "niet te beoordelen".

De tool doet dit alleen op het adres van de portal zelf. Voor elke andere dienst die de portal gebruikt (bijvoorbeeld een kaartserver) vraagt ze eerst: "Is dit een testomgeving waarvoor je toestemming hebt?". Zeg nee als je het niet zeker weet. Verwittig het team van de portal vooraf: een firewall kan op de vragen zonder aanmelding reageren. Vindt de tool zo gegevens zonder aanmelding, dan is dat dezelfde dag te melden.

Zonder menu: `--actief` zet de actieve controles aan, `--alleen-kijken` slaat de vraag over, en `--actief-hosts host1,host2` noemt de andere diensten die een bevestigde testomgeving zijn.

**Engelse rapporten.** Naast `rapport.pdf`, `samenvatting.pdf` en `bevindingen.csv` maakt de tool dezelfde bestanden in het Engels: `report-en.pdf`, `summary-en.pdf` en `findings-en.csv` (en de html-versies). Inhoud, score en ticketnummers zijn dezelfde. Namen van schermen en foutmeldingen komen uit de portal zelf en blijven zoals ze zijn. De vertalingen staan in `src/engels.js`. Komt er in de tool een nieuwe tekst bij zonder vertaling, dan blijft die Nederlands in het Engelse rapport en meldt de tool in de terminal hoeveel teksten het zijn.

**Tickets.** Elke bevinding is een ticket met een vast nummer (PK-001, PK-002 ...), de dienst waar het thuishoort, stappen om het na te bootsen, wat verwacht is en "klaar wanneer". Een ticket houdt zijn nummer bij elke herkeuring; de nummers staan in `runs/<adres>_portaal/tickets.json`. De ticketlijst `bevindingen.csv` kan het team in zijn eigen systeem importeren. Het rapport vermeldt ook welke versie van de portal gekeurd is, als de portal die zelf publiceert.

**Aanvaard-lijst.** Zegt het team dat een bevinding verwacht gedrag is, of een risico dat het bewust aanvaardt? Zet ze dan in `runs/<adres>_portaal/aanvaard.json`. Bij de volgende keuring staat ze apart in het rapport en telt ze niet mee in de score. Een reden is verplicht, en een bevinding die dezelfde dag gemeld moet worden, kan niet aanvaard worden.

```
[
  { "ticket": "PK-008", "status": "verwacht", "reden": "Koppeling met de meldkamer is op test niet ingesteld", "door": "naam", "datum": "2026-12-23" },
  { "ticket": "PK-002", "status": "aanvaard", "reden": "Upgrade gepland in het eerste kwartaal", "door": "naam", "datum": "2026-12-23" }
]
```

**Schermlezers.** Ondersteunt de eigenaar bewust geen schermlezers? Antwoord dan nee op de vraag die de tool de eerste keer stelt, of gebruik `--zonder-schermlezers`. De punten die alleen voor schermlezers gelden (namen, labels en ARIA-attributen), staan dan apart in het rapport en tellen niet mee in de score. Contrast, klikdoelen en bediening met het toetsenbord blijven meetellen. De keuze staat in `runs/<adres>_portaal/instellingen.json`; met `--met-schermlezers` zet je ze terug.

**Scriptfout of niet-opgevangen antwoord.** Een foutmelding zonder leesbare tekst die vlak na een mislukte gegevensvraag komt (bijvoorbeeld een 404), is geen vastgelopen script. De portal vangt dat antwoord dan niet op. Dat ticket krijgt Low.

**Dekkingstabel.** Het technische rapport toont per hoofdstuk van OWASP ASVS 5.0 wat de keuring wel en niet bekeek. Zo is duidelijk wat "geen bevindingen" betekent.

**Opnieuw opmaken.** Is de tool verbeterd en wil je het rapport van een vorige portalkeuring in de nieuwe opmaak, of ook in het Engels, zonder opnieuw aan te melden? Typ `npm run heropmaak -- <map van die keuring>`. De nieuwe bestanden komen in een map ernaast met `-heropmaak` in de naam, in beide talen. Wat de oude scan niet bewaarde, zoals de plaats van een fout in de code of de tijd bij wisselen, kan dan niet verschijnen. Ook hier werkt `--zonder-schermlezers`.

Na het aanmelden blokkeert de tool opslaan, wijzigen, verwijderen en afmelden. Alleen herkenbare leesverzoeken (zoeken, sessie verlengen) mogen nog. Afmelden mag alleen in de laatste stap van de actieve controles, en dan gaat alleen het afmelden zelf door. Wanneer de tool een tabblad of een rij opent, houdt ze ook berichten over de live verbinding (WebSocket) tegen die iets zouden versturen. Terwijl je zelf in het venster klikt, doet ze dat niet: klik daarom tijdens de keuring zelf niets aan dat iets verstuurt, zoals een noodmelding.

Namen, e-mailadressen, nummers en waarden komen niet in het rapport of de bestanden, en er worden geen schermafbeeldingen gemaakt. Lees het rapport toch na voor je het doorstuurt: menunamen en foutmeldingen komen uit de portal zelf.

Staat er "Tegengehouden verzoeken" in de terminal, dan wou een scherm iets versturen. Scriptfouten op dat scherm tellen niet mee. Uitproberen kan met menu **6**, testsite **5**.

## 5. Uitproberen met de testsite

De map bevat kleine testsites met bewuste fouten. De makkelijkste weg: menu, keuze **6**. Kies het soort testsite (vereniging, webshop van een slager met afhaling, installateur met offerteaanvragen, restaurant met reservaties, portal, blog, landing page, portfolio) en of je de herstelde versie wilt. Het menu start de testsite, keurt ze en stopt ze daarna weer.

Met de hand kan het ook, met twee terminals in `scantool`. Terminal 1:

```
npm run testsite
```

(of `npm run testsite:webshop`, `npm run testsite:offerte`, `npm run testsite:reservatie`, `npm run testsite:blog`, `npm run testsite:landing`, `npm run testsite:portfolio`). Terminal 2:

```
npm run keuring -- http://localhost:4321
```

Stop daarna de testsite in terminal 1 met Ctrl+C, start de herstelde versie (bv. `npm run testsite:hersteld`, of `node testsite/server.js --type webshop --hersteld`) en voer in terminal 2 dezelfde keuring opnieuw uit. Je ziet dan een herkeuring. In de foutversies faalt telkens minstens één klantreis (de kassa geeft een fout, de offerteknop blijft uitgeschakeld, de reservatieknop leidt naar een foutpagina, het menu is onzichtbaar op gsm, de RSS-feed is stuk, de campagnelink verliest haar codes, een projectbeeld ontbreekt).

De testsite telt elke echte inzending. Op http://localhost:4321/test/inzendingen zie je na een keuring dat alles op 0 staat: er werd niets besteld of verstuurd.

De controle op gekende lekken uitproberen zonder Wordfence-sleutel kan met de nepdatabank:

- Windows: `$env:KEURING_LEKKEN_INDEX="tests\fixtures\lekken-index.json"`
- Mac: `export KEURING_LEKKEN_INDEX=tests/fixtures/lekken-index.json`

Vergeet die instelling niet weg te halen voor een echte keuring (nieuwe terminal openen volstaat).

## 6. Bijwerken naar een nieuwe versie

Pak de nieuwe ZIP uit over de oude map, of naast de oude. Wil je de herkeuringen behouden, kopieer dan de map `runs/` en `data/` naar de nieuwe map. Voer daarna opnieuw `npm install` uit. Dat is bij deze versie echt nodig: de toegankelijkheidstoets van de portalkeuring gebruikt een nieuw onderdeel (axe-core).

Keuringen van een oudere versie werken als vorige keuring voor een herkeuring. De keuze van testcases bestaat pas vanaf deze versie: bij de eerste herkeuring met deze versie krijg je dus het nieuwe voorstel, met klantreizen.

## Problemen

| Melding | Oplossing |
| --- | --- |
| `node` of `npm` wordt niet herkend | Node.js installeren en een nieuwe terminal openen |
| `Executable doesn't exist` of iets over een browser | `npx playwright install chromium` opnieuw uitvoeren |
| PowerShell weigert `npm` ("running scripts is disabled") | eenmalig `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` en bevestigen |
| De keuring stopt bij een site met een firewall of captcha | `--vertraging 2000` proberen; sommige sites weigeren automatische bezoekers |
| "lekkendatabank niet geladen" in het rapport | stap 3 uitvoeren, of menu keuze 5 |
| Het menu reageert niet op Ctrl+C | nog eens Ctrl+C, of het venster sluiten; er wordt niets half verstuurd |
| Sitetype klopt niet | bij het goedkeuren `t` typen en het juiste hoofdtype en de extra types kiezen; de keuze wordt bewaard voor die site |
| Klantreis "niet te beoordelen" | de site toonde een robotcontrole of gebruikt een externe dienst; zie de uitleg in het rapport en test eventueel met de hand |
| Webshop-klantreis: "het winkelmandje is leeg" | soms voegt een webshop toe op een manier die de tool uit voorzorg blokkeert; het rapport noemt dan het geblokkeerde verzoek. Kijk het met de hand na voor je het als fout meldt |

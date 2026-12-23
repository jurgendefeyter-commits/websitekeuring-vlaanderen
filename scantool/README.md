# Websitekeuring demo

Een eenvoudige, werkende demo van de Websitekeuring uit de conceptnota:

1. **Scan**: vindt alle pagina's van een site (sitemap.xml + interne links, respecteert robots.txt) en controleert per pagina de HTTP-status, dode links, ontbrekende afbeeldingen, scriptfouten, laadtijd, gemengde inhoud, beveiligingsheaders, certificaat en de doorverwijzing naar https.
2. **Sitetype** (`src/sitetype.js`): herkent webshop, booking website (reservaties), quote request website (offertes), content website (blog, nieuws), landing page, portfolio of company website, met eventuele extra types, aan ingebedde diensten (WooCommerce, Shopify, Zenchef, Calendly ...), productformulieren, knoppen en kernwoorden.
3. **Testcases** (`src/identify.js`, `src/klantreizen.js`): de basiscases (menu, formulieren, zoeken, contactgegevens) plus vaste klantreizen per sitetype, zoals product in het mandje tot vlak vóór betalen, of een offerteformulier invullen tot vlak vóór verzenden.
4. **Goedkeuren** (`src/goedkeuren.js`): de keurder vinkt aan of uit, bevestigt het hoofdtype en de extra types (ook web application, marktplaats, forum en documentatie, die alleen de algemene controles krijgen) en voegt eigen testcases toe. De keuze wordt per site bewaard voor de herkeuring.
5. **Playwright-tests** (`tests/keuring.spec.js`, `tests/klantreizen.js`).
6. **Rapport**: een Nederlandstalig HTML-rapport met een samenvatting voor de zaakvoerder en meetgegevens voor de webdeveloper. Een volgende run op dezelfde site toont per bevinding of ze **nieuw**, **open** of **hersteld** is (herkeuring).

Twee versies: **veilig** (standaard; alleen wat een bezoeker ziet, trage crawl, geen gevoelige paden, geen lege formulieren, geen mandje) en **uitgebreid** (`--uitgebreid`). Het menu (`npm start`, `src/menu.js`) vraagt de versie bij het opstarten en bundelt keuring, herkeuring, testcases kiezen, rapporten openen, de lekkendatabank bijwerken en de testsites. Volledige uitleg voor gebruik op een eigen pc: `LEESMIJ.md`.

Daarnaast de **portalkeuring** (`npm run portaal -- <url>`, `src/portaal.js`) voor een webapp achter een login: de keurder meldt zich zelf aan in een zichtbaar venster, daarna worden de schermen alleen bekeken (bewaking: `magVerzoekPortaal` in `src/veiligheid.js`). Testportal: `npm run testsite:portaal`.

**Veiligheid** (`src/veiligheid.js`, zelftest met `npm run zelftest`): de scan en de tests blokkeren elk verzoek dat geen GET is. Enige uitzondering: een webshop-klantreis mag één product in een winkelmandje leggen. Bestellingen, conceptbestellingen en betaaldiensten zijn altijd geblokkeerd, en knoppen om te bestellen, betalen, bevestigen of verzenden worden nooit aangeklikt. Scan alleen sites waarvoor je toestemming hebt van de eigenaar.

## Installeren

Nodig: Node.js 20 of nieuwer (22 LTS aanbevolen).

```bash
npm install
npx playwright install chromium
```

## Een keuring uitvoeren

```bash
npm run keuring -- https://www.voorbeeld.be/
```

Opties:

- `--max-paginas 100`: maximum aantal pagina's (standaard 50 in de veilige versie, 100 in de uitgebreide)
- `--vertraging 300`: wachttijd in milliseconden tussen pagina's, om de site niet te belasten (standaard 1000 veilig, 300 uitgebreid)
- `--extern`: controleer ook links naar andere websites
- Passieve securitycontroles (altijd): verouderde PHP en JS-bibliotheken, zichtbare versies, cookievlaggen (Secure, HttpOnly, SameSite), gevoelige bestanden (.env, .git, .htpasswd, backups, logs), instellingen uit een publieke phpinfo, mapinhoud, inlogpagina's, wachtwoorden via de adresbalk of naar een ander domein, sleutels en wachtwoorden in publieke scripts en HTML-commentaar, API's van de site (zie hieronder), WordPress-gebruikerslijst en XML-RPC, gekende lekken in WordPress en plugins, SPF en DMARC. Alleen GET/HEAD, nooit inloggen, nooit formulieren, nooit taakpagina's openen, nooit een gevonden sleutel gebruiken. Los uit te voeren: `node src/security.js runs/<domein>/<tijdstip>`
- API-controles (`src/api.js`, voorstel 3, niveau 1): de crawl logt elke API-oproep die de browser zelf doet (alleen veldnamen en aantallen, geen waarden), leest de `/wp-json/`-index (plugin-koppelingen en actieroutes, niet geopend), kijkt naar een vaste korte lijst van plaatsen voor API-documentatie (`/openapi.json`, `/swagger-ui/`, `/graphiql` ...) en meldt persoonsvelden in antwoorden, technische foutmeldingen, open CORS-instellingen, softwareversies in API-headers en sleutels van externe diensten (nooit gebruikt). Opeenvolgende nummers, links in antwoorden (niet geopend), externe diensten en beschermingslagen (CDN, firewall, RateLimit) komen in de bijlage "API-inventaris" van het technische rapport, met een kolom "openbaar bedoeld?" voor de eigenaar. Niet in de tool (niveau 2 of nooit): endpoints raden, ID's doorlopen, andere methodes of een vreemde Origin proberen, injecties.
- Gekende lekken: `WORDFENCE_API_KEY=... npm run lekken-bijwerken` haalt de databank van Wordfence Intelligence op (gratis sleutel) en bewaart een index in `data/lekken-index.json`. Doe dat wekelijks. Zonder index meldt de keuring "niet gecontroleerd". Een gevonden versie is een aanwijzing; een ernstig lek zonder login moet je dezelfde dag aan de eigenaar melden (de keuring toont dan `!! DEZELFDE DAG MELDEN`).
- Score Veiligheid: vijf onderdelen (software en plugins, gegevenslekken, e-mail en domein, inloggen en wachtwoorden, browserbescherming). De score is die van het zwakste onderdeel; een aanwijzing telt voor de helft. Een hoge bevinding begrenst het totaal op 60.
- Privacy en wettelijke vermeldingen (`src/wettelijk.js`, altijd, ook in de veilige versie): welke diensten van derden de site laadt (statistieken, advertentiepixels, gedragsmeting, video's, kaarten) en of ze al meten of volgcookies zetten vóór de bezoeker toestemming gaf (er wordt nooit op een cookiebanner geklikt; Google Consent Mode met "geweigerd" telt als anoniem), cookiebanner herkend, privacyverklaring aanwezig en werkend, gebruikte diensten genoemd in de privacytekst, ondernemingsnummer aanwezig en geldig (modulo-97-controle), adres en e-mailadres, contact vindbaar vanaf de startpagina, voor webshops verkoopvoorwaarden, uitleg over het herroepingsrecht en een online herroepingsknop (aanwijzing; art. VI.61/2 WER), en basis-toegankelijkheid (inzoomen op gsm, taal van de pagina, afbeeldingen zonder alt, velden zonder label). Gebruikt alleen wat de crawl al opvroeg: geen extra adressen, geen formulieren. Zelftest in `tests-unit/wettelijk.test.js`.
- Totaalscore: Veiligheid 30, Klantcontact 25, Werking 20, Privacy en wettelijke info 10, Snelheid 8, Vindbaarheid 7. Een herkeuring toont geen scoreverschil met een keuring van vóór het privacyblok (andere gewichten), en meldingen van dat blok heten dan "gevonden" in plaats van "nieuw".
- `--per-sectie 25`: steekproef, hoogstens zoveel pagina's per sectie (bv. /product/), handig voor grote webshops (standaard 10 veilig, 25 uitgebreid)

Het resultaat staat in `runs/<domein>/<tijdstip>/`:

- `samenvatting.pdf` en `samenvatting.html`: rapport van 1 pagina voor de zaakvoerder, met een totaalscore, scores per categorie (veiligheid, klantcontact, werking, privacy en wettelijke info, snelheid, vindbaarheid), wat goed is, en per probleem een oplossing en wie het moet oplossen
- `rapport.html` en `rapport.pdf`: het technische keuringsrapport, met onderaan drie feedbackvragen

Bezorg de klant de PDF-bestanden die de tool maakt. Druk `rapport.html` niet zelf af via de browser: die zet het lokale bestandspad (met je gebruikersnaam) in de kop- en voettekst. De PDF's van de tool hebben geen kop- of voettekst, en als titel alleen "Websitekeuring <domein>".

Na de keuring: zie `sjablonen/opvolgmail.md` voor de opvolgmail met de drie feedbackvragen.
- `scan.json`, `testcases.json`, `testresultaten.json`, `bevindingen.json`: de ruwe gegevens
- `playwright/`: screenshots van mislukte tests

Voer dezelfde opdracht later opnieuw uit: het rapport vergelijkt dan automatisch met de vorige keuring.

## Demo met de lokale testsite

`testsite/server.js` is een kleine verenigingssite met bewuste fouten (dode link, ontbrekende afbeelding, scriptfout, trage pagina, contactformulier zonder controle, ontbrekende beveiligingsheaders, een API met e-mailadressen, open CORS, een databankfout, een publieke OpenAPI-beschrijving, een meetscript dat zonder toestemming een _ga-cookie zet, uitgeschakeld inzoomen en geen privacyverklaring of ondernemingsnummer).

```bash
npm run testsite                          # terminal 1: site met fouten
npm run keuring -- http://localhost:4321/ # terminal 2: eerste keuring
# stop de testsite, start de herstelde versie:
npm run testsite:hersteld
npm run keuring -- http://localhost:4321/ # herkeuring: toont wat hersteld is
```

Andere testsites: `--type webshop`, `offerte`, `reservatie`, `inhoud`, `landing` of `portfolio`, telkens ook met `--hersteld`.

## Structuur

| Bestand | Rol |
|---|---|
| `src/scan.js` | crawler en technische controles |
| `src/security.js` | passieve securitycontroles |
| `src/api.js` | passieve API-controles en API-inventaris |
| `src/wettelijk.js` | privacy en wettelijke vermeldingen: toestemming, privacyverklaring, ondernemingsnummer, webshopregels, basis-toegankelijkheid |
| `src/identify.js` | testcases afleiden en de drie te automatiseren kiezen |
| `tests/keuring.spec.js` | de Playwright-tests per type case |
| `src/findings.js` | bevindingen met prioriteit en vergelijking met de vorige keuring |
| `src/report.js` | het technische HTML-rapport |
| `src/summary.js` | de samenvatting van 1 pagina: scores, advies en wie het oplost |
| `src/keuring.js` | voert alle stappen na elkaar uit |

## Nog niet in deze demo

- AI-samenvatting van de impact (de teksten zijn nu vaste regels per type fout)
- Echte formulierinzending of bestelproces testen (vraagt een testadres of testmodus van de eigenaar)
- Planning (wekelijkse of maandelijkse runs) en meldingen

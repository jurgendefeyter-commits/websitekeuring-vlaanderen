# Websitekeuring: de keuringstool op je eigen pc

Deze map bevat de keuringstool (Node.js en Playwright). Ze doorloopt een website en maakt een technisch rapport en een samenvatting van één pagina voor de zaakvoerder, als HTML en PDF. Alle controles zijn passief: de tool leest wat een gewone bezoeker ziet, vult niets in en logt niet in.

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

## 4. Een keuring uitvoeren

```
npm run keuring -- https://www.voorbeeld.be
```

Let op de twee streepjes na `keuring`. Handige opties:

| Optie | Betekenis | Standaard |
| --- | --- | --- |
| `--max-paginas 50` | hoogstens zoveel pagina's bekijken | 100 |
| `--vertraging 500` | wachttijd tussen pagina's in milliseconden (zachter voor kleine servers) | 300 |
| `--per-sectie 10` | hoogstens zoveel pagina's per sectie, bv. per /product/ | 25 |
| `--extern` | ook externe links controleren | uit |

Voorbeeld: `npm run keuring -- https://www.voorbeeld.be --max-paginas 50 --vertraging 500`

Een keuring duurt meestal 2 tot 10 minuten. De uitkomst staat in `runs/<domein>/<datum-en-uur>/`:

- `samenvatting.pdf`: één pagina voor de zaakvoerder
- `rapport.pdf` en `rapport.html`: het technische rapport voor de webbouwer
- `bevindingen.json`, `scores.json`, `scan.json`: ruwe gegevens

Toont de terminal `!! DEZELFDE DAG MELDEN`, dan is er iets ernstigs gevonden (bijvoorbeeld een plugin met een ernstig lek of een leesbare geheime sleutel). Bel of mail de eigenaar dezelfde dag; wacht niet op het rapport.

**API-inventaris:** achteraan het technische rapport staat een bijlage met alle koppelingen (API's) die de site zelf gebruikt. De kolom "Openbaar bedoeld?" staat meestal op "te bevestigen": vraag de eigenaar of de webbouwer om dat aan te vullen. Een melding "Koppeling toont mogelijk persoonsgegevens" is een aanwijzing; kijk eerst of de gegevens ook gewoon op de pagina staan voor je ze als lek meldt. De tool bewaart alleen veldnamen en aantallen, nooit de gegevens zelf.

**Herkeuring:** voer dezelfde opdracht later opnieuw uit voor hetzelfde domein. De tool vergelijkt dan automatisch met de vorige keuring in `runs/` en toont wat hersteld, open of nieuw is. Verwijder of verplaats de map `runs/<domein>` dus niet tussen keuring en herkeuring.

## 5. Uitproberen met de testsite

De map bevat een kleine testsite met bewuste fouten. Open twee terminals in `scantool`.

Terminal 1:

```
npm run testsite
```

Terminal 2:

```
npm run keuring -- http://localhost:4321
```

Stop daarna de testsite in terminal 1 met Ctrl+C, start de herstelde versie met `npm run testsite:hersteld` en voer in terminal 2 dezelfde keuring opnieuw uit. Je ziet dan een herkeuring.

De controle op gekende lekken uitproberen zonder Wordfence-sleutel kan met de nepdatabank:

- Windows: `$env:KEURING_LEKKEN_INDEX="tests\fixtures\lekken-index.json"`
- Mac: `export KEURING_LEKKEN_INDEX=tests/fixtures/lekken-index.json`

Vergeet die instelling niet weg te halen voor een echte keuring (nieuwe terminal openen volstaat).

## 6. Bijwerken naar een nieuwe versie

Pak de nieuwe ZIP uit over de oude map, of naast de oude. Wil je de herkeuringen behouden, kopieer dan de map `runs/` en `data/` naar de nieuwe map. Voer daarna opnieuw `npm install` uit.

## Problemen

| Melding | Oplossing |
| --- | --- |
| `node` of `npm` wordt niet herkend | Node.js installeren en een nieuwe terminal openen |
| `Executable doesn't exist` of iets over een browser | `npx playwright install chromium` opnieuw uitvoeren |
| PowerShell weigert `npm` ("running scripts is disabled") | eenmalig `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` en bevestigen |
| De keuring stopt bij een site met een firewall of captcha | `--vertraging 1000` proberen; sommige sites weigeren automatische bezoekers |
| "lekkendatabank niet geladen" in het rapport | stap 3 uitvoeren |

// Inhoud van de themapagina's. Elke pagina beantwoordt een eigen zoekvraag met eigen uitleg en voorbeelden.
// Na een wijziging: node paginas/bouw.js
'use strict';

const fout = (titel, merkt, rapport) => `<div class="fout"><h3>${titel}</h3><p><span class="lbl">Wat de bezoeker merkt</span>${merkt}</p><p><span class="lbl">Wat in het rapport staat</span>${rapport}</p></div>`;
const stappen = (lijst) => `<div class="steps">${lijst.map(([t, p], i) => `<div><span class="n">Stap ${i + 1}</span><h3>${t}</h3><p>${p}</p></div>`).join('')}</div>`;
const sectie = (html, cls = '') => `<section${cls ? ` class="${cls}"` : ''}><div class="w">${html}</div></section>`;

const VOET = `<footer><div class="w">
<nav aria-label="Meer over de websitekeuring"><a href="/">Websitekeuring</a><a href="/website-laten-testen/">Website laten testen</a><a href="/website-audit/">Website audit</a><a href="/website-scan/">Website scan</a><a href="/website-controleren-op-fouten/">Zelf controleren op fouten</a><a href="/website-veiligheid/">Veiligheid</a><a href="/website-snelheid/">Snelheid</a><a href="/website-gebruiksvriendelijkheid/">Gebruiksvriendelijkheid</a><a href="/websitekeuring-kmo/">Voor kmo's</a><a href="/webshop-laten-testen/">Webshop laten testen</a><a href="/voorbeeldrapport/">Voorbeeldrapport</a></nav>
<p>Websitekeuring is een onafhankelijk initiatief rond digitale kwaliteitscontrole. Ik meld problemen en verbeterpunten, maar voer geen herstellingen uit. Het is geen dienst van de Vlaamse overheid en geen officiële of wettelijke keuring. Een melding in het rapport is geen bewijs van een beveiligingslek, en het rapport geeft geen veiligheidsgarantie. <a href="/privacy.html">Privacyverklaring</a></p>
</div></footer>`;

const paginas = [
// 1 ───────────────────────────────────────────────
{
  slug: 'website-laten-testen',
  kruimel: 'Website laten testen',
  kort: 'Hoe een softwaretester uw site test, pagina per pagina.',
  titel: 'Website laten testen door een softwaretester | Websitekeuring',
  beschrijving: 'Laat uw website testen zoals professionele software getest wordt: elke pagina, het menu, formulieren en klantprocessen. Gratis tijdens de proefperiode.',
  h1: 'Uw website laten testen door een softwaretester',
  lead: 'Een webbouwer maakt uw site, een tester probeert ze te breken. Ik test websites zoals ik al jaren bedrijfssoftware test: systematisch, met testgevallen, en met een rapport dat precies zegt wat er misloopt.',
  intro: '<p>Wie zijn eigen werk test, ziet vooral wat hij verwacht te zien. Daarom bestaat testen in de softwarewereld als apart vak. Voor een kmo-website gebeurt dat zelden: de site gaat online, iemand klikt even rond, en daarna kijkt niemand nog systematisch.</p>',
  inhoud: [
    sectie(`<div class="txt"><h2>Wat testen betekent bij een website</h2>
<p>Testen is meer dan nakijken of de startpagina opent. Een tester stelt zich de vraag: wat komt een bezoeker hier doen, en lukt dat ook? Voor een installateur is dat een offerte aanvragen. Voor een restaurant reserveren. Voor een vereniging het contactformulier of de kalender.</p>
<p>Ik werk daarom in twee lagen:</p>
<ul><li><b>Alle pagina's doorlopen.</b> Mijn keuringstool vindt via de sitemap en de interne links tot 100 pagina's en kijkt per pagina naar de status, dode links, ontbrekende afbeeldingen, scriptfouten, laadtijd en beveiligingsinstellingen.</li>
<li><b>De klantprocessen testen.</b> Uit die pagina's leidt de tool af welke processen belangrijk zijn: het menu, een contactformulier, een zoekfunctie, een bestel- of reserveerknop. De drie belangrijkste die veilig te automatiseren zijn, worden echt uitgevoerd in een browser.</li></ul>
<p>Daarna kijk ik elke melding zelf na. Een automatische test meldt soms iets dat in de praktijk geen probleem is. Wat ik niet kan bevestigen, zet ik als "te beoordelen" in het rapport, niet als fout.</p></div>`),
    sectie(`<h2>Voorbeelden van wat een test bovenhaalt</h2>
<p>Deze fouten komen uit de keuring van een verzonnen installateur, met dezelfde tool die ik voor klanten gebruik.</p>
<div class="fouten">
${fout('De knop "Offerte aanvragen" geeft een foutpagina', 'Wie een offerte wil, klikt in het menu en komt op "pagina niet gevonden". De meeste bezoekers proberen het niet opnieuw.', 'Menu-item <code>/offerte-aanvragen</code> geeft HTTP 404, gelinkt vanaf de startpagina en drie andere pagina\'s.')}
${fout('De fotogalerij laadt niet', 'De pagina met realisaties toont een lege plek waar de foto\'s hoorden te staan.', 'Scriptfout op <code>/realisaties</code>: <code>Cannot read properties of undefined (reading \'init\')</code>, met schermafbeelding.')}
${fout('Een leeg formulier gaat gewoon door', 'U krijgt lege of halve aanvragen binnen, of een bezoeker ziet geen foutmelding als hij iets vergeet.', 'Testgeval "Contactformulier weigert een lege inzending": mislukt, met de stappen die de test zette.')}
${fout('Een foto ontbreekt', 'Op een referentiepagina staat een gebroken afbeelding. Dat oogt slordig, net op de pagina die vertrouwen moet geven.', '<code>/img/realisatie-gent.jpg</code> geeft HTTP 404 op <code>/realisaties</code>.')}
</div>`, 'tight'),
    sectie(`<h2>Zo verloopt de test</h2>
${stappen([
  ['Aanvraag en toestemming', 'U vraagt de keuring aan en bevestigt dat u over de website mag beslissen. Zonder die toestemming test ik niets.'],
  ['Automatische doorloop', 'De tool doorloopt uw site rustig, met een pauze tussen pagina\'s, zodat uw site niet belast wordt.'],
  ['Klantprocessen in de browser', 'Drie belangrijke processen worden echt doorlopen. Formulieren worden nooit verstuurd en er wordt niets besteld.'],
  ['Nakijken en rapporteren', 'Ik kijk elke melding na en schrijf twee rapporten: één voor u, één voor uw webbouwer.'],
])}
<div class="box"><p><b>Ik pas zelf niets aan aan uw website.</b> Ik test en rapporteer. Herstellen doet uw webbouwer of hostingpartij, met het technische rapport als takenlijst.</p></div>`, 'tight'),
  ].join('\n'),
  faq: [
    ['Moet ik iets installeren of een login geven?', 'Neen. Ik test uw website zoals een bezoeker ze ziet, van buitenaf. U hoeft geen plugin te installeren en geen wachtwoord te geven.'],
    ['Worden mijn formulieren echt verstuurd?', 'Neen. De keuringstool blokkeert elk verzoek dat gegevens zou versturen. Ik test bijvoorbeeld wel of een leeg formulier geweigerd wordt, maar er komt geen aanvraag bij u binnen.'],
    ['Hoe lang duurt het?', 'U krijgt de samenvatting en het technische rapport binnen 5 werkdagen nadat ik uw aanvraag bevestig.'],
  ],
  verwant: ['website-audit', 'website-gebruiksvriendelijkheid', 'voorbeeldrapport', 'websitekeuring-kmo'],
},
// 2 ───────────────────────────────────────────────
{
  slug: 'website-audit',
  kruimel: 'Onafhankelijke website audit',
  kort: 'Een audit zonder verkoopsbelang, met een helder rapport.',
  titel: 'Onafhankelijke website audit voor uw zaak | Websitekeuring',
  beschrijving: 'Een website audit van iemand die niets verkoopt: geen herstellingen, geen hosting, geen SEO-pakket. Een eerlijk rapport voor u en uw webbouwer.',
  h1: 'Een onafhankelijke website audit',
  lead: 'Veel gratis audits zijn een verkoopsgesprek in vermomming: wie de fouten vindt, wil ze ook betaald oplossen. Ik verkoop geen herstellingen, geen hosting en geen marketing. Ik meld alleen wat ik vind.',
  intro: '<p>Daardoor kan het rapport eerlijk zijn in beide richtingen. Is uw site in orde, dan staat dat er. Is er een probleem, dan staat er bij wie het oplost: uw webbouwer, uw hostingpartij of wie de inhoud beheert.</p>',
  inhoud: [
    sectie(`<div class="txt"><h2>Waarom onafhankelijkheid ertoe doet</h2>
<p>Een audit is maar zo bruikbaar als het vertrouwen erin. Als dezelfde partij de fouten vindt en ze daarna factureert, weet u nooit zeker of een probleem echt zo dringend is. Een onafhankelijke audit haalt die twijfel weg.</p>
<ul><li><b>Geen herstellingen.</b> Ik pas niets aan uw site aan en verdien niets aan wat er gerepareerd moet worden.</li>
<li><b>Geen afrekening met uw webbouwer.</b> Het technische rapport is geschreven als een bruikbare takenlijst, niet als een beschuldiging. De meeste fouten ontstaan na de oplevering: een plugin-update, een verwijderde pagina, een nieuwe foto die te zwaar is.</li>
<li><b>Geen overdrijving.</b> Een ontbrekende beveiligingsinstelling is geen lek, en dat schrijf ik er ook zo bij. Wat ik niet kan bevestigen, heet "te beoordelen".</li></ul></div>`),
    sectie(`<div class="txt"><h2>Een website audit is geen SEO-audit</h2>
<p>Online vindt u veel "website audits" die vooral over zoekwoorden en backlinks gaan. Die hebben hun nut, maar ze beantwoorden een andere vraag. Mijn audit vertrekt vanuit kwaliteitscontrole: werkt de site zoals uw klanten verwachten?</p></div>
<div class="wrap"><table class="cmp"><thead><tr><th></th><th>Typische SEO-audit</th><th>Websitekeuring</th></tr></thead><tbody>
<tr><td>Hoofdvraag</td><td>Hoe hoog staat u in Google?</td><td>Werkt uw site voor wie er al op komt?</td></tr>
<tr><td>Wat wordt bekeken</td><td>Zoekwoorden, backlinks, concurrenten</td><td>Werking, klantprocessen, veiligheid, snelheid en de basis van vindbaarheid</td></tr>
<tr><td>Hoe</td><td>Meestal een automatisch gegenereerd rapport</td><td>Automatische doorloop plus testen in de browser plus persoonlijke controle</td></tr>
<tr><td>Wie verdient eraan</td><td>Vaak dezelfde partij die daarna optimaliseert</td><td>Niemand: ik verkoop geen herstellingen</td></tr>
</tbody></table></div>`, 'tight'),
    sectie(`<h2>Wat er in de audit staat</h2>
<p>Elke bevinding krijgt een prioriteit, zodat u weet waar u begint. Zo zagen ze eruit bij de keuring van een verzonnen installateur:</p>
<div class="fouten">
${fout('Hoog: een kapotte menulink', 'Elke bezoeker die het menu gebruikt, kan op een foutpagina terechtkomen.', 'Prioriteit <b>hoog</b>, rubriek "Eerst doen", met de pagina, het menu-item en de foutcode.')}
${fout('Middel: een traag ladende pagina', 'De pagina met realisaties doet er meer dan 3 seconden over. Veel bezoekers haken dan af.', 'Prioriteit <b>middel</b>: <code>/realisaties</code> 3,2 s tot de pagina geladen is.')}
${fout('Laag: geen SPF en DMARC voor e-mail', 'Niets zichtbaar op de site, maar oplichters kunnen makkelijker valse e-mails in uw naam sturen.', 'Prioriteit <b>laag</b>, met wie het oplost: wie uw domein en e-mail beheert.')}
${fout('Te beoordelen: geen HSTS-instelling', 'Niets. Het is een extra beschermingslaag, geen lek.', '<b>Te beoordelen</b>: telt maar half mee in de score, met uitleg waarom.')}
</div>
<div class="box"><p>De audit eindigt met een score op 100 en per onderdeel. Die score is een richtwaarde om vooruitgang te meten bij een herkeuring, geen keurmerk. Hoe ze berekend wordt, staat onderaan elk rapport.</p></div>`, 'tight'),
  ].join('\n'),
  faq: [
    ['Wat is het verschil tussen een website audit en een websitekeuring?', 'Bij mij is het hetzelfde: een onafhankelijke controle van werking, klantprocessen, veiligheid, snelheid en vindbaarheid, met een rapport voor u en een technisch rapport voor uw webbouwer.'],
    ['Waarom is de audit gratis?', 'Websitekeuring zit in een proefperiode. Ik verfijn mijn testsoftware en mijn rapporten met echte websites. Een audit die u nu aanvraagt, blijft kosteloos.'],
    ['Krijgt mijn webbouwer het rapport ook?', 'Alleen als u het doorstuurt. Beide rapporten gaan naar u. Het technische rapport is wel geschreven om rechtstreeks aan uw webbouwer te bezorgen.'],
  ],
  verwant: ['voorbeeldrapport', 'website-laten-testen', 'website-veiligheid', 'websitekeuring-kmo'],
},
// 3 ───────────────────────────────────────────────
{
  slug: 'website-scan',
  kruimel: 'Website scan',
  kort: 'Wat een online scan mist, en wat een volledige scan wel ziet.',
  titel: 'Website scan van al uw pagina\'s, nagekeken | Websitekeuring',
  beschrijving: 'Een online scan kijkt in tien seconden naar één pagina. Mijn website scan doorloopt al uw pagina\'s, test klantprocessen en wordt persoonlijk nagekeken.',
  h1: 'Een website scan van al uw pagina\'s, nagekeken door een mens',
  lead: 'Online scanners zijn handig voor een snelle indruk. Maar ze kijken meestal naar één pagina, geven een cijfer en laten u alleen met de uitleg. Mijn scan doorloopt uw hele site en eindigt bij een mens die elke melding nakijkt.',
  inhoud: [
    sectie(`<div class="txt"><h2>Wat een gratis online scan wel en niet doet</h2>
<p>Gratis tools zoals PageSpeed Insights van Google of de veiligheidscheckers van antivirusmerken zijn nuttig. Gebruik ze gerust. Ze hebben wel grenzen:</p>
<ul><li>Ze bekijken één adres, meestal de startpagina. Fouten zitten vaak dieper: een oude blogpagina, een vergeten PDF, de pagina met realisaties.</li>
<li>Ze klikken niet door uw menu en vullen geen formulier in. Of een bezoeker echt een offerte kan aanvragen, weten ze niet.</li>
<li>Ze melden alles wat technisch afwijkt, ook wat in uw geval geen probleem is. Zonder uitleg is het moeilijk om te weten wat dringend is.</li></ul></div>`),
    sectie(`<h2>Online scan of websitekeuring?</h2>
<div class="wrap"><table class="cmp"><thead><tr><th></th><th>Gratis online scan</th><th>Websitekeuring</th></tr></thead><tbody>
<tr><td>Hoeveel pagina's</td><td>Meestal één</td><td>Tot 100, gevonden via sitemap en interne links</td></tr>
<tr><td>Klantprocessen</td><td>Niet getest</td><td>Drie belangrijke processen echt doorlopen in een browser</td></tr>
<tr><td>Wat gecontroleerd wordt</td><td>Eén onderwerp: snelheid, of malware, of SEO</td><td>Werking, klantcontact, veiligheid, snelheid en vindbaarheid samen</td></tr>
<tr><td>Valse meldingen</td><td>Blijven staan</td><td>Persoonlijk nagekeken, twijfel heet "te beoordelen"</td></tr>
<tr><td>Resultaat</td><td>Een cijfer op het scherm</td><td>Samenvatting voor u, technisch rapport voor uw webbouwer</td></tr>
<tr><td>Hoe snel</td><td>Meteen</td><td>Binnen 5 werkdagen</td></tr>
</tbody></table></div>`, 'tight'),
    sectie(`<h2>Waarom nakijken nodig is</h2>
<p>Een scan zonder controle maakt fouten. Twee voorbeelden uit mijn eigen keuringen:</p>
<div class="fouten">
${fout('Een beveiligingspagina van de hostingpartij', 'Niets: de bezoeker ziet even "uw aanvraag wordt gecontroleerd" en gaat dan verder.', 'De scan zag die tussenpagina eerst als een fout in het formulier. Na controle: <b>niet te beoordelen</b>, geen fout. De tool herkent zulke pagina\'s nu zelf.')}
${fout('Ontbrekende beveiligingsinstellingen', 'Niets. Het zijn extra beschermingslagen.', 'Een online scanner noemt dit vaak "kritiek". In mijn rapport staat het als <b>te beoordelen</b>, met de uitleg dat het geen lek is.')}
</div>
<div class="txt" style="margin-top:22px"><h2>Wat mijn scan per pagina bekijkt</h2>
<ul><li>Of de pagina opent, en welke foutcode ze anders geeft</li><li>Dode links naar andere pagina's en documenten</li><li>Afbeeldingen die niet laden</li><li>Scriptfouten in de browser</li><li>De laadtijd, met een melding boven 3 seconden</li><li>Onbeveiligde onderdelen op een beveiligde pagina</li><li>Het certificaat, de doorverwijzing naar https en de beveiligingsinstellingen van de server</li></ul>
<p>Uw site wordt rustig doorlopen, met een pauze tussen pagina's. De scan vraagt alleen pagina's op: hij logt nooit in, verstuurt geen formulieren en wijzigt niets.</p></div>`, 'tight'),
  ].join('\n'),
  faq: [
    ['Kan ik de scan zelf starten op deze website?', 'Neen. Ik scan alleen websites waarvan de eigenaar het vraagt, via het aanvraagformulier. Zo weet ik zeker dat ik toestemming heb.'],
    ['Belast de scan mijn website?', 'Nauwelijks. De tool vraagt pagina\'s één voor één op, met een pauze ertussen, ongeveer zoals een rustige bezoeker.'],
  ],
  verwant: ['website-controleren-op-fouten', 'website-snelheid', 'website-veiligheid', 'website-laten-testen'],
},
// 4 ───────────────────────────────────────────────
{
  slug: 'website-controleren-op-fouten',
  kruimel: 'Website controleren op fouten',
  kort: 'Acht controles die u zelf in tien minuten doet.',
  titel: 'Website controleren op fouten: 8 controles zelf doen',
  beschrijving: 'Zo controleert u uw website zelf op fouten in tien minuten: menu, formulier, gsm, foutpagina\'s en oude pagina\'s. Plus wat u zelf niet kunt zien.',
  h1: 'Uw website zelf controleren op fouten',
  lead: 'U hoeft geen techneut te zijn om de meest zichtbare fouten te vinden. Met deze acht controles bent u in tien minuten rond. Daarna leest u welke fouten u zelf niet kunt zien.',
  zijkant: ['Ik doe de controles die u zelf niet kunt doen', 'Alle pagina\'s, niet alleen de startpagina', 'Rapport binnen 5 werkdagen'],
  inhoud: [
    sectie(`<div class="txt"><h2>Acht controles in tien minuten</h2>
<ol>
<li><b>Klik elk menu-item aan, op uw gsm.</b> Niet op de computer: de meeste bezoekers komen met hun telefoon. Opent elke pagina? Klapt het menu goed open en dicht?</li>
<li><b>Stuur uw eigen contactformulier.</b> Komt het bericht aan, en in welke mailbox? Kijk ook in de map ongewenste e-mail. Een formulier dat stil faalt, kost aanvragen zonder dat u het merkt.</li>
<li><b>Verstuur het formulier eens leeg.</b> Krijgt u een duidelijke melding, of gaat het gewoon door?</li>
<li><b>Tik op uw telefoonnummer.</b> Op een gsm moet dat meteen bellen. Lukt dat niet, dan is het nummer gewoon tekst.</li>
<li><b>Typ een adres dat niet bestaat</b>, bijvoorbeeld <code>uwzaak.be/test123</code>. Ziet u een nette foutpagina met een weg terug, of een kale melding?</li>
<li><b>Zoek in Google op <code>site:uwzaak.be</code>.</b> Staan er oude pagina's tussen, zoals "kopie van", "test" of een actie van drie jaar geleden?</li>
<li><b>Kijk naar het slotje in de adresbalk</b> en typ uw adres eens met <code>http://</code> ervoor. U hoort automatisch naar de beveiligde versie te gaan.</li>
<li><b>Lees uw startpagina met de ogen van een nieuwe klant.</b> Staat er binnen vijf seconden wat u doet, waar u zit en hoe men u bereikt? Kloppen openingsuren, prijzen en het jaartal onderaan?</li>
</ol></div>`),
    sectie(`<h2>Wat u zelf niet ziet</h2>
<p>Sommige fouten zijn voor een bezoeker onzichtbaar of verstopt op pagina's waar u zelf nooit komt. Die vind ik met mijn keuringstool:</p>
<div class="fouten">
${fout('Scriptfouten', 'Een knop of galerij doet soms niets, zonder foutmelding.', 'De exacte foutmelding uit de browser, met de pagina waarop ze optreedt.')}
${fout('Dode links op oude pagina\'s', 'Een klant die een oud blogartikel of een PDF zoekt, komt op een foutpagina.', 'Elke link naar een foutpagina, met de pagina\'s die ernaar verwijzen.')}
${fout('Onbeveiligde onderdelen', 'Soms een waarschuwing in de browser, soms niets.', 'Afbeeldingen of scripts die nog via http laden op een https-pagina.')}
${fout('E-mail en domein', 'Niets, tot iemand valse e-mails in uw naam verstuurt.', 'Of SPF en DMARC voor uw domein ingesteld zijn, en wie dat oplost.')}
</div>`, 'tight'),
    sectie(`<div class="txt"><h2>Wanneer controleren?</h2>
<p>Fouten ontstaan zelden bij de oplevering. Ze sluipen erin na een update van WordPress of een plugin, na het verwijderen of hernoemen van een pagina, of na een verhuis naar een andere hostingpartij. Controleer dus telkens na zo'n wijziging, en daarnaast een paar keer per jaar.</p>
<p>Vindt u iets? Noteer de pagina, wat u deed en wat er gebeurde, liefst met een schermafbeelding. Daarmee kan uw webbouwer het snel oplossen. Mijn technische rapport doet precies dat voor elke bevinding.</p></div>`, 'tight'),
  ].join('\n'),
  faq: [
    ['Welk gratis hulpmiddel kan ik zelf gebruiken?', 'Voor snelheid is PageSpeed Insights van Google een goede start. Voor uw vindbaarheid toont Google Search Console welke pagina\'s Google kent en welke fouten het ziet. Beide zijn gratis.'],
    ['Wat als ik iets vind?', 'Bezorg uw webbouwer de pagina, wat u deed en wat er gebeurde. Wilt u een volledig overzicht, vraag dan een gratis websitekeuring aan.'],
  ],
  verwant: ['website-scan', 'website-gebruiksvriendelijkheid', 'website-laten-testen', 'voorbeeldrapport'],
},
// 5 ───────────────────────────────────────────────
{
  slug: 'website-veiligheid',
  kruimel: 'Website veiligheid controleren',
  kort: 'Zichtbare beveiliging nagekeken, zonder te hacken.',
  titel: 'Website veiligheid controleren, zonder te hacken',
  beschrijving: 'Ik controleer wat aan de buitenkant van uw website zichtbaar is: certificaat, verouderde software, openstaande bestanden en e-mailinstellingen. Zonder hacken.',
  h1: 'De veiligheid van uw website controleren, zonder te hacken',
  lead: 'Veel lekken beginnen bij iets dat gewoon zichtbaar is: een verouderde versie, een vergeten back-up, een beheerlogin die openstaat. Ik kijk naar wat iedereen van buitenaf kan zien, zoals een aanvaller dat ook zou doen. Maar ik probeer nooit binnen te geraken.',
  zijkant: ['Alleen passieve controles, altijd met toestemming', 'Uitleg in gewone taal, met wie het oplost', 'Rapport binnen 5 werkdagen'],
  inhoud: [
    sectie(`<div class="txt"><h2>Wat ik controleer</h2>
<p>De veiligheidscontrole bestaat uit vijf onderdelen. Elk onderdeel krijgt een score, en de score voor veiligheid is die van het zwakste onderdeel. Eén groot gat wordt dus niet weggemiddeld door de rest.</p></div>
<div class="wrap"><table class="cmp"><thead><tr><th>Onderdeel</th><th>Voorbeelden van wat ik nakijk</th></tr></thead><tbody>
<tr><td>Software en plugins</td><td>Verouderde PHP-versie, oude JavaScript-bibliotheken, zichtbare versies van CMS, plugins en server</td></tr>
<tr><td>Gegevenslekken</td><td>Publiek bereikbare bestanden zoals <code>.env</code>, <code>.git</code>, back-ups en logbestanden, mappen waarvan de inhoud zichtbaar is</td></tr>
<tr><td>E-mail en domein</td><td>SPF en DMARC, zodat niemand zomaar e-mail in uw naam kan versturen</td></tr>
<tr><td>Inloggen en wachtwoorden</td><td>Publieke beheerlogin, op te vragen gebruikersnamen, formulieren die gegevens onbeveiligd versturen</td></tr>
<tr><td>Browserbescherming</td><td>Certificaat, doorverwijzing naar https, beveiligingsinstellingen zoals HSTS en Content-Security-Policy, cookievlaggen</td></tr>
</tbody></table></div>`),
    sectie(`<h2>Voorbeelden van meldingen</h2>
<div class="fouten">
${fout('De server toont zijn softwareversie', 'Niets. Maar een aanvaller weet zo meteen naar welke bekende lekken hij moet zoeken.', 'Laag: de header die de versie toont, en dat de hostingpartij die kan verbergen.')}
${fout('Een back-upbestand staat online', 'Niets, tot iemand het downloadt. Een back-up kan wachtwoorden en klantgegevens bevatten.', 'Hoog: het adres van het bestand, nooit de inhoud. Het rapport toont geen gevoelige gegevens.')}
${fout('Geen DMARC voor e-mail', 'Klanten kunnen een valse factuur "van u" krijgen die echt lijkt.', 'Middel of laag, met wie het oplost: wie uw domein en e-mail beheert.')}
${fout('Gebruikersnamen zijn op te vragen', 'Niets. Maar wie wachtwoorden wil raden, heeft de helft van het werk al.', 'Middel: welke WordPress-functie de namen toont en hoe de webbouwer ze afschermt.')}
</div>`, 'tight'),
    sectie(`<div class="txt"><h2>Waar ik stop</h2>
<p>Ik doe geen ethisch hacken en geen penetratietest. Concreet:</p>
<ul><li>Ik vraag alleen pagina's en bestanden op, zoals een gewone bezoeker. Ik vul niets in en verstuur niets.</li>
<li>Ik probeer nooit in te loggen en raad geen wachtwoorden.</li>
<li>Vind ik een bestand dat er niet hoort, dan meld ik dat het bestaat. Ik lees het niet uit en bewaar het niet.</li>
<li>Een versie met een gekend lek is een <b>aanwijzing</b>, geen bewijs. Ik probeer het lek niet uit. Een aanwijzing telt daarom maar half mee in de score.</li></ul>
<p>Een melding in het rapport is dus geen bewijs van een lek, en een goede score is geen veiligheidsgarantie. Het rapport toont wat van buitenaf zichtbaar was, zodat uw webbouwer en hostingpartij weten waar ze moeten kijken.</p></div>
<div class="box"><p><b>Wat u zelf kunt doen, staat op elke samenvatting:</b> tweestapsverificatie op het beheer van uw site en op uw mailbox, een wachtwoordmanager met een apart lang wachtwoord per account, en een eigen login per medewerker in plaats van een gedeelde.</p></div>`, 'tight'),
  ].join('\n'),
  faq: [
    ['Is dit een penetratietest?', 'Neen. Een penetratietest probeert actief binnen te dringen en vraagt een apart, ondertekend akkoord. Mijn controle blijft passief: ik kijk alleen naar wat van buitenaf zichtbaar is.'],
    ['Kan de controle mijn website beschadigen?', 'Neen. Ik vraag alleen pagina\'s en bestanden op, met een pauze ertussen. Er wordt niets ingevuld, verstuurd of gewijzigd.'],
    ['Wie lost de meldingen op?', 'Dat staat bij elke melding: meestal uw webbouwer, soms uw hostingpartij of wie uw domein en e-mail beheert.'],
  ],
  verwant: ['website-audit', 'webshop-laten-testen', 'website-scan', 'voorbeeldrapport'],
},
// 6 ───────────────────────────────────────────────
{
  slug: 'website-snelheid',
  kruimel: 'Website snelheid testen',
  kort: 'De laadtijd van elke pagina, niet alleen de startpagina.',
  titel: 'Website snelheid testen op elke pagina | Websitekeuring',
  beschrijving: 'Snelheidstests meten meestal alleen uw startpagina. Ik meet de laadtijd van elke pagina, wijs de trage aan en zeg wat de oorzaak meestal is.',
  h1: 'De snelheid van uw website testen, pagina per pagina',
  lead: 'De startpagina is vaak snel, want daar heeft de webbouwer op gelet. De trage pagina\'s zitten dieper: de fotogalerij, de realisaties, een productpagina met tien grote foto\'s. Daar haken bezoekers af.',
  inhoud: [
    sectie(`<div class="txt"><h2>Waarom elke pagina telt</h2>
<p>Bezoekers komen niet altijd binnen via uw startpagina. Wie op Google zoekt naar "badkamer renoveren Gent", landt misschien rechtstreeks op uw pagina met realisaties. Laadt die traag, dan is dat zijn eerste indruk van uw zaak.</p>
<p>Daarom meet ik de laadtijd van elke pagina die mijn keuringstool vindt, tot de pagina volledig geladen is. Pagina's die er langer dan 3 seconden over doen, komen in het rapport, de traagste eerst.</p></div>`),
    sectie(`<h2>Wat traag maakt, en wie het oplost</h2>
<div class="fouten">
${fout('Foto\'s rechtstreeks van de camera', 'De pagina bouwt traag op, vooral op een gsm met mobiele data.', 'De trage pagina\'s met hun laadtijd. Oplossing: afbeeldingen verkleinen en comprimeren. Wie: webbouwer of wie de inhoud beheert.')}
${fout('Te veel plugins en scripts', 'Elke pagina laadt traag, ook als er weinig op staat.', 'Gelijkaardige laadtijden over de hele site. Oplossing: overbodige plugins en scripts verwijderen. Wie: webbouwer.')}
${fout('Geen caching of compressie', 'Ook terugkerende bezoekers wachten telkens even lang.', 'Oplossing: caching en compressie aanzetten. Wie: webbouwer, eventueel met de hostingpartij.')}
${fout('Ontbrekende bestanden', 'De pagina blijft wachten op iets dat er niet meer is.', 'Elk bestand dat een foutcode geeft, zoals een verwijderde foto of een oud script.')}
</div>`, 'tight'),
    sectie(`<div class="txt"><h2>Hoe u mijn meting leest</h2>
<p>Ik meet vanaf een server met een snelle verbinding. Op een gsm met mobiele data duurt het meestal langer, dus een pagina die bij mij al traag is, is dat voor uw bezoekers zeker. De meting is vooral bedoeld om de trage pagina's te vinden en ze te vergelijken bij een herkeuring.</p>
<p>Wilt u daarnaast weten hoe Google uw snelheid op een gsm beoordeelt, gebruik dan gratis <a href="https://pagespeed.web.dev/" target="_blank" rel="noopener">PageSpeed Insights</a>. Die test geeft per pagina de Core Web Vitals, de snelheidsmaten die Google gebruikt. Mijn rapport zegt u op welke pagina's u die test best eerst doet.</p></div>
<div class="box"><p>In het voorbeeldrapport van een verzonnen installateur bleek de startpagina snel, maar deed <code>/realisaties</code> er 3,2 seconden over. Dezelfde pagina had ook een ontbrekende foto en een scriptfout in de galerij. Trage pagina's hebben vaak meer dan één probleem.</p></div>`, 'tight'),
  ].join('\n'),
  faq: [
    ['Wat is een goede laadtijd?', 'Mik op minder dan 2 à 3 seconden. Boven 3 seconden haken merkbaar meer bezoekers af, daarom meld ik pagina\'s vanaf die grens.'],
    ['Kan ik mijn snelheid zelf testen?', 'Ja, met PageSpeed Insights van Google. Test dan niet alleen uw startpagina, maar ook uw zwaarste pagina\'s, zoals een fotogalerij of productpagina.'],
  ],
  verwant: ['website-scan', 'webshop-laten-testen', 'website-controleren-op-fouten', 'website-gebruiksvriendelijkheid'],
},
// 7 ───────────────────────────────────────────────
{
  slug: 'website-gebruiksvriendelijkheid',
  kruimel: 'Gebruiksvriendelijkheid website',
  kort: 'Kan een bezoeker doen waarvoor hij komt?',
  titel: 'Gebruiksvriendelijkheid van uw website laten testen',
  beschrijving: 'Kan een bezoeker u bellen, een offerte aanvragen of het menu gebruiken op zijn gsm? Ik test de gebruiksvriendelijkheid van uw website vanuit uw klant.',
  h1: 'Is uw website gebruiksvriendelijk voor uw klanten?',
  lead: 'Een mooie website is niet altijd een bruikbare. Wat telt, is of een bezoeker kan doen waarvoor hij komt: u bellen, een offerte aanvragen, reserveren, iets kopen. Ik test dat vanuit het standpunt van uw klant.',
  inhoud: [
    sectie(`<div class="txt"><h2>Wat ik nakijk</h2>
<p>Ik test de technische kant van gebruiksvriendelijkheid: alles wat een bezoeker tegenhoudt of laat afhaken. Voor de keuring stel ik per site de vraag: wat komen bezoekers hier doen? Daaruit volgen de klantprocessen die getest worden.</p>
<ul><li><b>Navigatie:</b> opent elk menu-item een werkende pagina, zonder foutmelding of scriptfout?</li>
<li><b>Contact:</b> staan telefoon of e-mail op de startpagina, en werkt de link om te bellen?</li>
<li><b>Formulieren:</b> weigert een formulier een lege of onvolledige inzending met een duidelijke melding?</li>
<li><b>Zoeken, bestellen, reserveren:</b> werkt de knop, en komt de bezoeker op de juiste pagina?</li>
<li><b>Doodlopende wegen:</b> links naar foutpagina's, ontbrekende afbeeldingen, onderdelen die niet laden.</li></ul></div>`),
    sectie(`<h2>Kleine fouten, grote gevolgen</h2>
<div class="fouten">
${fout('De telefoonlink werkt niet', 'Een gsm-gebruiker tikt op uw nummer om te bellen en krijgt een foutpagina.', 'De foute link en de pagina\'s waarop hij staat. Oplossing: een correcte <code>tel:</code>-link. Wie: webbouwer.')}
${fout('Geen contactgegevens op de startpagina', 'Wie snel wil bellen, moet eerst zoeken naar de contactpagina.', 'Testgeval "Telefoon of e-mailadres staat op de startpagina": mislukt.')}
${fout('Een menu-item leidt nergens naartoe', 'Een bezoeker klikt, komt op een foutpagina en verliest het vertrouwen.', 'Testgeval "Alle menu-items openen een werkende pagina": mislukt, met het menu-item, de foutcode en een schermafbeelding.')}
${fout('Het formulier zegt niet wat er mis is', 'De bezoeker drukt op verzenden en er gebeurt niets, of alles verdwijnt.', 'Testgeval "Contactformulier weigert een lege inzending", met de stappen die de test zette.')}
</div>`, 'tight'),
    sectie(`<div class="txt"><h2>Wat deze keuring niet is</h2>
<p>Een volledige gebruikerstest laat echte mensen opdrachten uitvoeren terwijl een onderzoeker meekijkt. Dat is waardevol, maar ook duur en tijdrovend. Mijn keuring is een technische controle van de klantprocessen, aangevuld met mijn eigen blik als tester. Ze vindt wat bezoekers tegenhoudt, niet of uw teksten overtuigen of uw kleuren bevallen.</p>
<p>Voor de meeste kmo's is dat de beste eerste stap: eerst moet alles werken, daarna kunt u verfijnen.</p></div>`, 'tight'),
  ].join('\n'),
  faq: [
    ['Test u ook op een gsm?', 'Ik kijk onder andere of telefoonlinks werken en of pagina\'s vlot laden. Zelf op uw eigen gsm doorklikken blijft een goede aanvulling: zie de acht controles die u zelf kunt doen.'],
    ['Welke klantprocessen test u?', 'Dat hangt af van uw site. Meestal het menu, het contactformulier en de contactgegevens. Bij een webshop of reservatiesite ook de knoppen die naar bestellen of reserveren leiden.'],
  ],
  verwant: ['website-laten-testen', 'website-controleren-op-fouten', 'webshop-laten-testen', 'website-snelheid'],
},
// 8 ───────────────────────────────────────────────
{
  slug: 'websitekeuring-kmo',
  kruimel: 'Website audit voor kmo\'s',
  kort: 'Voor zaken zonder eigen IT-afdeling.',
  titel: 'Website audit voor kmo\'s en zelfstandigen | Websitekeuring',
  beschrijving: 'Een website audit op maat van Vlaamse kmo\'s en zelfstandigen: geen IT-kennis nodig, een samenvatting in gewone taal en een takenlijst voor uw webbouwer.',
  h1: 'Een website audit voor kmo\'s en zelfstandigen',
  lead: 'Grote bedrijven hebben testers die elke wijziging nakijken. Een kmo heeft meestal een website die één keer gebouwd werd, een webbouwer die af en toe iets aanpast en niemand die systematisch controleert. Daar is deze keuring voor gemaakt.',
  inhoud: [
    sectie(`<div class="txt"><h2>Herkenbaar?</h2>
<ul><li>Uw site werd een paar jaar geleden gebouwd en sindsdien vooral bijgewerkt met nieuwe foto's en teksten.</li>
<li>U weet niet zeker of het contactformulier nog altijd aanvragen doorstuurt.</li>
<li>De webbouwer van toen is niet meer bereikbaar, of u twijfelt of het onderhoud echt gebeurt.</li>
<li>U krijgt mails van bureaus die "dringende fouten" op uw site gevonden hebben en die meteen willen oplossen.</li></ul>
<p>Dan helpt een onafhankelijke keuring: een duidelijk overzicht van wat werkt en wat niet, van iemand die er niets aan verkoopt.</p></div>`),
    sectie(`<h2>Wat u krijgt</h2>
<div class="fouten">
<div class="fout"><h3>Voor u: één pagina</h3><p>Een score op 100 en per onderdeel, wat goed is, wat eerst moet gebeuren en wie het oplost. Geen vakjargon.</p></div>
<div class="fout"><h3>Voor uw webbouwer: het technische rapport</h3><p>Elke bevinding met pagina, meetwaarde, tijdstip en waar nodig een schermafbeelding. Hij kan meteen aan de slag.</p></div>
</div>
<div class="txt" style="margin-top:26px"><h2>Wie lost wat op?</h2>
<p>Ik voer zelf geen herstellingen uit. Bij elke bevinding staat wie ze best oplost:</p></div>
<div class="wrap"><table class="cmp"><thead><tr><th>Wie</th><th>Typische punten</th></tr></thead><tbody>
<tr><td>Uw webbouwer</td><td>Kapotte menulinks, scriptfouten, trage pagina's, verouderde plugins, beveiligingsinstellingen</td></tr>
<tr><td>Uw hostingpartij</td><td>Verouderde PHP-versie, zichtbare serverversie, caching en compressie</td></tr>
<tr><td>Wie uw domein en e-mail beheert</td><td>SPF en DMARC tegen valse e-mails in uw naam</td></tr>
<tr><td>Wie de inhoud beheert, vaak uzelf</td><td>Ontbrekende foto's, dode links in teksten, oude pagina's en acties</td></tr>
</tbody></table></div>`, 'tight'),
    sectie(`<div class="txt"><h2>Voor welke zaken?</h2>
<p>Voor elke kmo of zelfstandige waarvan de website klanten moet opleveren of informeren. Denk aan een installateur met een offerteformulier, een restaurant met reservaties, een slager of bakker met een kleine webshop, een kinesist met een afsprakenpagina, of een vereniging met een kalender en inschrijvingen. De keuring past zich aan uw site aan: welke klantprocessen getest worden, hangt af van wat uw bezoekers komen doen.</p>
<h2 style="margin-top:28px">Wat het kost</h2>
<p>Tijdens de proefperiode is de keuring volledig gratis: geen abonnement, geen verborgen kosten en geen verplichting achteraf. Op termijn kan Websitekeuring een betalende dienst worden. Een keuring die u nu aanvraagt, blijft kosteloos. Uw feedback op het rapport is welkom, maar vrijblijvend.</p></div>`, 'tight'),
  ].join('\n'),
  faq: [
    ['Heb ik technische kennis nodig?', 'Neen. De samenvatting is geschreven voor de zaakvoerder. Het technische rapport stuurt u door naar uw webbouwer.'],
    ['Wie zit achter Websitekeuring?', 'Een onafhankelijke IT-professional met meer dan 20 jaar IT-ervaring, waarvan ruim 7 jaar in softwaretesting, ISTQB Certified Tester Foundation Level. Ik verkoop geen herstellingen.'],
    ['Is dit een officiële keuring?', 'Neen. Websitekeuring is een onafhankelijk initiatief, geen dienst van de Vlaamse overheid en geen wettelijke keuring.'],
  ],
  verwant: ['website-audit', 'voorbeeldrapport', 'webshop-laten-testen', 'website-controleren-op-fouten'],
},
// 9 ───────────────────────────────────────────────
{
  slug: 'webshop-laten-testen',
  kruimel: 'Webshop laten testen',
  kort: 'Productpagina\'s, winkelmand en afrekenen nagekeken.',
  titel: 'Webshop laten testen: van productpagina tot kassa',
  beschrijving: 'Laat uw webshop testen: productpagina\'s, winkelmandknoppen, zoekfunctie, afbeeldingen en beveiliging. Zonder echte bestellingen. Ook voor WooCommerce.',
  h1: 'Uw webshop laten testen',
  lead: 'Bij een webshop kost elke fout meteen omzet. Een knop "In winkelmand" die niet reageert, een productfoto die ontbreekt of een betaalpagina met een waarschuwing in de browser: de klant koopt gewoon ergens anders.',
  zijkant: ['Productpagina\'s, winkelmand en zoekfunctie', 'Nooit een echte bestelling', 'Rapport binnen 5 werkdagen'],
  inhoud: [
    sectie(`<div class="txt"><h2>Wat een webshop anders maakt</h2>
<p>Een webshop heeft veel meer pagina's dan een gewone site, en ze veranderen voortdurend: nieuwe producten, uitverkochte artikels, prijsaanpassingen, een nieuwe versie van WooCommerce of Shopify-apps. Elke wijziging kan iets breken op een pagina waar u zelf zelden komt.</p>
<p>Bij grote webshops neem ik daarom een steekproef per onderdeel, bijvoorbeeld 25 pagina's per productcategorie. Zo komt elk type pagina aan bod zonder dat uw shop zwaar belast wordt.</p></div>`),
    sectie(`<h2>Wat ik nakijk</h2>
<div class="fouten">
${fout('Knoppen naar winkelmand en kassa', 'De klant klikt op "In winkelmand" of "Afrekenen" en komt op een foutpagina, of er gebeurt niets.', 'Of de knoppen een werkende pagina openen, met scriptfouten en foutcodes per pagina.')}
${fout('Productfoto\'s en -pagina\'s', 'Lege plekken waar een foto hoort, of een product dat via het menu nog bereikbaar is maar een foutpagina geeft.', 'Elke ontbrekende afbeelding en elke dode link, met de pagina\'s die ernaar verwijzen.')}
${fout('Publiek bereikbare taakpagina\'s', 'Niets. Maar iedereen kan zo een zware taak op uw shop starten, zoals het bijwerken van alle producten.', 'Hoog: welke interne taakpagina\'s publiek openstaan, en of ze in de sitemap staan.')}
${fout('Beveiliging van de betaalweg', 'Een waarschuwing in de browser op het moment dat de klant wil betalen.', 'Certificaat, https-doorverwijzing, onbeveiligde onderdelen en formulieren die gegevens onbeveiligd versturen.')}
</div>`, 'tight'),
    sectie(`<div class="txt"><h2>Zonder echte bestellingen</h2>
<p>Mijn keuringstool blokkeert elk verzoek dat iets zou versturen of wijzigen. Ik plaats dus nooit een bestelling, leg niets in uw voorraad vast en maak geen klantaccount aan. Ik test of de weg naar de kassa open ligt, niet de betaling zelf.</p>
<p>Wilt u ook het afrekenen zelf laten testen, dan kan dat alleen in overleg, met een testmodus van uw betaalprovider of een testproduct. Dat spreken we vooraf af.</p>
<h2 style="margin-top:28px">Ook de rest van uw shop</h2>
<p>Een webshop krijgt dezelfde volledige keuring als elke andere site: snelheid van product- en categoriepagina's, verouderde plugins, zichtbare versies, e-mailinstellingen tegen valse facturen in uw naam, en de basis van vindbaarheid zoals een sitemap. Alles samen in één samenvatting en één technisch rapport.</p></div>`, 'tight'),
  ].join('\n'),
  faq: [
    ['Werkt dit voor WooCommerce, Shopify of andere platformen?', 'Ja. Ik test uw webshop van buitenaf, zoals een klant hem ziet. Sommige controles, zoals de taakpagina\'s of gebruikersnamen, zijn specifiek voor WordPress en WooCommerce.'],
    ['Krijg ik bestellingen of mails binnen door de test?', 'Neen. Er wordt niets besteld en geen enkel formulier verstuurd.'],
    ['Mijn shop heeft duizenden producten. Kan dat?', 'Ja. Ik neem dan een steekproef per categorie, zodat elk soort pagina getest wordt en uw shop niet belast wordt.'],
  ],
  verwant: ['website-veiligheid', 'website-snelheid', 'website-gebruiksvriendelijkheid', 'voorbeeldrapport'],
},
// 10 ──────────────────────────────────────────────
{
  slug: 'voorbeeldrapport',
  kruimel: 'Voorbeeldrapport',
  kort: 'Bekijk en download een volledig voorbeeld.',
  titel: 'Website audit voorbeeld: rapport en samenvatting',
  beschrijving: 'Bekijk een volledig voorbeeld van een website audit: de samenvatting voor de zaakvoerder en het technische rapport voor de webbouwer, met uitleg.',
  h1: 'Een website audit als voorbeeld',
  lead: 'Zo ziet het rapport eruit dat u ontvangt. Het voorbeeld gaat over een verzonnen installateur. De keuring zelf is echt uitgevoerd, met dezelfde tool en dezelfde rapporten die klanten krijgen.',
  inhoud: [
    sectie(`<h2>Download het voorbeeld</h2>
<div class="dl">
<a class="doc" href="/voorbeeld/voorbeeld-samenvatting-zaakvoerder.pdf" download><img src="/voorbeeld/voorbeeld-samenvatting.webp" alt="Eerste pagina van de voorbeeldsamenvatting" width="150" height="150" loading="lazy"><div><span class="who">Voor de zaakvoerder</span><h3>Samenvatting van één pagina</h3><p>Score op 100 en per onderdeel, wat goed is, wat eerst moet gebeuren en wie het oplost.</p><span class="lnk">Download de voorbeeldsamenvatting (PDF, 1 pagina)</span></div></a>
<a class="doc" href="/voorbeeld/voorbeeld-technisch-rapport-webbouwer.pdf" download><img src="/voorbeeld/voorbeeld-rapport.webp" alt="Eerste pagina van het technische voorbeeldrapport" width="150" height="150" loading="lazy"><div><span class="who">Voor de webbouwer</span><h3>Technisch rapport</h3><p>Elke bevinding met pagina, meetwaarde, tijdstip en schermafbeelding, plus de geteste klantprocessen.</p><span class="lnk">Download het technische voorbeeldrapport (PDF, 6 pagina's)</span></div></a>
</div>`),
    sectie(`<div class="txt"><h2>Zo leest u de samenvatting</h2>
<p>De keuring van de verzonnen site <code>www.installateur-voorbeeld.be</code> doorliep 11 pagina's en testte 3 klantprocessen. Totaalscore: <b>78 op 100, voldoende</b>. Per onderdeel:</p></div>
<div class="cats">
<div class="cat"><span>Veiligheid</span><div class="bar"><i style="width:86%"></i></div><span>86</span></div>
<div class="cat"><span>Klantcontact</span><div class="bar"><i style="width:100%"></i></div><span>100</span></div>
<div class="cat"><span>Werking</span><div class="bar"><i class="low" style="width:20%"></i></div><span>20</span></div>
<div class="cat"><span>Snelheid</span><div class="bar"><i style="width:85%"></i></div><span>85</span></div>
<div class="cat"><span>Vindbaarheid</span><div class="bar"><i style="width:100%"></i></div><span>100</span></div>
</div>
<div class="txt" style="margin-top:20px">
<p>Het lage cijfer voor werking valt meteen op. De oorzaak staat eronder bij "Wat er moet gebeuren", gerangschikt op dringendheid:</p>
<ul><li><b>Eerst:</b> niet alle menu-items werken. De knop "Offerte aanvragen" leidt naar een pagina die niet bestaat. Wie lost het op: de webbouwer.</li>
<li><b>Binnenkort:</b> een script loopt vast op de pagina met realisaties, die pagina laadt traag (3,2 seconden) en er ontbreekt een foto.</li>
<li><b>Later:</b> vier kleinere punten, zoals de zichtbare serverversie en ontbrekende SPF en DMARC voor e-mail.</li></ul>
<p>Ook wat goed is, staat erbij: het contactformulier weigert een lege inzending, telefoon en e-mail staan op de startpagina, alle pagina's zijn bereikbaar en bezoekers gaan automatisch naar de beveiligde versie.</p></div>`, 'tight'),
    sectie(`<div class="txt"><h2>Zo leest uw webbouwer het technische rapport</h2>
<p>Het technische rapport telt 6 pagina's. Bovenaan een telling per prioriteit (in het voorbeeld 1 hoog, 4 middel, 5 laag of te beoordelen). Daarna:</p>
<ul><li><b>Veiligheid per onderdeel:</b> vijf onderdelen met elk een score. De score voor veiligheid is die van het zwakste onderdeel.</li>
<li><b>Geteste klantprocessen:</b> per testgeval de stappen en het resultaat. In het voorbeeld mislukte "Alle menu-items openen een werkende pagina", met de foutmelding en een schermafbeelding.</li>
<li><b>Voor de webbouwer:</b> elke bevinding met pagina en meetgegevens, bijvoorbeeld <code>/img/realisatie-gent.jpg (HTTP 404)</code> of <code>Laadtijd tot load-event: /realisaties 3232 ms</code>.</li></ul></div>
<div class="box"><p><b>Na de herstelling: herkeuring.</b> Bij een volgende keuring vergelijkt het rapport met de vorige en toont het per bevinding of ze <b>nieuw</b>, nog <b>open</b> of <b>hersteld</b> is. Zo ziet u zwart op wit wat uw webbouwer opgelost heeft.</p></div>`, 'tight'),
  ].join('\n'),
  faq: [
    ['Is dit een echt klantrapport?', 'Neen. De website, het bedrijf en het adres zijn verzonnen, zodat er geen gegevens van klanten in staan. De keuring zelf is wel echt uitgevoerd met dezelfde keuringstool.'],
    ['Hoe snel krijg ik mijn eigen rapport?', 'Binnen 5 werkdagen nadat ik uw aanvraag bevestig, de samenvatting en het technische rapport samen per e-mail.'],
  ],
  ctaTitel: 'Wilt u zo\'n rapport over uw eigen website?',
  verwant: ['website-audit', 'website-laten-testen', 'websitekeuring-kmo', 'website-veiligheid'],
},
];

module.exports = { paginas, VOET };

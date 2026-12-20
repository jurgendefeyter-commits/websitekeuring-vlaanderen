// Inhoud van de themapagina's. Elke pagina beantwoordt een eigen zoekvraag met eigen uitleg en voorbeelden.
// Na een wijziging: node paginas/bouw.js
'use strict';

const fout = (titel, merkt, rapport) => `<div class="fout"><h3>${titel}</h3><p><span class="lbl">Wat de bezoeker merkt</span>${merkt}</p><p><span class="lbl">Wat in het rapport staat</span>${rapport}</p></div>`;
const stappen = (lijst) => `<div class="steps">${lijst.map(([t, p], i) => `<div><span class="n">Stap ${i + 1}</span><h3>${t}</h3><p>${p}</p></div>`).join('')}</div>`;
const sectie = (html, cls = '') => `<section${cls ? ` class="${cls}"` : ''}><div class="w">${html}</div></section>`;

const VOET = `<footer><div class="w">
<nav aria-label="Meer over de websitekeuring"><a href="/">Websitekeuring</a><a href="/website-laten-testen/">Website laten testen</a><a href="/#voorbeeld">Voorbeeldrapport</a><a href="/#aanvragen">Gratis keuring aanvragen</a></nav>
<p>Websitekeuring is een onafhankelijk initiatief rond digitale kwaliteitscontrole. Ik meld problemen en verbeterpunten, maar voer geen herstellingen uit. Het is geen dienst van de Vlaamse overheid en geen officiële of wettelijke keuring. De keuring is informatief: een melding is geen bewijs van een beveiligingslek, en het rapport geeft geen garantie dat een website veilig of foutloos is. Ik keur een website alleen met toestemming van de eigenaar. Beslissingen op basis van het rapport neemt u zelf; ik ben daarvoor niet aansprakelijk. <a href="/privacy.html">Privacyverklaring</a></p>
</div></footer>`;

const paginas = [
// 1 ───────────────────────────────────────────────
{
  slug: 'website-laten-testen',
  kruimel: 'Website laten testen',
  kort: 'Hoe een softwaretester uw site test, pagina per pagina.',
  titel: 'Website laten testen | Gratis website audit voor kmo\'s',
  beschrijving: 'Laat uw website testen door een onafhankelijke softwaretester: fouten, gebruiksvriendelijkheid, snelheid, veiligheid en vindbaarheid. Gratis voor kmo\'s.',
  h1: 'Gratis onafhankelijke websitekeuring voor Vlaamse kmo\'s',
  lead: 'Werkt uw website zoals uw klanten verwachten? Laat uw website professioneel controleren op technische fouten, gebruiksvriendelijkheid, snelheid, veiligheid en vindbaarheid.',
  intro: '<p><a class="btn" href="/#aanvragen">Vraag uw gratis websitekeuring aan</a></p><p class="note">Uw rapport binnen 5 werkdagen. Geen abonnement, geen verborgen kosten, geen aankoopverplichting.</p>',
  inhoud: [
    sectie(`<div class="txt"><h2>Wat testen betekent bij een website</h2>
<p>Een webdeveloper maakt uw site, een tester probeert ze te breken. Wie zijn eigen werk test, ziet vooral wat hij verwacht te zien. Daarom bestaat testen in de softwarewereld als apart vak. Voor een kmo-website gebeurt dat zelden: de site gaat online, iemand klikt even rond, en daarna kijkt niemand nog systematisch. Ik test websites zoals ik al jaren bedrijfssoftware test.</p>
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
  ['Nakijken en rapporteren', 'Ik kijk elke melding na en schrijf twee rapporten: één voor u, één voor uw webdeveloper.'],
])}
<div class="box"><p><b>Ik pas zelf niets aan aan uw website.</b> Ik test en rapporteer. Herstellen doet uw webdeveloper of hostingpartij, met het technische rapport als takenlijst.</p></div>`, 'tight'),
  ].join('\n'),
  faq: [
    ['Wat is het verschil met een gratis online SEO-scan?', 'Een online scan geeft u in enkele seconden een automatische score, meestal alleen voor vindbaarheid. Dat is nuttig, maar het zegt niet of uw website ook werkt. Ik test of bezoekers kunnen doen waarvoor ze komen: formulieren, knoppen, links en de werking op gsm. Elke melding kijk ik zelf na. Vindbaarheid is één van de vijf onderdelen van de keuring. En omdat ik geen websites bouw en geen herstellingen verkoop, heb ik er geen enkel belang bij dat uw score laag uitvalt.'],
    ['Moet ik iets installeren of een login geven?', 'Neen. Ik test uw website zoals een bezoeker ze ziet, van buitenaf. U hoeft geen plugin te installeren en geen wachtwoord te geven.'],
    ['Worden mijn formulieren echt verstuurd?', 'Neen. De keuringstool blokkeert elk verzoek dat gegevens zou versturen. Ik test bijvoorbeeld wel of een leeg formulier geweigerd wordt, maar er komt geen aanvraag bij u binnen.'],
    ['Hoe lang duurt het?', 'U krijgt de samenvatting en het technische rapport binnen 5 werkdagen nadat ik uw aanvraag bevestig.'],
  ],
  verwant: [
    ['/#voorbeeld', 'Voorbeeldrapport', 'Bekijk en download een volledig voorbeeld.'],
    ['/#wie', 'Wie zit erachter?', 'Een ISTQB-gecertificeerd softwaretester met 20+ jaar IT-ervaring.'],
    ['/#gratis', 'Waarom gratis?', 'De keuring zit in een vrijblijvende proefperiode.'],
    ['/privacy.html', 'Privacyverklaring', 'Wat ik met uw gegevens doe, en wat niet.'],
  ],
},
];

module.exports = { paginas, VOET };

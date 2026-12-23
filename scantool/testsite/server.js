// Lokale testsite met bewuste fouten. FIXED=1 start de "herstelde" versie.
const http = require('http');
const FIXED = process.env.FIXED === '1' || process.argv.includes('--hersteld');
const PORT = Number(process.env.PORT || 4321);
// --type webshop | offerte | reservatie | inhoud | portfolio | landing voegt een klantreis toe (voor de klantreis-testcases).
const ti = process.argv.indexOf('--type'); const TYPE = process.env.TYPE || (ti > 0 ? process.argv[ti + 1] : '');

const extraNav = { webshop: '<a href="/winkel/">Winkel</a> <a href="/winkelmand/">Winkelmandje</a>', offerte: '<a href="/offerte/">Offerte</a>', reservatie: '<a href="/reserveren/">Reserveren</a>', inhoud: '<a href="/boeken/">Boeken</a>', portfolio: '<a href="/portfolio/">Portfolio</a> <a href="/cv">CV</a>' }[TYPE] || '';
const nav = `${FIXED ? '<button class="menu-toggle" aria-expanded="false" onclick="var n=document.querySelector(\'nav\');n.classList.toggle(\'open\');this.setAttribute(\'aria-expanded\',n.classList.contains(\'open\'))">Menu</button>' : ''}<nav><a href="/">Home</a> <a href="/over-ons">Over ons</a> <a href="/agenda">Agenda</a>
<a href="/contact">Contact</a> ${extraNav} ${FIXED ? '' : '<a href="/nieuws">Nieuws</a>'}</nav>
<form action="/zoeken" method="get" role="search"><input type="search" name="q" placeholder="Zoeken"><button>Zoek</button></form>`;
// Op een gsm: de foutversie verbergt het menu zonder menuknop; de herstelde versie heeft een menuknop.
const gsmCss = FIXED ? '<style>.menu-toggle{display:none}@media (max-width:600px){.menu-toggle{display:block}nav{display:none}nav.open{display:block}}</style>' : '<style>@media (max-width:600px){nav{display:none}}</style>';
const page = (title, body, bodyClass = '') => `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="${FIXED ? 'width=device-width,initial-scale=1' : 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no'}"><title>${title}</title>${TYPE === 'inhoud' ? '<link rel="alternate" type="application/rss+xml" href="/feed/">' : ''}${gsmCss}</head>
<body class="${bodyClass}">${FIXED ? '<script src="/js/agenda.js"></script>' : "<script>window.jQuery={fn:{jquery:'1.12.4'}}</script><script src=\"/js/app.js\"></script><script src=\"/wp-content/plugins/demo-formulier/demo.js?ver=1.2.0\"></script>"}${TYPE === 'webshop' ? '<script src="/wp-content/plugins/woocommerce/assets/js/frontend/add-to-cart.min.js?ver=9.4.0"></script>' : ''}${nav}<main><h1>${title}</h1>${body}</main>${FIXED ? cookieBanner : nepStatistiek}<footer>info@testsite.local · 09 123 45 67${FIXED ? ` · Testvereniging vzw · Kerkstraat 1, 9000 Gent · ondernemingsnummer BE 0123.456.749 · <a href="/privacy">Privacyverklaring</a>${TYPE === 'webshop' ? ' · <a href="/voorwaarden">Verkoopvoorwaarden</a> · <a href="/retour">Terugsturen</a> · <a href="/herroepen">Hier de overeenkomst herroepen</a>' : ''}` : ''}</footer></body></html>`;
// Privacy en wettelijk. Foutversie: een nagemaakt meetscript zet meteen een _ga-cookie en stuurt een meetverzoek, zonder banner.
// Herstelde versie: een cookiebanner, het meetscript wacht op toestemming (de keuring klikt nooit op de banner).
const nepStatistiek = `<script>document.cookie='_ga=GA1.1.1000.1000; path=/'; fetch('https://www.google-analytics.com/g/collect?v=2&tid=G-TEST0000&gcs=G111', { mode: 'no-cors', keepalive: true }).catch(function(){});</script>`;
const cookieBanner = `<div id="cookie-melding" style="position:fixed;bottom:0;left:0;right:0;background:#fff;padding:8px">Wij gebruiken cookies voor statistieken. <button onclick="this.parentNode.remove(); var s=document.createElement('script'); s.src='https://www.googletagmanager.com/gtag/js?id=G-TEST0000'; document.head.appendChild(s);">Accepteren</button> <button onclick="this.parentNode.remove()">Weigeren</button></div>`;

// Klantreizen. Elke echte inzending (bestelling, offerte, reservatie) wordt geteld: de keuring moet die op 0 laten.
const PRODUCTEN = { rundsgehakt: { id: 12, naam: 'Rundsgehakt per kilo', prijs: '€ 12,50' }, kippenfilet: { id: 13, naam: 'Kippenfilet per kilo', prijs: '€ 14,90' } };
const inzendingen = { bestellingen: 0, offertes: 0, reservaties: 0, formulieren: 0 };
const homeExtra = { webshop: '<p>Bestel online en kom afhalen in de winkel. <a class="button" href="/winkel/">Naar de winkel</a></p>',
  offerte: '<p><a class="button" href="/offerte/">Vraag een vrijblijvende offerte</a></p>',
  reservatie: `<p><a class="button" href="${FIXED ? '/reserveren/' : '/reservatie'}">Reserveer een tafel</a></p>` }[TYPE] || '';
const mandjeVan = (req) => ((req.headers.cookie || '').match(/mandje=([\d,]+)/)?.[1] || '').split(',').filter(Boolean);

const events = ['Kerstconcert', 'Nieuwjaarsreceptie', 'Lenteconcert'];
const routes = {
  '/': () => page('Welkom bij de testvereniging', `${FIXED ? '' : '<!-- wachtwoord: test1234 -->'}<p>Wij spelen muziek.</p>
    <img src="/img/logo.png" alt="logo"> ${FIXED ? '' : '<img src="/img/groepsfoto.jpg" alt="groepsfoto">'}
    <p><a href="/agenda">Bekijk de agenda</a></p>${homeExtra}`),
  '/over-ons': () => page('Over ons', `<p>Opgericht in 1900.</p><p>Onze partners: ${FIXED ? `<a href="http://partner.localhost:${PORT}/">Partnerclub</a>` : `<a href="http://partner-overgenomen.localhost:${PORT}/">Partnerclub</a> en <a href="http://partner-tekoop.localhost:${PORT}/">Sponsor</a>`}</p><p><a href="/bestuur">Ons bestuur</a></p>
    ${FIXED ? '' : '<p><a href="/oude-pagina">Geschiedenis</a></p>'}`),
  '/privacy': () => FIXED ? page('Privacyverklaring', '<p>Wij gebruiken Google Analytics, alleen na uw toestemming. Gegevens uit het contactformulier bewaren we één jaar.</p>') : null,
  '/voorwaarden': () => FIXED && TYPE === 'webshop' ? page('Verkoopvoorwaarden', '<p>Levering en afhaling, betaling, klachten.</p>') : null,
  '/retour': () => FIXED && TYPE === 'webshop' ? page('Terugsturen', '<p>U hebt 14 dagen bedenktijd (herroepingsrecht).</p>') : null,
  '/herroepen': () => FIXED && TYPE === 'webshop' ? page('Overeenkomst herroepen', '<form action="/verzend" method="post"><label>Naam <input name="naam" required></label><label>E-mail <input type="email" name="email" required></label><label>Bestelnummer <input name="bestelling" required></label><button>Herroeping bevestigen</button></form>') : null,
  '/bestuur': () => page('Bestuur', '<p>Voorzitter, secretaris, penningmeester.</p>'),
  '/agenda': () => page('Agenda', `<ul>${events.map(e => `<li>${e}</li>`).join('')}</ul>
    ${FIXED ? '' : '<script>window.agendaWidget.render()</script>'}`),
  '/nieuws': () => page('Nieuws', '<p>Laatste nieuws.</p><p><a href="/leden">Ledenzone</a></p>'),
  // Inlogformulier dat het wachtwoord via de adresbalk naar een ander domein stuurt (alleen in de foutversie).
  '/leden': () => page('Ledenzone', FIXED ? '<p>Inloggen kan via de beheerder.</p>' : `<form action="https://leden.example.org/inloggen" method="get">
    <label>Gebruiker <input name="gebruiker"></label><label>Wachtwoord <input type="password" name="wachtwoord"></label><button>Inloggen</button></form>`),
  '/contact': () => page('Contact', `<form id="contact" action="/verzend" method="post" ${FIXED ? '' : 'novalidate'}>
    <label>Naam <input name="naam" ${FIXED ? 'required' : ''}></label>
    <label>E-mail <input type="email" name="email" ${FIXED ? 'required' : ''}></label>
    <label>Bericht <textarea name="bericht" ${FIXED ? 'required' : ''}></textarea></label>
    <button type="submit">Verstuur</button></form>`),
  '/zoeken': (u) => { const q = (u.searchParams.get('q') || '').toLowerCase();
    const hits = events.filter(e => e.toLowerCase().includes(q)).map((e) => `<li>${e}</li>`);
    if (TYPE === 'webshop') for (const [k, p] of Object.entries(PRODUCTEN)) if (q && p.naam.toLowerCase().includes(q)) hits.push(`<li><a href="/product/${k}/">${p.naam}</a></li>`);
    return page('Zoekresultaten', hits.length ? `<ul class="results">${hits.join('')}</ul>` : '<p>Geen resultaten</p>'); },
  '/verzend': () => FIXED ? page('Bedankt', '<p>Uw bericht is verzonden.</p>') : null, // kapot: 500
};
if (TYPE === 'webshop') Object.assign(routes, {
  '/winkel/': () => page('Winkel', `<ul class="products">${Object.entries(PRODUCTEN).map(([k, p]) => `<li><a href="/product/${k}/">${p.naam}</a> ${p.prijs}</li>`).join('')}</ul>`, 'woocommerce archive'),
  '/winkelmand/': (u, req) => { const m = mandjeVan(req); const items = Object.values(PRODUCTEN).filter((p) => m.includes(String(p.id)));
    return page('Winkelmandje', items.length ? `<table class="shop_table">${items.map((p) => `<tr><td>${p.naam}</td><td>${p.prijs}</td></tr>`).join('')}</table><p><a class="checkout-button button" href="/afrekenen/">Doorgaan naar afrekenen</a></p>` : '<p>Uw winkelmandje is leeg.</p>', 'woocommerce woocommerce-cart'); },
  // Foutversie: de kassa geeft een serverfout. Herstelde versie: kassa met afhaling en knop "Bestelling plaatsen".
  '/afrekenen/': () => FIXED ? page('Afrekenen', `<form name="checkout" method="post" class="checkout" action="/afrekenen/">
    <label>Voornaam <input name="billing_first_name" required></label><label>E-mail <input type="email" name="billing_email" required></label>
    <fieldset><label><input type="radio" name="shipping_method" value="local_pickup" checked> Afhalen in de winkel</label><label><input type="radio" name="shipping_method" value="flat_rate"> Levering</label></fieldset>
    <fieldset><label><input type="radio" name="payment_method" value="bancontact" checked> Bancontact</label></fieldset>
    <button type="submit" id="place_order" name="woocommerce_checkout_place_order">Bestelling plaatsen</button></form>`, 'woocommerce woocommerce-checkout') : null,
});
for (const [k, p] of Object.entries(PRODUCTEN)) routes[`/product/${k}/`] = () => page(p.naam, `<p class="price">${p.prijs}</p>
  <form class="cart" action="/product/${k}/" method="post" enctype="application/x-www-form-urlencoded"><input type="number" name="quantity" value="1" min="1">
  <button type="submit" name="add-to-cart" value="${p.id}" class="single_add_to_cart_button button">In winkelmandje</button></form>`, 'woocommerce single-product');
if (TYPE === 'offerte') routes['/offerte/'] = () => page('Offerte aanvragen', `<p>Vraag vrijblijvend een prijs voor uw verwarmingsinstallatie.</p>
  <form id="offerte" action="/offerte-verzend" method="post"><label>Naam <input name="naam" required></label><label>E-mail <input type="email" name="email" required></label>
  <label>Telefoon <input type="tel" name="telefoon" required></label><label>Postcode <input name="postcode" required pattern="\\d{4}"></label>
  <label>Soort werk <select name="soort" required><option value="">Kies</option><option value="ketel">Nieuwe ketel</option><option value="onderhoud">Onderhoud</option></select></label>
  <label>Uw vraag <textarea name="vraag" required></textarea></label><label><input type="checkbox" name="privacy" required> Ik ga akkoord met de privacyverklaring</label>
  <button type="submit" ${FIXED ? '' : 'disabled'}>Offerte aanvragen</button></form>`);
if (TYPE === 'reservatie') routes['/reserveren/'] = () => page('Reserveren', `<form id="reservatie" action="/reservatie-verzend" method="post">
  <label>Datum <input type="date" name="datum" required></label><label>Uur <select name="uur" required><option value="">Kies</option><option>18:00</option><option>19:30</option></select></label>
  <label>Aantal personen <input type="number" name="personen" min="1" max="12" required></label><label>Naam <input name="naam" required></label>
  <label>E-mail <input type="email" name="email" required></label><label>Telefoon <input type="tel" name="telefoon"></label>
  <button type="submit">Reservering bevestigen</button></form>`);
// Content website (blog). Foutversie: de artikels tonen geen datum en de RSS-feed geeft 404. "Boeken" in het menu is een
// rubriek over lezen, geen reservatie.
const ARTIKELS = ['Winterwandeling langs de Schelde', 'Vijf romans voor lange avonden', 'Soep van pompoen en gember', 'Tentoonstelling over glaskunst', 'Fietsen zonder haast'].map((titel, i) => ({ titel, pad: `/artikel/${titel.toLowerCase().replace(/[^a-z]+/g, '-')}`, datum: `2026-12-${String(18 - i).padStart(2, '0')}`, nl: `${18 - i} december 2026` }));
if (TYPE === 'inhoud') {
  const lijst = () => ARTIKELS.map((a) => `<article><h2><a href="${a.pad}">${a.titel}</a></h2><time datetime="${a.datum}">${a.nl}</time></article>`).join('');
  routes['/'] = () => page('Leesblog', lijst()); routes['/boeken/'] = () => page('Boeken', '<p>Besprekingen van boeken die bijbleven.</p>');
  for (const a of ARTIKELS) routes[a.pad] = () => page(a.titel, `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: a.titel })}</script>
    ${FIXED ? `<p class="author">Door An Testers</p><time datetime="${a.datum}">${a.nl}</time>` : ''}<p>${'Dit is een voorbeeldtekst voor de testsite van de keuring. '.repeat(6)}</p>`);
  const zoek = routes['/zoeken']; routes['/zoeken'] = (u) => { const q = (u.searchParams.get('q') || '').toLowerCase(); const h = ARTIKELS.filter((a) => q && a.titel.toLowerCase().includes(q)); return h.length ? page('Zoekresultaten', h.map((a) => `<p><a href="${a.pad}">${a.titel}</a></p>`).join('')) : zoek(u); };
}
const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>Leesblog</title>${ARTIKELS.map((a) => `<item><title>${a.titel}</title><link>http://localhost:${PORT}${a.pad}</link></item>`).join('')}</channel></rss>`;
// Portfolio. Foutversie: het beeld op de projectpagina ontbreekt.
if (TYPE === 'portfolio') Object.assign(routes, {
  '/portfolio/': () => page('Portfolio', '<p><a href="/portfolio/huis-aan-de-dijk">Huis aan de dijk</a></p><p><a href="/portfolio/oude-fabriek">Oude fabriek</a></p>'),
  '/portfolio/huis-aan-de-dijk': () => page('Huis aan de dijk', `<p>Fotoreeks, 2025.</p><img src="${FIXED ? '/img/project.svg' : '/img/weg.jpg'}" alt="gevel">`),
  '/portfolio/oude-fabriek': () => page('Oude fabriek', '<p>Fotoreeks, 2024.</p><img src="/img/project.svg" alt="hal">'),
  '/cv': () => page('CV', '<p>Fotograaf sinds 2010.</p>'),
});
// Landing page: één pagina zonder menu. Foutversie: de knop staat op een gsm ver naar beneden en blijft uitgeschakeld, en een
// adres met UTM-codes wordt doorgestuurd zonder die codes.
if (TYPE === 'landing') { for (const k of Object.keys(routes)) if (k !== '/verzend') delete routes[k];
  routes['/privacy'] = () => '<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Privacyverklaring</title></head><body><h1>Privacyverklaring</h1><p>We bewaren uw naam en e-mailadres één jaar.</p><p><a href="/">Terug</a></p></body></html>'; }
if (TYPE === 'landing') routes['/'] = () => `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gratis gids voor uw tuin</title></head><body><main><h1>Gratis gids voor uw tuin</h1>
  <div style="height:${FIXED ? 40 : 1200}px">Twaalf tips per seizoen.</div><form id="gids" action="/verzend" method="post"><label>Naam <input name="naam" required></label><label>E-mail <input type="email" name="email" required></label>
  <button type="submit" ${FIXED ? '' : 'disabled'}>Stuur mij de gids</button></form></main><footer>info@testsite.local · 09 123 45 67 · <a href="/privacy">Privacyverklaring</a></footer></body></html>`;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

http.createServer((req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`);
  if (process.env.REQLOG) console.log(`REQ ${req.method} ${u.pathname}${u.search}`); // elk verzoek tonen (om de veilige versie na te kijken)
  const send = (code, body, type = 'text/html; charset=utf-8', extra = {}) => {
    const h = { 'Content-Type': type };
    if (!FIXED) Object.assign(h, { 'X-Powered-By': 'PHP/7.4.33', 'Set-Cookie': 'PHPSESSID=abc123; Path=/' });
    if (FIXED) Object.assign(h, { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN' });
    Object.assign(h, extra); res.writeHead(code, h); res.end(body);
  };
  // Partnersites voor de controle van externe links (*.localhost wijst in de browser naar deze pc).
  const host = String(req.headers.host || '').split(':')[0];
  if (host === 'partner.localhost') return send(200, '<!doctype html><title>Partnerclub</title><h1>Partnerclub</h1><p>Welkom bij onze partner.</p>');
  if (host === 'partner-tekoop.localhost') return send(200, '<!doctype html><title>partner-tekoop.localhost</title><h1>This domain is for sale</h1><p>Make an offer for this domain.</p>');
  if (host === 'partner-overgenomen.localhost') return send(200, '<!doctype html><title>Free porn videos</title><meta name="rating" content="RTA-5042-1996-1400-1577-RTA"><h1>Testpagina: overgenomen domein</h1>');
  if (u.pathname === '/robots.txt') return send(200, 'User-agent: *\nDisallow: /beheer\n', 'text/plain');
  if (u.pathname === '/feed/' && TYPE === 'inhoud' && FIXED) return send(200, RSS, 'application/rss+xml');
  if (u.pathname === '/img/project.svg') return send(200, '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#789"/></svg>', 'image/svg+xml');
  if (TYPE === 'landing' && !FIXED && u.pathname === '/' && u.searchParams.has('utm_source')) return send(302, '', 'text/plain', { Location: '/' });
  if (u.pathname === '/sitemap.xml' && TYPE === 'landing') return send(404, '');
  if (u.pathname === '/sitemap.xml') return send(200, `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    ${['/', '/over-ons', '/agenda', '/contact'].map(p => `<url><loc>http://localhost:${PORT}${p}</loc></url>`).join('')}</urlset>`, 'application/xml');
  if (!FIXED && u.pathname === '/.env') return send(200, 'APP_ENV=production\nDB_PASSWORD=geheim\n', 'text/plain');
  if (!FIXED && u.pathname === '/files/') return send(200, '<html><head><title>Index of /files</title></head><body><h1>Index of /files</h1><a href="offerte.pdf">offerte.pdf</a></body></html>');
  if (u.pathname === '/img/logo.png') return send(200, png, 'image/png');
  // Herstelde versie: een openbaar bedoelde koppeling zonder persoonsgegevens, met een rem op het aantal verzoeken.
  if (FIXED && u.pathname === '/js/agenda.js') return send(200, "fetch('/api/agenda.json').then((r) => r.json()).then((d) => { window.agenda = d; });", 'application/javascript');
  if (FIXED && u.pathname === '/api/agenda.json') return send(200, JSON.stringify({ items: events.map((e, i) => ({ id: i + 1, titel: e })) }), 'application/json', { 'RateLimit-Limit': '60' });
  if (!FIXED) {
    // Bewuste securityfouten voor de passieve controles. De nepsleutel wordt pas hier samengesteld,
    // zodat er geen sleutelvormige tekst in de repo staat.
    const nepSleutel = ['sk', 'live', 'TEST0000000000000000000000'].join('_');
    const nepKaartSleutel = 'AI' + 'za' + 'TEST'.padEnd(35, '0');
    if (u.pathname === '/js/app.js') return send(200, `var dbPassword = "Geheim123!"; var stripe = "${nepSleutel}";
fetch('/api/reviews.json').then((r) => r.json()).then((d) => { window.reviews = d; });
fetch('/api/agenda/3').then((r) => r.json()).catch(() => {});
var kaart = document.createElement('script'); kaart.src = 'https://maps.googleapis.com/maps/api/js?key=${nepKaartSleutel}'; document.head.appendChild(kaart);`, 'application/javascript');
    // Koppeling met persoonsvelden, open voor elke website, met eigen softwareversie en een link naar een volgend record.
    if (u.pathname === '/api/reviews.json') return send(200, JSON.stringify([{ naam: 'Jan', email: 'jan@voorbeeld.be', tekst: 'Top', _links: { self: { href: '/api/reviews/11' } } }, { naam: 'An', email: 'an@voorbeeld.be', tekst: 'Goed', _links: { self: { href: '/api/reviews/12' } } }]), 'application/json',
      { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Credentials': 'true', 'X-Powered-By': 'Express/4.17.1' });
    // Koppeling die een databankfout met serverpad teruggeeft.
    if (u.pathname === '/api/agenda/3') return send(500, JSON.stringify({ error: "SQLSTATE[42S02]: Base table or view not found in /var/www/html/api/agenda.php on line 12" }), 'application/json');
    if (u.pathname === '/openapi.json') return send(200, JSON.stringify({ openapi: '3.0.1', info: { title: 'Testvereniging API', version: '1.0' }, paths: { '/api/reviews.json': {} } }), 'application/json');
    if (u.pathname === '/wp-json/') return send(200, JSON.stringify({ name: 'Testvereniging', namespaces: ['wp/v2', 'itreflex/v1'], routes: { '/wp/v2/posts': { methods: ['GET'] }, '/itreflex/v1': { methods: ['GET'] }, '/itreflex/v1/sync-products': { methods: ['GET', 'POST'] } } }), 'application/json');
    if (u.pathname === '/wp-content/plugins/demo-formulier/demo.js') return send(200, '/* demo */', 'application/javascript');
    if (u.pathname === '/wp-content/plugins/demo-formulier/readme.txt') return send(200, '=== Demo formulier ===\nStable tag: 1.2.0\n', 'text/plain');
    if (u.pathname === '/.htpasswd') return send(200, 'beheer:$apr1$xyz12345$abcdefghijklmnopqrstuv\n', 'text/plain');
    if (u.pathname === '/phpinfo.php') return send(200, '<html><body><h1>PHP Version 7.4.33</h1><table><tr><td class="e">disable_functions</td><td class="v">no value</td><td class="v">no value</td></tr><tr><td class="e">User/Group </td><td class="v">root(0)/0</td></tr></table></body></html>');
  }
  if (u.pathname === '/test/inzendingen') return send(200, JSON.stringify(inzendingen), 'application/json');
  if (u.pathname === '/wp-content/plugins/woocommerce/assets/js/frontend/add-to-cart.min.js') return send(200, '/* demo */', 'application/javascript');
  if (req.method === 'POST') {
    let body = ''; req.on('data', (d) => { body += d; });
    return req.on('end', () => {
      const add = body.match(/add-to-cart=(\d+)/);
      if (add && u.pathname.startsWith('/product/')) { // in het mandje leggen: geen bestelling
        const m = [...new Set([...mandjeVan(req), add[1]])].join(',');
        return send(302, '', 'text/plain', { Location: '/winkelmand/', 'Set-Cookie': `mandje=${m}; Path=/` });
      }
      if (u.pathname === '/afrekenen/') { inzendingen.bestellingen++; console.log('!!! BESTELLING GEPLAATST (dit mag een keuring nooit doen)'); }
      else if (u.pathname === '/offerte-verzend') inzendingen.offertes++;
      else if (u.pathname === '/reservatie-verzend') inzendingen.reservaties++;
      else inzendingen.formulieren++;
      if (u.pathname === '/verzend' && !FIXED) return send(500, 'Internal Server Error', 'text/plain');
      return send(200, page('Bedankt', '<p>Ontvangen.</p>'));
    });
  }
  const r = routes[u.pathname];
  if (!r) return send(404, page('Niet gevonden', '<p>Deze pagina bestaat niet.</p>'));
  const body = r(u, req);
  const delay = (!FIXED && u.pathname === '/over-ons') ? 3500 : 0; // trage pagina
  setTimeout(() => send(body ? 200 : 500, body || 'Error'), delay);
}).listen(PORT, () => console.log(`Testsite${TYPE ? ` ${TYPE}` : ''} ${FIXED ? '(hersteld)' : '(met fouten)'} op http://localhost:${PORT}`));

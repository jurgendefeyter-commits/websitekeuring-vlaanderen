// Lokale testsite met bewuste fouten. FIXED=1 start de "herstelde" versie.
const http = require('http');
const FIXED = process.env.FIXED === '1' || process.argv.includes('--hersteld');
const PORT = Number(process.env.PORT || 4321);

const nav = `<nav><a href="/">Home</a> <a href="/over-ons">Over ons</a> <a href="/agenda">Agenda</a>
<a href="/contact">Contact</a> ${FIXED ? '' : '<a href="/nieuws">Nieuws</a>'}</nav>
<form action="/zoeken" method="get" role="search"><input type="search" name="q" placeholder="Zoeken"><button>Zoek</button></form>`;
const page = (title, body) => `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>${title}</title></head>
<body>${FIXED ? '<script src="/js/agenda.js"></script>' : "<script>window.jQuery={fn:{jquery:'1.12.4'}}</script><script src=\"/js/app.js\"></script><script src=\"/wp-content/plugins/demo-formulier/demo.js?ver=1.2.0\"></script>"}${nav}<main><h1>${title}</h1>${body}</main><footer>info@testsite.local · 09 123 45 67</footer></body></html>`;

const events = ['Kerstconcert', 'Nieuwjaarsreceptie', 'Lenteconcert'];
const routes = {
  '/': () => page('Welkom bij de testvereniging', `${FIXED ? '' : '<!-- wachtwoord: test1234 -->'}<p>Wij spelen muziek.</p>
    <img src="/img/logo.png" alt="logo"> ${FIXED ? '' : '<img src="/img/groepsfoto.jpg" alt="groepsfoto">'}
    <p><a href="/agenda">Bekijk de agenda</a></p>`),
  '/over-ons': () => page('Over ons', `<p>Opgericht in 1900.</p><p><a href="/bestuur">Ons bestuur</a></p>
    ${FIXED ? '' : '<p><a href="/oude-pagina">Geschiedenis</a></p>'}`),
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
    const hits = events.filter(e => e.toLowerCase().includes(q));
    return page('Zoekresultaten', hits.length ? `<ul class="results">${hits.map(h => `<li>${h}</li>`).join('')}</ul>` : '<p>Geen resultaten</p>'); },
  '/verzend': () => FIXED ? page('Bedankt', '<p>Uw bericht is verzonden.</p>') : null, // kapot: 500
};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

http.createServer((req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`);
  const send = (code, body, type = 'text/html; charset=utf-8', extra = {}) => {
    const h = { 'Content-Type': type };
    if (!FIXED) Object.assign(h, { 'X-Powered-By': 'PHP/7.4.33', 'Set-Cookie': 'PHPSESSID=abc123; Path=/' });
    if (FIXED) Object.assign(h, { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN' });
    Object.assign(h, extra); res.writeHead(code, h); res.end(body);
  };
  if (u.pathname === '/robots.txt') return send(200, 'User-agent: *\nDisallow: /beheer\n', 'text/plain');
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
  const r = routes[u.pathname];
  if (req.method === 'POST' && u.pathname === '/verzend' && !FIXED) return send(500, 'Internal Server Error', 'text/plain');
  if (!r) return send(404, page('Niet gevonden', '<p>Deze pagina bestaat niet.</p>'));
  const body = r(u);
  const delay = (!FIXED && u.pathname === '/over-ons') ? 3500 : 0; // trage pagina
  setTimeout(() => send(body ? 200 : 500, body || 'Error'), delay);
}).listen(PORT, () => console.log(`Testsite ${FIXED ? '(hersteld)' : '(met fouten)'} op http://localhost:${PORT}`));

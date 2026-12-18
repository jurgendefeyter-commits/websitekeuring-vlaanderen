// Fictieve site "Installatiebedrijf Voorbeeld" voor het geanonimiseerde voorbeeldrapport.
// Realistische, gematigde fouten: dode menulink naar de offertepagina, ontbrekende foto,
// scriptfout in de fotogalerij, een trage pagina, ontbrekende metabeschrijvingen en twee beveiligingsheaders.
const https = require('https'); const http = require('http'); const fs = require('fs'); const path = require('path');
const HOST = 'www.installateur-voorbeeld.be';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

const nav = `<header><a href="/"><img src="/img/logo.png" alt="Installatiebedrijf Voorbeeld" width="180" height="48"></a>
<nav aria-label="Hoofdmenu"><a href="/">Home</a> <a href="/diensten">Diensten</a> <a href="/realisaties">Realisaties</a> <a href="/over-ons">Over ons</a> <a href="/contact">Contact</a> <a href="/offerte-aanvragen" class="knop">Offerte aanvragen</a></nav></header>`;
const foot = `<footer><p>Installatiebedrijf Voorbeeld · Voorbeeldstraat 1, 9000 Gent · <a href="tel:+3290000000">09 000 00 00</a> · <a href="mailto:info@installateur-voorbeeld.be">info@installateur-voorbeeld.be</a></p>
<p><a href="/privacy">Privacy</a></p></footer>`;
const page = (title, desc, body, extraHead = '') => `<!doctype html><html lang="nl-BE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | Installatiebedrijf Voorbeeld</title>${desc ? `<meta name="description" content="${desc}">` : ''}<link rel="canonical" href="https://${HOST}${'{{p}}'}">${extraHead}</head>
<body>${nav}<main>${body}</main>${foot}</body></html>`;

const routes = {
  '/': () => page('Verwarming, sanitair en zonnepanelen in Gent', 'Installateur voor warmtepompen, zonnepanelen en sanitair in Gent en omstreken. Vraag vrijblijvend een offerte aan.',
    `<h1>Uw installateur in Gent en omstreken</h1><p>Wij plaatsen en onderhouden warmtepompen, zonnepanelen en sanitair voor particulieren en kmo's. Al meer dan vijftien jaar, met eigen vakmensen.</p>
     <img src="/img/team.jpg" alt="Ons team aan het werk" width="800" height="450">
     <h2>Onze diensten</h2><ul><li><a href="/diensten/warmtepompen">Warmtepompen</a></li><li><a href="/diensten/zonnepanelen">Zonnepanelen</a></li><li><a href="/diensten/sanitair">Sanitair en badkamers</a></li></ul>
     <p><a href="/offerte-aanvragen">Vraag uw offerte aan</a> of bel ons op 09 000 00 00.</p>`),
  '/diensten': () => page('Diensten', 'Warmtepompen, zonnepanelen en sanitair: plaatsing, onderhoud en herstelling.',
    `<h1>Diensten</h1><p>Van advies tot onderhoud.</p><ul><li><a href="/diensten/warmtepompen">Warmtepompen</a></li><li><a href="/diensten/zonnepanelen">Zonnepanelen</a></li><li><a href="/diensten/sanitair">Sanitair en badkamers</a></li></ul>`),
  '/diensten/warmtepompen': () => page('Warmtepompen', 'Plaatsing en onderhoud van lucht-water- en bodemwarmtepompen.',
    `<h1>Warmtepompen</h1><p>Wij plaatsen lucht-water- en bodemwarmtepompen en helpen u met de premieaanvraag.</p><img src="/img/warmtepomp.jpg" alt="Warmtepomp buitenunit" width="600" height="400"><p><a href="/offerte">Offerte voor een warmtepomp</a></p>`),
  '/diensten/zonnepanelen': () => page('Zonnepanelen', '',
    `<h1>Zonnepanelen</h1><p>Zonnepanelen met of zonder thuisbatterij, inclusief keuring.</p><p><a href="/offerte">Offerte voor zonnepanelen</a></p>`),
  '/diensten/sanitair': () => page('Sanitair en badkamers', '',
    `<h1>Sanitair en badkamers</h1><p>Renovatie van badkamers, herstelling van lekken en vervanging van boilers.</p><p><a href="/offerte">Offerte voor uw badkamer</a></p>`),
  '/realisaties': () => page('Realisaties', 'Een greep uit onze recente installaties.',
    `<h1>Realisaties</h1><div class="galerij"><img src="/img/realisatie-1.jpg" alt="Warmtepomp in een rijwoning" width="400" height="300"><img src="/img/realisatie-gent.jpg" alt="Zonnepanelen op een plat dak" width="400" height="300"><img src="/img/realisatie-3.jpg" alt="Nieuwe badkamer" width="400" height="300"></div>
     <script>document.querySelector('.galerij').addEventListener('click', function(){}); window.Lightbox.init('.galerij');</script>`),
  '/over-ons': () => page('Over ons', 'Familiebedrijf met eigen vakmensen.',
    `<h1>Over ons</h1><p>Een familiebedrijf met acht eigen vakmensen. Wij werken niet met onderaannemers.</p>`),
  '/contact': () => page('Contact', 'Contactgegevens en openingsuren.',
    `<h1>Contact</h1><p>Bel ons op 09 000 00 00 of mail naar info@installateur-voorbeeld.be.</p>
     <form id="contact" action="/contact/verzend" method="post"><label>Naam <input name="naam" required></label><label>E-mail <input type="email" name="email" required></label><label>Bericht <textarea name="bericht" required></textarea></label><button type="submit">Verstuur</button></form>`),
  '/offerte': () => page('Offerte aanvragen', 'Vraag vrijblijvend een offerte aan.',
    `<h1>Offerte aanvragen</h1><form id="offerte" action="/offerte/verzend" method="post"><label>Naam <input name="naam" required></label><label>E-mail <input type="email" name="email" required></label><label>Telefoon <input type="tel" name="telefoon"></label><label>Wat wilt u laten plaatsen? <select name="dienst" required><option value="">Kies</option><option>Warmtepomp</option><option>Zonnepanelen</option><option>Sanitair</option></select></label><label>Toelichting <textarea name="toelichting"></textarea></label><button type="submit">Offerte aanvragen</button></form>`),
  '/privacy': () => page('Privacyverklaring', '', '<h1>Privacyverklaring</h1><p>Wij gebruiken uw gegevens alleen om uw aanvraag te behandelen.</p>'),
};
const okImg = new Set(['/img/logo.png', '/img/team.jpg', '/img/warmtepomp.jpg', '/img/realisatie-1.jpg', '/img/realisatie-3.jpg']);
const base = { 'Server': 'Apache/2.4.41 (Ubuntu)', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'strict-origin-when-cross-origin' };

function handler(req, res) {
  const u = new URL(req.url, `https://${HOST}`);
  const send = (code, body, type = 'text/html; charset=utf-8') => { res.writeHead(code, { ...base, 'Content-Type': type }); res.end(body); };
  if (req.headers.host && !req.headers.host.startsWith('www.')) { res.writeHead(301, { ...base, Location: `https://${HOST}${u.pathname}` }); return res.end(); }
  if (u.pathname === '/robots.txt') return send(200, `User-agent: *\nDisallow: /wp-admin/\nSitemap: https://${HOST}/sitemap.xml\n`, 'text/plain');
  if (u.pathname === '/sitemap.xml') return send(200, `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/diensten', '/diensten/warmtepompen', '/diensten/zonnepanelen', '/diensten/sanitair', '/realisaties', '/over-ons', '/contact', '/offerte', '/privacy'].map((p) => `<url><loc>https://${HOST}${p}</loc></url>`).join('')}</urlset>`, 'application/xml');
  if (okImg.has(u.pathname)) return send(200, png, u.pathname.endsWith('.png') ? 'image/png' : 'image/jpeg');
  if (req.method === 'POST') return send(200, page('Bedankt', '', '<h1>Bedankt</h1><p>Wij nemen binnen twee werkdagen contact op.</p>'));
  const r = routes[u.pathname];
  if (!r) return send(404, page('Pagina niet gevonden', '', '<h1>Pagina niet gevonden</h1><p>Deze pagina bestaat niet (meer).</p>').replace('{{p}}', u.pathname));
  const delay = u.pathname === '/realisaties' ? 3200 : 0; // trage galerijpagina (zware foto's)
  setTimeout(() => send(200, r().replace('{{p}}', u.pathname)), delay);
}

https.createServer({ key: fs.readFileSync(path.join(__dirname, 'site.key')), cert: fs.readFileSync(path.join(__dirname, 'site.crt')) }, handler).listen(443);
http.createServer((req, res) => { res.writeHead(301, { Location: `https://${HOST}${req.url}` }); res.end(); }).listen(80, () => console.log('Voorbeeldsite op https://' + HOST));

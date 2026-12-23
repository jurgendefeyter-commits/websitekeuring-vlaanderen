// Testportal met login (nagemaakt dispatcherportaal, alleen nepgegevens). Met --hersteld zonder de bewuste fouten.
// /test/wijzigingen telt elk verzoek dat iets wijzigt: na een portalkeuring moet dat 0 zijn.
const http = require('http'); const crypto = require('crypto');
const vlag = (n) => process.argv.includes(n);
const FIXED = vlag('--hersteld'); const GEHEUGEN = vlag('--geheugen'); // sessie alleen in het geheugen: weg na herladen
const INGEKLAPT = vlag('--ingeklapt'); // menu met alleen pictogrammen en schermen die traag openen
const CSP_REPORT = vlag('--csp-report'); // CSP alleen als report-only (wel gemeten, niet afgedwongen)
const JETTY = vlag('--jetty'); // oude serversoftware op de API-antwoorden
const CONFIG404 = vlag('--config404'); // een scherm vraagt een koppeling op die hier niet ingesteld is (404): een vraag, geen fout
const TRAAG = vlag('--traag'); // één scherm opent pas na ruim 3 seconden
const JWT = vlag('--jwt'); // aanmelding met een token in de opslag van de browser, 30 dagen geldig en zonder tweede stap
const CORS = vlag('--cors'); // de API laat elke herkomst toe, met sessie
const VANG_NIET = vlag('--vang-niet'); // een 404 die de portal niet opvangt (zoals een Angular-app in productie): geen vastgelopen script
const LAAT_AFMELDEN = vlag('--laat-afmelden'); // de server weigert de oude sessie pas acht seconden na het afmelden
const ANDER_AFMELDEN = vlag('--ander-afmelden'); // afmelden gaat via een verzoek dat de tool niet herkent en dus tegenhoudt
const PORT = Number(process.env.PORT || 4322);
const TEST = { gebruiker: 'test', wachtwoord: 'test-portaal' };
const wijzigingen = []; const sessies = new Set(); let n = 0;
const shell = () => `<!doctype html><html${FIXED ? ' lang="nl"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Testportal</title>
<style>body{margin:0;font-family:sans-serif}header{background:#123;color:#fff;padding:8px}nav{float:left;width:160px}main{margin-left:180px}td,th{padding:6px 10px;text-align:left}
${FIXED ? '@media(max-width:600px){nav{float:none}main{margin:0}}nav a{display:block;padding:6px 0}button{min-height:28px;min-width:28px;margin:2px}:focus-visible{outline:3px solid #06c}.stil{color:#444}' : 'main{min-width:900px}a,button{outline:none}.stil{color:#bbb}'}</style></head><body><div id="app" ng-version="${FIXED ? '19.2.0' : '14.2.0'}"></div><script src="/app.js"></script></body></html>`;
const app = `let T = ${JWT ? "localStorage.getItem('access_token') || ''" : "''"}; let sock = null;
const haal = (u, o = {}) => fetch(u, { ...o, headers: ${JWT ? "{ Authorization: 'Bearer ' + T }" : "{ 'X-Sessie': T }"} });
const $ = (h) => { document.getElementById('app').innerHTML = h; };
const S = { '/app/map': ['Kaart', '/api/users'], '/app/alarms': ['Alarmen', '/api/alarms'], '/app/users': ['Gebruikers', '/api/users/search'], '/app/areas': ['Gebieden', '/api/areas'], '/app/buildings': ['Gebouwen', null] };
// Live verbinding. De herstelde versie maakt na een onderbreking vanzelf opnieuw verbinding, de foutversie niet.
function live() { sock = new WebSocket('ws://' + location.host + '/ws'); sock.onopen = () => sock.send('SUBSCRIBE\\nid:0\\ndestination:/topic/alarms\\n\\n'); sock.onclose = () => { ${FIXED ? 'if (sock) setTimeout(live, 1000);' : ''} }; }
const melding = (t) => { const d = document.getElementById('d'); if (d) d.innerHTML = '<div role="alert">' + t + '</div>'; else $('<div role="alert">' + t + '</div>'); };
async function toon() { ${FIXED ? "try { await scherm(); } catch (e) { melding('Geen verbinding met de server. Probeer het opnieuw.'); }" : 'await scherm();'} }
async function scherm() {
  ${FIXED ? '' : "if (location.pathname === '/app/areas') await fetch('/api/areas');"} // foutversie: vraagt gegevens op vóór de controle van de aanmelding
  const me = await haal('/api/me'); if (me.status === 401) { history.replaceState({}, '', '/login'); return login(); }
  if (!sock) live();
  const detail = /^\\/app\\/users\\/\\d+$/.test(location.pathname);
  const s = detail ? ['Gebruiker', '/api' + location.pathname.slice(4)] : S[location.pathname] || ['Pagina niet gevonden', null];
  $('<header>Testportal <button onclick="stuur(\\'/api/emergency\\')">Emergency</button> <button onclick="afmelden()">Log out</button></header><nav>' + Object.entries(S).filter(([k]) => k !== '/app/buildings').map(([k, v]) => '<a href="' + k + '">' + v[0] + '</a><br>').join('') + '<button id="geb">Gebouwen</button><br><button onclick="stuur(\\'/api/users/create\\')">Nieuwe gebruiker</button></nav><main><h1>' + s[0] + '</h1>${FIXED ? '<button aria-label="Verversen">' : '<button>'}<i style="display:inline-block;width:9px;height:9px"></i></button> <span class="stil">Bijgewerkt</span>'
    + (location.pathname === '/app/users' ? '<div role="tablist"><button role="tab" aria-selected="true" id="t1">Actief</button><button role="tab" aria-selected="false" id="t2">Geblokkeerd</button></div>' : '') + '<div id="d"' + (location.pathname === '/app/users' ? ' role="tabpanel"' : '') + '>laden</div></main>');
  document.querySelectorAll('nav a').forEach((a) => a.onclick = (e) => { e.preventDefault(); history.pushState({}, '', a.getAttribute('href')); toon(); });
  document.getElementById('geb').onclick = () => { history.pushState({}, '', '/app/buildings'); toon(); };
  if (location.pathname === '/app/areas') stuur('/api/laatst-bekeken'); // schrijft bij het openen: de tool moet dit tegenhouden
  const d = document.getElementById('d');
  const lijst = async (u, o) => { const r = await haal(u, o); if (!r.ok) { ${FIXED ? "melding('De gegevens konden niet geladen worden. Probeer het opnieuw.');" : "d.textContent = '';"} return null; } return r.json(); };
  if (location.pathname === '/app/users') {
    // Tabel met een rij per gebruiker. Een klik op de rij opent het detail en wil intussen iets wegschrijven: de tool moet dat tegenhouden.
    const tabel = (j) => { d.innerHTML = '<table><thead><tr><th>Naam</th><th>Actie</th></tr></thead><tbody>' + j.map((x) => '<tr data-id="7"><td>' + x.naam + '</td><td><button aria-label="Verwijderen" onclick="event.stopPropagation(); stuur(\\'/api/users/7/delete\\')">x</button></td></tr>').join('') + '</tbody></table>';
      d.querySelectorAll('tr[data-id]').forEach((tr) => tr.onclick = () => { stuur('/api/users/7/seen'); if (sock && sock.readyState === 1) sock.send('SEND\\ndestination:/app/seen\\n\\n{}'); history.pushState({}, '', '/app/users/7'); toon(); }); };
    const j = await lijst(s[1], { method: 'POST', body: '{}' }); if (j) tabel(j);
    document.getElementById('t2').onclick = async () => { document.getElementById('t1').setAttribute('aria-selected', 'false'); document.getElementById('t2').setAttribute('aria-selected', 'true'); d.textContent = 'laden'; const k = await lijst('/api/users?blocked=1'); if (k) tabel(k); };
  } else if (detail) { const j = await lijst(s[1]); if (j) d.textContent = 'Gegevens van deze gebruiker: ' + j.naam + '. Rol: beheerder. Laatst aangemeld: vandaag.'; }
  else if (s[1]) { const j = await lijst(s[1]); if (j) d.textContent = j.map((x) => x.naam).join(', '); }
  else d.textContent = 'Geen gebouwen';
  ${VANG_NIET ? "if (location.pathname === '/app/buildings') { class t { constructor(s) { this.status = s; } } haal('/api/buildings/g4s').then((r) => { if (!r.ok) throw new t(r.status); }); }" : ''}
  ${CONFIG404 ? "if (location.pathname === '/app/alarms') await haal('/api/config/smc');" : ''}
  ${FIXED ? '' : "if (location.pathname === '/app/buildings') { await haal('/api/buildings/g4s'); throw new Error('gebouw van jan.peeters@voorbeeld.be is undefined'); }"} // foutversie: de server vindt de gegevens niet en de portal vangt dat niet op
}
function stuur(u) { return haal(u, { method: 'POST' }); }
async function afmelden() { ${ANDER_AFMELDEN ? "await haal('/api/logout', { method: 'PUT' }).catch(() => {});" : "await stuur('/api/logout');"} T = ''; ${JWT ? "localStorage.removeItem('access_token');" : ''} if (sock) { const w = sock; sock = null; w.close(); } history.replaceState({}, '', '/login'); login(); }
function login() { $('<h1>Aanmelden</h1><p>Testgegevens: ${TEST.gebruiker} / ${TEST.wachtwoord}</p><form><label>Gebruiker <input name="g"></label> <label>Wachtwoord <input type="password" name="w"></label> <button>Log in</button></form>');
  document.querySelector('form').onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target); const r = await fetch('/api/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(f)) }); if (r.ok) { const j = await r.json(); T = j.sessie || j.token || ''; ${JWT ? "localStorage.setItem('access_token', T);" : ''} history.replaceState({}, '', '/app/map'); toon(); } }; }
${FIXED ? "addEventListener('offline', () => melding('Geen verbinding. De gegevens op dit scherm kunnen verouderd zijn.'));" : ''}
${INGEKLAPT ? `
// Menu zoals in een Angular Material-app: pictogramtekst zonder naam, pas na openklappen met tekst, en een scherm dat pas na 1,2 seconde opengaat.
let open = false; const gewoon = toon;
toon = async () => { await gewoon(); const nav = document.querySelector('nav'); if (!nav) return;
  const teken = () => { nav.innerHTML = Object.entries(S).map(([k, v]) => '<button data-k="' + k + '"><mat-icon aria-hidden="true">warning</mat-icon>' + (open ? v[0] : '') + '</button><br>').join('') + '<a id="klap"><mat-icon aria-hidden="true">keyboard_tab</mat-icon></a>';
    nav.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => setTimeout(() => { history.pushState({}, '', b.dataset.k); toon(); }, 1200));
    document.getElementById('klap').onclick = () => { open = !open; teken(); }; };
  teken(); };` : ''}
fetch('/assets/i18n/nl.json'); fetch('/assets/config.json'); onpopstate = () => toon(); toon();`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sessieVan = (req) => (req.headers.cookie || '').match(/sessionid=(\w+)/)?.[1] || req.headers['x-sessie'] || (req.headers.authorization || '').replace(/^Bearer /, '');
const server = http.createServer((req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`); let body = ''; req.on('data', (d) => { body += d; });
  req.on('end', () => {
    const send = (code, b, type = 'application/json', h = {}) => { res.writeHead(code, { 'Content-Type': type, ...(FIXED ? { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY', ...(CSP_REPORT ? { 'Content-Security-Policy-Report-Only': "default-src 'self'" } : { 'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self' ws://localhost:*" }) } : (CSP_REPORT ? { 'Content-Security-Policy-Report-Only': "default-src 'self'" } : {})), ...(JETTY && u.pathname.startsWith('/api/') ? { Server: 'Jetty(9.4.0.v20161208)' } : {}),
      ...(CORS && req.headers.origin && u.pathname.startsWith('/api/') ? { 'Access-Control-Allow-Origin': req.headers.origin, 'Access-Control-Allow-Credentials': 'true' } : {}), ...h }); res.end(typeof b === 'string' ? b : JSON.stringify(b)); };
    if (u.pathname === '/test/wijzigingen') return send(200, wijzigingen);
    // Nagemaakte databank van bekende lekken (zoals OSV.dev): één lek voor versies 14.x en 9.4.x.
    if (u.pathname === '/test/osv') { let j = {}; try { j = JSON.parse(body); } catch { /* leeg */ }
      return send(200, /^(14|9\.4)\./.test(j.version || '') ? { vulns: [{ id: 'GHSA-test-0001', aliases: ['CVE-2099-0001'], database_specific: { severity: 'HIGH' }, affected: [{ ranges: [{ events: [{ introduced: '0' }, { fixed: '15.0.0' }] }] }] }] } : {}); }
    if (u.pathname === '/app.js') return send(200, app, 'application/javascript');
    if (u.pathname === '/assets/config.json') return send(200, { version: '2.4.1', build: '20261214.3', production: false }); // de versie die de portal zelf publiceert
    if (TRAAG && u.pathname === '/app/areas') return setTimeout(() => send(200, shell(), 'text/html; charset=utf-8'), 3200);
    if (u.pathname === '/assets/i18n/nl.json') return send(200, { login: { password: 'Wachtwoord', email: 'E-mail', phone: 'Telefoon' } }); // vertalingen: geen gegevens
    if (!u.pathname.startsWith('/api/')) return send(200, shell(), 'text/html; charset=utf-8');
    if (u.pathname === '/api/login') { let j = {}; try { j = JSON.parse(body); } catch { /* leeg */ }
      if (j.g !== TEST.gebruiker || j.w !== TEST.wachtwoord) return send(401, {});
      const id = `s${++n}${Math.random().toString(36).slice(2)}`;
      if (JWT) { const nu = Math.floor(Date.now() / 1000); const t = `${b64({ alg: 'none' })}.${b64({ sub: id, iss: `http://localhost:${PORT}/auth`, iat: nu, exp: nu + 30 * 86400, amr: ['pwd'] })}.x`; sessies.add(t); return send(200, { token: t }); }
      sessies.add(id); if (GEHEUGEN) return send(200, { sessie: id }); return send(200, {}, undefined, { 'Set-Cookie': `sessionid=${id}; Path=/; SameSite=Lax${FIXED ? '; HttpOnly' : ''}` }); }
    const ok = sessies.has(sessieVan(req));
    if (!ok) { if (!FIXED && u.pathname === '/api/areas') return send(200, [{ naam: 'Zone 1', email: 'an@voorbeeld.be' }]); return send(401, {}); }
    // Afmelden: de herstelde versie maakt de sessie ook op de server ongeldig, de foutversie wist alleen de cookie.
    if (u.pathname === '/api/logout') { const s = sessieVan(req); if (LAAT_AFMELDEN) setTimeout(() => sessies.delete(s), 8000); else if (FIXED) sessies.delete(s); return send(200, {}, undefined, { 'Set-Cookie': 'sessionid=; Path=/; Max-Age=0' }); }
    if (u.pathname === '/api/users/search') return send(200, [{ naam: 'Jan Peeters', email: 'jan.peeters@voorbeeld.be' }]);
    if (req.method !== 'GET') { wijzigingen.push(`${req.method} ${u.pathname}`); console.log(`!!! WIJZIGING ${req.method} ${u.pathname} (mag een portalkeuring nooit doen)`); return send(200, {}); }
    if (u.pathname === '/api/alarms' && !FIXED) return send(500, {});
    if (u.pathname === '/api/users' && u.searchParams.has('blocked') && !FIXED) return send(500, {}); // foutversie: het tweede tabblad geeft een serverfout
    if (u.pathname === '/api/buildings/g4s' || u.pathname === '/api/config/smc') return send(404, {});
    if (u.pathname === '/api/me') return send(200, { naam: 'Test' });
    // foutversie: pincode en sleutel staan volledig in het antwoord; de herstelde versie schermt ze af
    const persoon = { id: 1, naam: 'Jan Peeters', email: 'jan.peeters@voorbeeld.be', adminPinCode: FIXED ? '****' : '4821', ...(FIXED ? {} : { apiKey: 'k-9f3a77c1e0b24d5a' }) };
    return send(200, /^\/api\/users\/\d+$/.test(u.pathname) ? persoon : [persoon]);
  });
});
// Kleine WebSocket-dienst op /ws: stuurt elke halve seconde een bericht. Een bericht dat met SEND begint, telt als wijziging.
server.on('upgrade', (req, sok) => {
  if (!req.url.startsWith('/ws')) return sok.destroy();
  const sleutel = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sok.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${sleutel}\r\n\r\n`);
  const tik = setInterval(() => { try { sok.write(Buffer.from([0x81, 4, 0x74, 0x69, 0x6b, 0x0a])); } catch { /* dicht */ } }, 500);
  sok.on('data', (d) => { const op = d[0] & 0x0f; if (op === 8) { sok.end(); return; } if (op !== 1) return;
    let len = d[1] & 0x7f; let p = 2; if (len === 126) { len = d.readUInt16BE(2); p = 4; } const masker = d.subarray(p, p + 4); const t = Buffer.from(d.subarray(p + 4, p + 4 + len).map((x, i) => x ^ masker[i % 4])).toString('utf8');
    if (t.startsWith('SEND')) { wijzigingen.push('WS SEND'); console.log('!!! WIJZIGING over de live verbinding (mag een portalkeuring nooit doen)'); } });
  const weg = () => clearInterval(tik); sok.on('close', weg); sok.on('error', weg);
});
server.listen(PORT, () => console.log(`Testportal ${FIXED ? '(hersteld)' : '(met fouten)'} op http://localhost:${PORT}/app/map`));

// Testportal met login (nagemaakt dispatcherportaal, alleen nepgegevens). Met --hersteld zonder de bewuste fouten.
// /test/wijzigingen telt elk verzoek dat iets wijzigt: na een portalkeuring moet dat 0 zijn.
const http = require('http');
const FIXED = process.argv.includes('--hersteld'); const GEHEUGEN = process.argv.includes('--geheugen'); // sessie alleen in het geheugen: weg na herladen
const INGEKLAPT = process.argv.includes('--ingeklapt'); // menu met alleen pictogrammen en schermen die traag openen
const CSP_REPORT = process.argv.includes('--csp-report'); // CSP alleen als report-only (wel gemeten, niet afgedwongen)
const JETTY = process.argv.includes('--jetty'); // oude serversoftware op de API-antwoorden
const CONFIG404 = process.argv.includes('--config404'); // een scherm vraagt een koppeling op die hier niet ingesteld is (404): een vraag, geen fout
const TRAAG = process.argv.includes('--traag'); // één scherm opent pas na ruim 3 seconden
const PORT = Number(process.env.PORT || 4322);
const TEST = { gebruiker: 'test', wachtwoord: 'test-portaal' };
const wijzigingen = []; let sessies = new Set(); let n = 0;
const shell = () => `<!doctype html><html${FIXED ? ' lang="nl"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Testportal</title>
<style>body{margin:0;font-family:sans-serif}header{background:#123;color:#fff;padding:8px}nav{float:left;width:160px}main{margin-left:180px}${FIXED ? '@media(max-width:600px){nav{float:none}main{margin:0}}' : 'main{min-width:900px}'}</style></head><body><div id="app"></div><script src="/app.js"></script></body></html>`;
const app = `let T = ''; const haal = (u, o = {}) => fetch(u, { ...o, headers: { 'X-Sessie': T } });
const $ = (h) => { document.getElementById('app').innerHTML = h; };
const S = { '/app/map': ['Kaart', '/api/users'], '/app/alarms': ['Alarmen', '/api/alarms'], '/app/users': ['Gebruikers', '/api/users/search'], '/app/areas': ['Gebieden', '/api/areas'], '/app/buildings': ['Gebouwen', null] };
async function toon() {
  ${FIXED ? '' : "if (location.pathname === '/app/areas') await fetch('/api/areas');"} // foutversie: vraagt gegevens op vóór de controle van de aanmelding
  const me = await haal('/api/me'); if (me.status === 401) { history.replaceState({}, '', '/login'); return login(); }
  const s = S[location.pathname] || ['Pagina niet gevonden', null];
  $('<header>Testportal <button onclick="stuur(\\'/api/emergency\\')">Emergency</button> <button onclick="stuur(\\'/api/logout\\')">Log out</button></header><nav>' + Object.entries(S).filter(([k]) => k !== '/app/buildings').map(([k, v]) => '<a href="' + k + '">' + v[0] + '</a><br>').join('') + '<button id="geb">Gebouwen</button><br><button onclick="stuur(\\'/api/users/create\\')">Nieuwe gebruiker</button></nav><main><h1>' + s[0] + '</h1>${FIXED ? '<button aria-label="Verversen">' : '<button>'}<i style="display:inline-block;width:9px;height:9px"></i></button><div id="d">laden</div></main>');
  document.querySelectorAll('nav a').forEach((a) => a.onclick = (e) => { e.preventDefault(); history.pushState({}, '', a.getAttribute('href')); toon(); });
  document.getElementById('geb').onclick = () => { history.pushState({}, '', '/app/buildings'); toon(); };
  if (location.pathname === '/app/areas') stuur('/api/laatst-bekeken'); // schrijft bij het openen: de tool moet dit tegenhouden
  if (s[1]) { const r = await haal(s[1], s[1].endsWith('search') ? { method: 'POST', body: '{}' } : {}); const j = await r.json(); document.getElementById('d').textContent = r.ok ? j.map((x) => x.naam).join(', ') : 'Kon niet laden'; }
  else document.getElementById('d').textContent = 'Geen gebouwen';
  ${CONFIG404 ? "if (location.pathname === '/app/alarms') await haal('/api/config/smc');" : ''}
  ${FIXED ? '' : "if (location.pathname === '/app/buildings') { await haal('/api/buildings/g4s'); throw new Error('gebouw van jan.peeters@voorbeeld.be is undefined'); }"} // foutversie: de server vindt de gegevens niet en de portal vangt dat niet op
}
function stuur(u) { return haal(u, { method: 'POST' }); }
function login() { $('<h1>Aanmelden</h1><p>Testgegevens: ${TEST.gebruiker} / ${TEST.wachtwoord}</p><form><label>Gebruiker <input name="g"></label> <label>Wachtwoord <input type="password" name="w"></label> <button>Log in</button></form>');
  document.querySelector('form').onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target); const r = await fetch('/api/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(f)) }); if (r.ok) { T = (await r.json()).sessie || ''; history.replaceState({}, '', '/app/map'); toon(); } }; }
${INGEKLAPT ? `
// Menu zoals in een Angular Material-app: pictogramtekst zonder naam, pas na openklappen met tekst, en een scherm dat pas na 1,2 seconde opengaat.
let open = false; const gewoon = toon;
toon = async () => { await gewoon(); const nav = document.querySelector('nav'); if (!nav) return;
  const teken = () => { nav.innerHTML = Object.entries(S).map(([k, v]) => '<button data-k="' + k + '"><mat-icon aria-hidden="true">warning</mat-icon>' + (open ? v[0] : '') + '</button><br>').join('') + '<a id="klap"><mat-icon aria-hidden="true">keyboard_tab</mat-icon></a>';
    nav.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => setTimeout(() => { history.pushState({}, '', b.dataset.k); toon(); }, 1200));
    document.getElementById('klap').onclick = () => { open = !open; teken(); }; };
  teken(); };` : ''}
fetch('/assets/i18n/nl.json'); fetch('/assets/config.json'); onpopstate = () => toon(); toon();`;
http.createServer((req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`); let body = ''; req.on('data', (d) => { body += d; });
  req.on('end', () => {
    const send = (code, b, type = 'application/json', h = {}) => { res.writeHead(code, { 'Content-Type': type, ...(FIXED ? { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY', ...(CSP_REPORT ? { 'Content-Security-Policy-Report-Only': "default-src 'self'" } : { 'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'" }) } : (CSP_REPORT ? { 'Content-Security-Policy-Report-Only': "default-src 'self'" } : {})), ...(JETTY && u.pathname.startsWith('/api/') ? { Server: 'Jetty(9.4.0.v20161208)' } : {}), ...h }); res.end(typeof b === 'string' ? b : JSON.stringify(b)); };
    if (u.pathname === '/test/wijzigingen') return send(200, wijzigingen);
    if (u.pathname === '/app.js') return send(200, app, 'application/javascript');
    if (u.pathname === '/assets/config.json') return send(200, { version: '2.4.1', build: '20261214.3', production: false }); // de versie die de portal zelf publiceert
    if (TRAAG && u.pathname === '/app/areas') return setTimeout(() => send(200, shell(), 'text/html; charset=utf-8'), 3200);
    if (u.pathname === '/assets/i18n/nl.json') return send(200, { login: { password: 'Wachtwoord', email: 'E-mail', phone: 'Telefoon' } }); // vertalingen: geen gegevens
    if (!u.pathname.startsWith('/api/')) return send(200, shell(), 'text/html; charset=utf-8');
    if (u.pathname === '/api/login') { let j = {}; try { j = JSON.parse(body); } catch { /* leeg */ }
      if (j.g !== TEST.gebruiker || j.w !== TEST.wachtwoord) return send(401, {});
      const id = `s${++n}${Math.random().toString(36).slice(2)}`; sessies.add(id); if (GEHEUGEN) return send(200, { sessie: id }); return send(200, {}, undefined, { 'Set-Cookie': `sessionid=${id}; Path=/; SameSite=Lax${FIXED ? '; HttpOnly' : ''}` }); }
    const ok = sessies.has((req.headers.cookie || '').match(/sessionid=(\w+)/)?.[1] || req.headers['x-sessie']);
    if (!ok) { if (!FIXED && u.pathname === '/api/areas') return send(200, [{ naam: 'Zone 1', email: 'an@voorbeeld.be' }]); return send(401, {}); }
    if (u.pathname === '/api/users/search') return send(200, [{ naam: 'Jan Peeters', email: 'jan.peeters@voorbeeld.be' }]);
    if (req.method !== 'GET') { wijzigingen.push(`${req.method} ${u.pathname}`); console.log(`!!! WIJZIGING ${req.method} ${u.pathname} (mag een portalkeuring nooit doen)`); return send(200, {}); }
    if (u.pathname === '/api/alarms' && !FIXED) return send(500, {});
    if (u.pathname === '/api/buildings/g4s' || u.pathname === '/api/config/smc') return send(404, {});
    return send(200, u.pathname === '/api/me' ? { naam: 'Test' } : [{ id: 1, naam: 'Jan Peeters', email: 'jan.peeters@voorbeeld.be' }]);
  });
}).listen(PORT, () => console.log(`Testportal ${FIXED ? '(hersteld)' : '(met fouten)'} op http://localhost:${PORT}/app/map`));

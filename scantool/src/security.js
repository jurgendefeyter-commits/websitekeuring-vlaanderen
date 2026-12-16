// Passieve securitycontroles: alleen wat een gewone bezoeker kan zien.
// Regels: enkel GET/HEAD, geen login-pogingen, geen formulieren, geen fuzzing,
// en nooit pagina's openen die een taak kunnen starten (cron, sync, import, install, update).
const { chromium, request: pwRequest } = require('playwright');

const UA = 'Websitekeuring-demo/0.1 (+toestemming eigenaar)';
const NEVER = /(cron|sync|import|install|upgrade|update|setup|delete|remove|reset|logout|action=)/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Einde van de beveiligingsupdates voor PHP (bron: php.net/supported-versions).
const PHP_EOL = { '5': '2018-12-31', '7.0': '2019-01-10', '7.1': '2019-12-01', '7.2': '2020-11-30', '7.3': '2021-12-06', '7.4': '2022-11-28',
  '8.0': '2023-11-26', '8.1': '2025-12-31', '8.2': '2026-12-31', '8.3': '2027-12-31', '8.4': '2028-12-31', '8.5': '2029-12-31' };

// Gevoelige bestanden: alleen lezen, en alleen melden als de inhoud er echt zo uitziet.
const SENSITIVE = [
  { path: '/.env', test: (t) => /^[A-Z0-9_]+=.*/m.test(t) && !/<html/i.test(t), naam: 'configuratiebestand (.env)', ernst: 'hoog' },
  { path: '/.git/HEAD', test: (t) => /^ref: refs\//.test(t), naam: 'broncode-geschiedenis (.git)', ernst: 'hoog' },
  { path: '/.git/config', test: (t) => /\[core\]/.test(t), naam: 'broncode-instellingen (.git/config)', ernst: 'hoog' },
  { path: '/wp-config.php.bak', test: (t) => /DB_PASSWORD|DB_NAME/.test(t), naam: 'reservekopie van wp-config met databankgegevens', ernst: 'hoog' },
  { path: '/wp-config.php~', test: (t) => /DB_PASSWORD|DB_NAME/.test(t), naam: 'reservekopie van wp-config met databankgegevens', ernst: 'hoog' },
  { path: '/wp-config.old', test: (t) => /DB_PASSWORD|DB_NAME/.test(t), naam: 'oude wp-config met databankgegevens', ernst: 'hoog' },
  { path: '/configuration.php.bak', test: (t) => /\$password|\$user/.test(t), naam: 'reservekopie van de Joomla-configuratie', ernst: 'hoog' },
  { path: '/wp-content/debug.log', test: (t) => /PHP (Warning|Notice|Fatal|Deprecated)/.test(t), naam: 'foutenlog van WordPress (debug.log)', ernst: 'hoog' },
  { path: '/error_log', test: (t) => /PHP (Warning|Notice|Fatal|Deprecated)/.test(t), naam: 'foutenlog van de server', ernst: 'middel' },
  { path: '/phpinfo.php', test: (t) => /phpinfo\(\)|PHP Version/i.test(t) && /<table/i.test(t), naam: 'phpinfo-pagina met serverdetails', ernst: 'middel' },
  { path: '/info.php', test: (t) => /phpinfo\(\)|PHP Version/i.test(t) && /<table/i.test(t), naam: 'phpinfo-pagina met serverdetails', ernst: 'middel' },
  { path: '/server-status', test: (t) => /Apache Server Status/i.test(t), naam: 'serverstatus-pagina', ernst: 'middel' },
  { path: '/.DS_Store', test: (t) => t.startsWith('\u0000\u0000\u0000\u0001Bud1'), naam: 'mapoverzicht van een Mac (.DS_Store)', ernst: 'laag' },
  { path: '/backup.zip', test: (t, ct) => /zip|octet/.test(ct || ''), naam: 'reservekopie (backup.zip)', ernst: 'hoog', head: true },
  { path: '/backup.sql', test: (t) => /CREATE TABLE|INSERT INTO/i.test(t), naam: 'databankexport (backup.sql)', ernst: 'hoog' },
  { path: '/dump.sql', test: (t) => /CREATE TABLE|INSERT INTO/i.test(t), naam: 'databankexport (dump.sql)', ernst: 'hoog' },
];
const LISTING_DIRS = ['/wp-content/uploads/', '/wp-content/plugins/', '/wp-includes/', '/images/', '/media/', '/uploads/', '/files/', '/backup/'];
const LOGIN_PAGES = [
  { path: '/wp-login.php', cms: 'WordPress', test: (t) => /user_login|wp-submit/.test(t) },
  { path: '/administrator/', cms: 'Joomla', test: (t) => /mod-login|com_login/i.test(t) },
  { path: '/user/login', cms: 'Drupal', test: (t) => /user-login-form/.test(t) },
  { path: '/admin/', cms: 'beheer', test: (t) => /type=["']?password/i.test(t) },
];

function cmp(a, b) { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; }

async function doh(api, name, type) {
  try { const r = await api.get(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`, { timeout: 10000 });
    if (!r.ok()) return { error: `HTTP ${r.status()}` }; const j = await r.json();
    return { answers: (j.Answer || []).map((a) => String(a.data).replace(/^"|"$/g, '').replace(/" "/g, '')), status: j.Status };
  } catch (e) { return { error: e.message.split('\n')[0] }; }
}

async function security(scan) {
  const origin = scan.origin; const host = new URL(origin).hostname; const bare = host.replace(/^www\./, '');
  const px = /^(localhost|127\.|\[::1\])/.test(new URL(scan.origin).hostname) ? null : (process.env.HTTPS_PROXY || process.env.https_proxy);
  const api = await pwRequest.newContext({ userAgent: UA, ignoreHTTPSErrors: true, ...(px ? { proxy: { server: px } } : {}) });
  const out = { checkedAt: new Date().toISOString(), gegevens: {}, meldingen: [], nietGecontroleerd: [] };
  const M = (m) => out.meldingen.push(m);
  const get = async (p, opts = {}) => {
    if (NEVER.test(p)) throw new Error('weigering: pad kan een actie starten');
    const r = await api.fetch(origin + p, { method: opts.head ? 'HEAD' : 'GET', timeout: 15000, maxRedirects: opts.follow === false ? 0 : 5 });
    const ct = r.headers()['content-type'] || ''; const body = opts.head ? '' : (await r.body()).subarray(0, 200000).toString('latin1');
    await sleep(250); return { status: r.status(), ct, body, url: r.url(), headers: r.headers() };
  };

  // Basislijn: wat geeft de server voor een pagina die zeker niet bestaat? (sommige sites antwoorden altijd 200)
  let soft404 = null;
  try { const b = await get('/websitekeuring-bestaat-niet-' + Date.now()); soft404 = b.status === 200 ? b.body.length : null; } catch { /* geen */ }
  const looksReal = (r) => r.status === 200 && !(soft404 && Math.abs(r.body.length - soft404) < 200);

  // 1. Zichtbare software en versies
  const h = scan.pages[0]?.headers || {};
  const powered = h['x-powered-by'] || ''; const server = h['server'] || '';
  out.gegevens.server = server; out.gegevens.poweredBy = powered;
  const php = (powered.match(/PHP\/(\d+)\.(\d+)(?:\.(\d+))?/) || []);
  if (php.length) {
    const ver = `${php[1]}.${php[2]}`; const eol = PHP_EOL[ver] || (php[1] === '5' ? PHP_EOL['5'] : null);
    out.gegevens.php = php[0].slice(4);
    if (eol && new Date(eol) < new Date()) M({ key: 'sec|php-eol', ernst: 'hoog', titel: `PHP ${ver} krijgt geen beveiligingsupdates meer`,
      klant: `De server draait PHP ${ver}. Voor die versie verschijnen sinds ${new Date(eol).toLocaleDateString('nl-BE')} geen beveiligingsupdates meer, dus nieuwe lekken worden niet gedicht.`,
      tech: `X-Powered-By: ${powered}. Einde ondersteuning ${eol} (php.net/supported-versions). Upgraden naar een ondersteunde versie.`, wie: 'Hostingpartij' });
    else if (eol && (new Date(eol) - Date.now()) / 86400000 < 120) M({ key: 'sec|php-eol-binnenkort', ernst: 'middel', titel: `PHP ${ver} krijgt binnenkort geen updates meer`,
      klant: `De server draait PHP ${ver}. De beveiligingsupdates daarvoor stoppen op ${new Date(eol).toLocaleDateString('nl-BE')}. Plan de overstap nu.`,
      tech: `X-Powered-By: ${powered}. Einde ondersteuning ${eol}.`, wie: 'Hostingpartij, samen met de webbouwer' });
  }
  const shown = [server && /\d/.test(server) ? `Server: ${server}` : null, powered ? `X-Powered-By: ${powered}` : null].filter(Boolean);
  if (shown.length) M({ key: 'sec|versie-headers', ernst: 'laag', titel: 'De server toont welke software en versies hij gebruikt',
    klant: 'De server vertelt aan elke bezoeker welke software en versie hij gebruikt. Dat maakt het voor aanvallers makkelijker om gericht te zoeken naar bekende lekken.',
    tech: shown.join(' · ') + '. Versie-info verbergen (expose_php=Off, ServerTokens Prod).', wie: 'Hostingpartij' });

  // 2. Browser: bibliotheken, cookies, generator, formulieren
  const browser = await chromium.launch(); const ctx = await browser.newContext({ userAgent: UA, ignoreHTTPSErrors: true });
  await ctx.route('**/*', (r) => (['GET', 'HEAD'].includes(r.request().method()) ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  try {
    await page.goto(origin + '/', { waitUntil: 'load', timeout: 30000 });
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
    const info = await page.evaluate(() => ({
      jquery: window.jQuery?.fn?.jquery || null, bootstrap: window.bootstrap?.Tooltip?.VERSION || window.jQuery?.fn?.tooltip?.Constructor?.VERSION || null,
      generator: document.querySelector('meta[name=generator]')?.content || null,
      assets: [...document.querySelectorAll('script[src], link[rel=stylesheet][href]')].map((e) => e.src || e.href),
    }));
    out.gegevens.jquery = info.jquery; out.gegevens.generator = info.generator;
    if (info.jquery && cmp(info.jquery, '3.5.0') < 0) M({ key: 'sec|jquery-oud', ernst: cmp(info.jquery, '1.9.0') < 0 ? 'hoog' : 'middel', titel: `Verouderde jQuery ${info.jquery}`,
      klant: `De site gebruikt een oude versie van de bibliotheek jQuery (${info.jquery}) met publiek bekende beveiligingsproblemen.`,
      tech: `jQuery ${info.jquery} < 3.5.0: o.a. CVE-2020-11022 en CVE-2020-11023 (XSS), ${cmp(info.jquery, '3.4.0') < 0 ? 'CVE-2019-11358 (prototype pollution), ' : ''}bijwerken naar 3.7+.`, wie: 'Webbouwer' });
    if (info.bootstrap && cmp(info.bootstrap, '3.4.1') < 0) M({ key: 'sec|bootstrap-oud', ernst: 'middel', titel: `Verouderde Bootstrap ${info.bootstrap}`,
      klant: `De site gebruikt een oude versie van Bootstrap (${info.bootstrap}) met bekende beveiligingsproblemen.`, tech: `Bootstrap ${info.bootstrap} < 3.4.1: CVE-2019-8331, CVE-2018-14040/14041/14042 (XSS).`, wie: 'Webbouwer' });
    const wp = (info.generator || '').match(/WordPress\s+([\d.]+)/i); const jm = (info.generator || '').match(/Joomla!?\s*-?\s*([\d.]+)?/i);
    if (wp || (jm && jm[1])) M({ key: 'sec|cms-versie', ernst: 'laag', titel: 'De exacte CMS-versie is zichtbaar',
      klant: `Iedereen kan zien dat de site op ${wp ? 'WordPress ' + wp[1] : 'Joomla ' + jm[1]} draait. Op zich geen lek, maar het helpt aanvallers bij het zoeken naar bekende zwakheden.`,
      tech: `meta generator: ${info.generator}. Verbergen en vooral: CMS, thema en plugins up-to-date houden.`, wie: 'Webbouwer' });
    const plugins = [...new Set(info.assets.map((u) => { const m = u.match(/\/wp-content\/plugins\/([^/]+)\/.*?[?&]ver=(\d{1,3}(?:\.\d{1,4}){1,3})(?![\d])/); return m ? `${m[1]} ${m[2]}` : null; }).filter(Boolean))];
    out.gegevens.plugins = plugins;
    if (plugins.length) M({ key: 'sec|plugin-versies', ernst: 'te beoordelen', titel: `${plugins.length} plugins met zichtbare versie`,
      klant: `Er zijn ${plugins.length} uitbreidingen (plugins) met hun versienummer zichtbaar. Laat de webbouwer nagaan of ze allemaal up-to-date zijn: verouderde plugins zijn de meest voorkomende oorzaak van gehackte WordPress-sites.`,
      tech: plugins.join(', ') + '. Vergelijken met WPScan/Patchstack/NVD; deze keuring raadpleegt die databanken (nog) niet.', wie: 'Webbouwer' });

    // Cookies die de site zelf zet
    const cookies = (await ctx.cookies()).filter((c) => c.domain.replace(/^\./, '').endsWith(bare));
    out.gegevens.cookies = cookies.map((c) => ({ name: c.name, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite }));
    const analytics = /^(sbjs_|_ga|_gid|_gat|tk_|_fbp|_hj|cmplz_|complianz|_clck|_clsk|sppb_)/i; // meetcookies zonder inlogfunctie
    const sessionLike = cookies.filter((c) => !analytics.test(c.name) && /sess|sid|token|auth|login|wordpress|woocommerce|wp_|PHPSESSID|^[0-9a-f]{32}$/i.test(c.name));
    const noSecure = cookies.filter((c) => !c.secure && origin.startsWith('https'));
    const noHttpOnly = sessionLike.filter((c) => !c.httpOnly);
    if (noSecure.length || noHttpOnly.length) M({ key: 'sec|cookies', ernst: noHttpOnly.length ? 'middel' : 'laag', titel: 'Cookies zonder beveiligingsvlaggen',
      klant: 'Sommige cookies van de site zijn niet volledig afgeschermd. Bij een ander lek kan een aanvaller ze makkelijker onderscheppen of uitlezen.',
      tech: [noSecure.length ? `Zonder Secure: ${noSecure.map((c) => c.name).join(', ')}` : '', noHttpOnly.length ? `Sessiecookie zonder HttpOnly: ${noHttpOnly.map((c) => c.name).join(', ')}` : ''].filter(Boolean).join(' · '), wie: 'Webbouwer of hostingpartij' });
  } catch (e) { out.nietGecontroleerd.push('bibliotheken en cookies (' + e.message.split('\n')[0] + ')'); }
  await browser.close();

  // Formulieren en wachtwoordvelden die niet via https gaan
  const insecureForms = [];
  for (const p of scan.pages) for (const f of p.forms || []) {
    let act; try { act = new URL(f.action || p.url, p.url); } catch { continue; }
    if (act.protocol === 'http:' || p.url.startsWith('http:')) insecureForms.push(`${p.url.replace(origin, '') || '/'} → ${act.href}`);
  }
  if (insecureForms.length) M({ key: 'sec|formulier-http', ernst: 'hoog', titel: 'Formulieren versturen gegevens onbeveiligd',
    klant: 'Gegevens die klanten in een formulier invullen, worden zonder versleuteling verstuurd en kunnen onderweg meegelezen worden.', tech: insecureForms.slice(0, 5).join(', '), wie: 'Webbouwer' });

  // 3. Gevoelige bestanden (alleen lezen)
  for (const s of SENSITIVE) {
    try { const r = await get(s.path, { head: !!s.head });
      if ((s.head ? r.status === 200 : looksReal(r)) && s.test(r.body, r.ct)) M({ key: `sec|bestand|${s.path}`, ernst: s.ernst, titel: `Publiek bereikbaar: ${s.naam}`,
        klant: `Er staat een gevoelig bestand publiek online (${s.naam}). Dat kan wachtwoorden, broncode of interne gegevens bevatten.`, tech: `${origin}${s.path} geeft HTTP 200 met herkenbare inhoud. Onmiddellijk verwijderen of afschermen, en eventuele wachtwoorden wijzigen.`, wie: 'Webbouwer, samen met de hostingpartij' });
    } catch (e) { /* onbereikbaar = niet blootgesteld */ }
  }

  // 4. Mapinhoud zichtbaar (directory listing)
  const listed = [];
  for (const d of LISTING_DIRS) { try { const r = await get(d); if (r.status === 200 && /<title>Index of|Directory listing for|<h1>Index of/i.test(r.body)) listed.push(d); } catch { /* geen */ } }
  if (listed.length) M({ key: 'sec|directory-listing', ernst: 'middel', titel: 'Inhoud van mappen is zichtbaar',
    klant: 'Bij sommige mappen ziet iedereen een lijst van alle bestanden. Zo kunnen ook bestanden gevonden worden die niet bedoeld zijn om te delen.', tech: `Directory listing op: ${listed.join(', ')}. Uitzetten (Options -Indexes).`, wie: 'Hostingpartij of webbouwer' });

  // 5. Inlogpagina's (alleen bekijken, nooit iets invullen)
  const logins = [];
  for (const l of LOGIN_PAGES) { try { const r = await get(l.path); if (r.status === 200 && l.test(r.body)) logins.push(`${l.path} (${l.cms})`); } catch { /* geen */ } }
  out.gegevens.loginPaginas = logins;
  if (logins.length) M({ key: 'sec|login-publiek', ernst: 'te beoordelen', titel: 'Beheerlogin is publiek bereikbaar',
    klant: 'De inlogpagina voor het beheer van de site is voor iedereen bereikbaar. Dat is gangbaar, maar zorg voor sterke wachtwoorden, tweestapsverificatie en een beperking op het aantal inlogpogingen.', tech: logins.join(', '), wie: 'Webbouwer' });

  // 6. WordPress-specifiek: gebruikersnamen en XML-RPC (alleen GET)
  if (/WordPress/i.test(out.gegevens.generator || '') || scan.platform?.naam === 'WordPress') {
    try { const r = await get('/wp-json/wp/v2/users');
      if (r.status === 200 && /^\s*\[/.test(r.body)) { const users = JSON.parse(r.body).map((u) => u.slug).filter(Boolean);
        if (users.length) M({ key: 'sec|wp-gebruikers', ernst: 'middel', titel: 'Gebruikersnamen van beheerders zijn op te vragen',
          klant: `Iedereen kan de gebruikersnamen opvragen van wie de site beheert (${users.length}). Een aanvaller hoeft dan alleen nog het wachtwoord te raden.`, tech: `/wp-json/wp/v2/users geeft ${users.length} gebruikers: ${users.slice(0, 5).join(', ')}. Afschermen (plugin of REST-filter).`, wie: 'Webbouwer' }); } } catch { /* geen */ }
    try { const r = await get('/xmlrpc.php'); if ([200, 405].includes(r.status) && /XML-RPC server accepts POST requests only/i.test(r.body))
      M({ key: 'sec|xmlrpc', ernst: 'laag', titel: 'XML-RPC staat aan', klant: 'Een oude koppelingsfunctie (XML-RPC) staat aan. Die wordt vaak misbruikt om wachtwoorden te raden. Uitzetten als ze niet gebruikt wordt.', tech: '/xmlrpc.php actief. Uitzetten of afschermen.', wie: 'Webbouwer' }); } catch { /* geen */ }
    try { const r = await get('/readme.html'); if (r.status === 200 && /WordPress/i.test(r.body) && /<title>/i.test(r.body)) M({ key: 'sec|wp-readme', ernst: 'laag', titel: 'WordPress-installatiebestand zichtbaar', klant: 'Een standaardbestand van WordPress staat nog online en verraadt details over de installatie.', tech: '/readme.html bereikbaar. Verwijderen.', wie: 'Webbouwer' }); } catch { /* geen */ }
  }

  // 7. E-mailbeveiliging (SPF en DMARC) via DNS
  const spf = await doh(api, bare, 'TXT'); const dmarc = await doh(api, '_dmarc.' + bare, 'TXT'); const mx = await doh(api, bare, 'MX');
  if (spf.error || dmarc.error) out.nietGecontroleerd.push(`e-mailbeveiliging (DNS niet bereikbaar: ${spf.error || dmarc.error})`);
  else {
    const spfRec = spf.answers.find((a) => /^v=spf1/i.test(a)); const dmRec = dmarc.answers.find((a) => /^v=DMARC1/i.test(a)); const hasMail = (mx.answers || []).length > 0;
    out.gegevens.spf = spfRec || null; out.gegevens.dmarc = dmRec || null; out.gegevens.mx = mx.answers || [];
    if (!spfRec) M({ key: 'sec|spf', ernst: hasMail ? 'middel' : 'laag', titel: 'Geen SPF voor e-mail', klant: `Er is niet vastgelegd welke servers e-mail mogen versturen namens @${bare}. Oplichters kunnen zo makkelijker valse e-mails in uw naam sturen.`, tech: `Geen v=spf1-record op ${bare}.`, wie: 'Wie uw domein en e-mail beheert (hosting- of e-mailpartij)' });
    else if (/\+all/.test(spfRec)) M({ key: 'sec|spf', ernst: 'middel', titel: 'SPF laat elke server toe', klant: 'De e-mailinstelling laat elke server toe om e-mail in uw naam te sturen.', tech: spfRec, wie: 'Wie uw domein en e-mail beheert (hosting- of e-mailpartij)' });
    if (!dmRec) M({ key: 'sec|dmarc', ernst: hasMail ? 'middel' : 'laag', titel: 'Geen DMARC voor e-mail', klant: `Ontvangers kunnen niet controleren of e-mail van @${bare} echt van u komt. Phishing in uw naam wordt zo makkelijker.`, tech: `Geen v=DMARC1-record op _dmarc.${bare}.`, wie: 'Wie uw domein en e-mail beheert (hosting- of e-mailpartij)' });
    else if (/p=none/i.test(dmRec)) M({ key: 'sec|dmarc', ernst: 'laag', titel: 'DMARC staat alleen op observeren', klant: 'Er is een DMARC-instelling, maar valse e-mails in uw naam worden nog niet tegengehouden.', tech: dmRec + '. Naar p=quarantine of p=reject gaan.', wie: 'Wie uw domein en e-mail beheert (hosting- of e-mailpartij)' });
  }

  // 8. Certificaat
  if (scan.cert?.viaProxy) out.nietGecontroleerd.push('vervaldatum van het certificaat (meting via proxy)');
  await api.dispose();
  return out;
}

module.exports = { security };

if (require.main === module) {
  const fs = require('fs'); const path = require('path'); const dir = process.argv[2];
  const scan = JSON.parse(fs.readFileSync(path.join(dir, 'scan.json'), 'utf8'));
  security(scan).then((s) => { fs.writeFileSync(path.join(dir, 'security.json'), JSON.stringify(s, null, 2)); console.log(`${s.meldingen.length} securitymeldingen`); s.meldingen.forEach((m) => console.log(` [${m.ernst}] ${m.titel}`)); if (s.nietGecontroleerd.length) console.log(' niet gecontroleerd:', s.nietGecontroleerd.join('; ')); });
}

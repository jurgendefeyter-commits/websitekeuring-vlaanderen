// Passieve securitycontroles: alleen wat een gewone bezoeker kan zien.
// Regels: enkel GET/HEAD, geen login-pogingen, geen formulieren, geen fuzzing,
// en nooit pagina's openen die een taak kunnen starten (cron, sync, import, install, update).
const { chromium, request: pwRequest } = require('playwright');
const lekken = require('./lekken');
const { apiChecks } = require('./api');

const UA = 'Websitekeuring-demo/0.1 (+toestemming eigenaar)';
const NEVER = /(cron|sync|import|install|upgrade|update|setup|delete|remove|reset|logout|action=)/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Robotcontrole van de host of firewall (bv. "Wacht terwijl de aanvraag wordt gecontroleerd"): zo'n pagina geeft vaak HTTP 200
// en herhaalt het gevraagde adres. Wat erachter zit, is dan niet gecontroleerd.
const CHALLENGE = /wsidchk|Wacht terwijl de aanvraag wordt gecontroleerd|Checking your browser before|cf-browser-verification|challenge-platform|<title>Just a moment\.\.\.<\/title>|sgcaptcha|Please wait while we verify|Attention Required! \| Cloudflare/i;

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
  { path: '/.htpasswd', test: (t) => /^[^:\s<]+:(\$apr1\$|\$2[aby]\$|\{SHA\}|\$[156]\$|[A-Za-z0-9./]{13}$)/m.test(t), naam: 'wachtwoordbestand (.htpasswd)', ernst: 'hoog' },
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

// Eerste 4 tekens van een geheim, de rest afgeschermd. De waarde zelf wordt nooit bewaard.
const mask = (v) => String(v).slice(0, 4) + '…';
const regDomain = (h) => h.replace(/^www\./, '').split('.').slice(-2).join('.');

// Sleutels en wachtwoorden in publieke JavaScript- en HTML-bestanden.
// Vast: herkenbare echte sleutels. Aanwijzing: iets dat op een wachtwoord lijkt.
const SECRETS = [
  { re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/, naam: 'private sleutel', vast: true },
  { re: /\bAKIA[0-9A-Z]{16}\b/, naam: 'Amazon-toegangssleutel', vast: true },
  { re: /\bsk_live_[0-9a-zA-Z]{20,}\b/, naam: 'geheime Stripe-sleutel', vast: true },
  { re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/, naam: 'Slack-token', vast: true },
  { re: /\b(?:ghp|gho|ghs)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b/, naam: 'GitHub-token', vast: true },
  { re: /\bSG\.[\w-]{22}\.[\w-]{43}\b/, naam: 'SendGrid-sleutel', vast: true },
  { re: /\b[0-9a-f]{32}-us\d{1,2}\b/, naam: 'Mailchimp-sleutel', vast: true },
  { re: /\b(?:db_?pass(?:word)?|passwd|password|wachtwoord|pwd)["']?\s*[:=]\s*["']([^"'\s]{6,64})["']/i, naam: 'wachtwoord', vast: false,
    ok: (v) => /[\d!@#$%^&*?]/.test(v) && !/^[A-Za-z ]+$/.test(v) && !/[{}<>]|\$\{|%s|\*\*\*/.test(v) },
];
const COMMENT_SECRET = /\b(password|wachtwoord|passwd|pwd|api[_-]?key|secret|token)\b\s*[:=]\s*\S{4,}/i;
async function doh(api, name, type) {
  try { const r = await api.get(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`, { timeout: 10000 });
    if (!r.ok()) return { error: `HTTP ${r.status()}` }; const j = await r.json();
    return { answers: (j.Answer || []).map((a) => String(a.data).replace(/^"|"$/g, '').replace(/" "/g, '')), status: j.Status };
  } catch (e) { return { error: e.message.split('\n')[0] }; }
}

// Veilige versie: alleen adressen opvragen die de crawl of een gewone bezoeker al opvroeg.
// Gevoelige paden (/.env, /wp-login.php, readme.txt van plugins, /wp-json/ ...) worden dan niet opgevraagd.
const OVERGESLAGEN_VEILIG = [
  'gevoelige bestanden (zoals /.env, /.git, reservekopieën van wp-config, /.htpasswd, /phpinfo.php)',
  'mapinhoud (directory listing) en publieke inlogpagina\'s',
  'WordPress-gebruikersnamen, XML-RPC en installatiebestanden',
  'versies van plugins via readme.txt, en API-documentatie en API-index',
];

async function security(scan, { veilig = false } = {}) {
  const origin = scan.origin; const host = new URL(origin).hostname; const bare = host.replace(/^www\./, '');
  const px = /^(localhost|127\.|\[::1\])/.test(new URL(scan.origin).hostname) ? null : (process.env.HTTPS_PROXY || process.env.https_proxy);
  const api = await pwRequest.newContext({ userAgent: UA, ignoreHTTPSErrors: true, ...(px ? { proxy: { server: px } } : {}) });
  const out = { checkedAt: new Date().toISOString(), gegevens: {}, meldingen: [], nietGecontroleerd: veilig ? OVERGESLAGEN_VEILIG.map((x) => `${x}: niet gecontroleerd in de veilige versie`) : [] };
  const M = (m) => out.meldingen.push(m);
  const gezien = new Set(['/']);
  const zie = (u) => { try { const x = new URL(u, origin); if (x.origin === origin) gezien.add(x.pathname + x.search); } catch { /* geen */ } };
  for (const p of scan.pages || []) { zie(p.url); (p.api || []).forEach((a) => zie(a.url || a.adres || '')); }
  const get = async (p, opts = {}) => {
    if (NEVER.test(p)) throw new Error('weigering: pad kan een actie starten');
    if (veilig && !gezien.has(p)) throw new Error('veilige versie: niet opgevraagd');
    const r = await api.fetch(origin + p, { method: opts.head ? 'HEAD' : 'GET', timeout: 15000, maxRedirects: opts.follow === false ? 0 : 5 });
    const ct = r.headers()['content-type'] || ''; const body = opts.head ? '' : (await r.body()).subarray(0, 200000).toString('latin1');
    const challenge = !opts.head && CHALLENGE.test(body); if (challenge) challenged.add(p);
    await sleep(250); return { status: challenge ? 0 : r.status(), challenge, ct, body: challenge ? '' : body, url: r.url(), headers: r.headers(), headersArray: r.headersArray() };
  };
  const challenged = new Set();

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
      tech: `X-Powered-By: ${powered}. Einde ondersteuning ${eol}.`, wie: 'Hostingpartij, samen met de webdeveloper' });
  }
  const shown = [server && /\d/.test(server) ? `Server: ${server}` : null, powered ? `X-Powered-By: ${powered}` : null].filter(Boolean);
  if (shown.length) M({ key: 'sec|versie-headers', ernst: 'laag', titel: 'De server toont welke software en versies hij gebruikt',
    klant: 'De server vertelt aan elke bezoeker welke software en versie hij gebruikt. Dat maakt het voor aanvallers makkelijker om gericht te zoeken naar bekende lekken.',
    tech: shown.join(' · ') + '. Versie-info verbergen (expose_php=Off, ServerTokens Prod).', wie: 'Hostingpartij' });

  // 2. Browser: bibliotheken, cookies, generator, formulieren
  const browser = await chromium.launch(); const ctx = await browser.newContext({ userAgent: UA, ignoreHTTPSErrors: true });
  await ctx.route('**/*', (r) => (['GET', 'HEAD'].includes(r.request().method()) ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  // Scripts die de browser zelf laadt bij een gewoon bezoek (alleen van de eigen site). API-oproepen logt de crawl.
  const scriptUrls = new Set(); const pluginVers = new Map(); let wpVersion = null;
  page.on('response', async (r) => {
    try {
      const u = r.url(); if (new URL(u).origin !== origin) return; const ct = r.headers()['content-type'] || '';
      if (/javascript/.test(ct) || /\.js(\?|$)/.test(u)) { scriptUrls.add(u); zie(u); }
    } catch { /* antwoord niet meer beschikbaar */ }
  });
  try {
    await page.goto(origin + '/', { waitUntil: 'load', timeout: 30000 });
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
    const info = await page.evaluate(() => ({
      jquery: window.jQuery?.fn?.jquery || null, bootstrap: window.bootstrap?.Tooltip?.VERSION || window.jQuery?.fn?.tooltip?.Constructor?.VERSION || null,
      generator: document.querySelector('meta[name=generator]')?.content || null,
      assets: [...document.querySelectorAll('script[src], link[rel=stylesheet][href]')].map((e) => e.src || e.href),
    }));
    out.gegevens.jquery = info.jquery; out.gegevens.generator = info.generator;
    if (info.jquery && cmp(info.jquery, '3.5.0') < 0) M({ key: 'sec|jquery-oud', zekerheid: 'aanwijzing', ernst: cmp(info.jquery, '1.9.0') < 0 ? 'hoog' : 'middel', titel: `Verouderde jQuery ${info.jquery}`,
      klant: `De site gebruikt een oude versie van de bibliotheek jQuery (${info.jquery}) met publiek bekende beveiligingsproblemen.`,
      tech: `jQuery ${info.jquery} < 3.5.0: o.a. CVE-2020-11022 en CVE-2020-11023 (XSS), ${cmp(info.jquery, '3.4.0') < 0 ? 'CVE-2019-11358 (prototype pollution), ' : ''}bijwerken naar 3.7+.`, wie: 'Webdeveloper' });
    if (info.bootstrap && cmp(info.bootstrap, '3.4.1') < 0) M({ key: 'sec|bootstrap-oud', zekerheid: 'aanwijzing', ernst: 'middel', titel: `Verouderde Bootstrap ${info.bootstrap}`,
      klant: `De site gebruikt een oude versie van Bootstrap (${info.bootstrap}) met bekende beveiligingsproblemen.`, tech: `Bootstrap ${info.bootstrap} < 3.4.1: CVE-2019-8331, CVE-2018-14040/14041/14042 (XSS).`, wie: 'Webdeveloper' });
    const wp = (info.generator || '').match(/WordPress\s+([\d.]+)/i); const jm = (info.generator || '').match(/Joomla!?\s*-?\s*([\d.]+)?/i);
    if (wp || (jm && jm[1])) M({ key: 'sec|cms-versie', ernst: 'laag', titel: 'De exacte CMS-versie is zichtbaar',
      klant: `Iedereen kan zien dat de site op ${wp ? 'WordPress ' + wp[1] : 'Joomla ' + jm[1]} draait. Op zich geen lek, maar het helpt aanvallers bij het zoeken naar bekende zwakheden.`,
      tech: `meta generator: ${info.generator}. Verbergen en vooral: CMS, thema en plugins up-to-date houden.`, wie: 'Webdeveloper' });
    if (wp) wpVersion = wp[1];
    for (const u of info.assets) {
      const m = u.match(/\/wp-content\/plugins\/([a-z0-9._-]+)\//i); if (!m) continue;
      const v = (u.match(/[?&]ver=(\d{1,3}(?:\.\d{1,4}){1,3})(?![\d])/) || [])[1] || null;
      if (!pluginVers.has(m[1]) || (!pluginVers.get(m[1]) && v)) pluginVers.set(m[1], v);
    }

    // Cookies die de site zelf zet
    const cookies = (await ctx.cookies()).filter((c) => c.domain.replace(/^\./, '').endsWith(bare));
    out.gegevens.cookies = cookies.map((c) => ({ name: c.name, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite }));
    const analytics = /^(sbjs_|_ga|_gid|_gat|tk_|_fbp|_hj|cmplz_|complianz|_clck|_clsk|sppb_)/i; // meetcookies zonder inlogfunctie
    const sessionLike = cookies.filter((c) => !analytics.test(c.name) && /sess|sid|token|auth|login|wordpress|woocommerce|wp_|PHPSESSID|^[0-9a-f]{32}$/i.test(c.name));
    const noSecure = cookies.filter((c) => !c.secure && origin.startsWith('https'));
    const noHttpOnly = sessionLike.filter((c) => !c.httpOnly);
    // SameSite uit de ruwe Set-Cookie-headers: de browser vult een ontbrekende waarde zelf in.
    let rawCookies = []; try { rawCookies = (await get('/')).headersArray.filter((x) => x.name.toLowerCase() === 'set-cookie').map((x) => x.value); } catch { /* geen */ }
    const sessionNames = new Set(sessionLike.map((c) => c.name));
    const noSameSite = rawCookies.filter((v) => !/;\s*samesite=/i.test(v)).map((v) => v.split('=')[0].trim())
      .filter((n) => sessionNames.has(n) || (!analytics.test(n) && /sess|sid|token|auth|login|PHPSESSID/i.test(n)));
    if (noSecure.length || noHttpOnly.length || noSameSite.length) M({ key: 'sec|cookies', ernst: noHttpOnly.length ? 'middel' : 'laag', titel: 'Cookies zonder beveiligingsvlaggen',
      klant: 'Sommige cookies van de site zijn niet volledig afgeschermd. Bij een ander lek kan een aanvaller ze makkelijker onderscheppen of uitlezen.',
      tech: [noSecure.length ? `Zonder Secure: ${noSecure.map((c) => c.name).join(', ')}` : '', noHttpOnly.length ? `Sessiecookie zonder HttpOnly: ${noHttpOnly.map((c) => c.name).join(', ')}` : '',
        noSameSite.length ? `Sessiecookie zonder SameSite: ${[...new Set(noSameSite)].join(', ')}` : ''].filter(Boolean).join(' · '), wie: 'Webdeveloper of hostingpartij' });
  } catch (e) { out.nietGecontroleerd.push('bibliotheken en cookies (' + e.message.split('\n')[0] + ')'); }
  await browser.close();

  // Formulieren en wachtwoordvelden die niet via https gaan
  const insecureForms = [];
  for (const p of scan.pages) for (const f of p.forms || []) {
    let act; try { act = new URL(f.action || p.url, p.url); } catch { continue; }
    if (act.protocol === 'http:' || p.url.startsWith('http:')) insecureForms.push(`${p.url.replace(origin, '') || '/'} → ${act.href}`);
  }
  if (insecureForms.length) M({ key: 'sec|formulier-http', ernst: 'hoog', titel: 'Formulieren versturen gegevens onbeveiligd',
    klant: 'Gegevens die klanten in een formulier invullen, worden zonder versleuteling verstuurd en kunnen onderweg meegelezen worden.', tech: insecureForms.slice(0, 5).join(', '), wie: 'Webdeveloper' });


  // Wachtwoorden via de adresbalk of naar een ander domein (alleen uit wat de crawl al zag, niets invullen)
  const pwGet = [], pwMaybeGet = [], pwElders = [];
  for (const p of scan.pages) for (const f of p.forms || []) {
    if (!(f.fields || []).some((x) => x.type === 'password')) continue;
    const pg = p.url.replace(origin, '') || '/'; let act; try { act = new URL(f.action || p.url, p.url); } catch { continue; }
    if ((f.methodAttr || '').toLowerCase() === 'get') pwGet.push(pg);
    else if (!f.methodAttr && f.method === 'get' && f.action) pwMaybeGet.push(pg);
    if (regDomain(act.hostname) !== regDomain(host)) pwElders.push(`${pg} → ${act.hostname}`);
  }
  const PW_PARAM = /^(password|passwd|pwd|pass|wachtwoord)$/i; const SESS_PARAM = /^(token|access_token|auth_token|sessionid|session_id|phpsessid|sid)$/i;
  const urlHits = new Map();
  for (const p of scan.pages) for (const l of [...(p.links || []), p.finalUrl || p.url]) {
    let u; try { u = new URL(l); } catch { continue; } if (regDomain(u.hostname) !== regDomain(host)) continue;
    for (const k of u.searchParams.keys()) if (PW_PARAM.test(k) || SESS_PARAM.test(k)) urlHits.set(`${u.pathname} (parameter ${k})`, PW_PARAM.test(k));
  }
  if (pwGet.length || [...urlHits.values()].some(Boolean)) M({ key: 'sec|ww-in-url', ernst: 'hoog', zekerheid: 'vastgesteld', titel: 'Wachtwoorden gaan via de adresbalk',
    klant: 'Wie op uw site inlogt, verstuurt het wachtwoord via de adresbalk. Daardoor kan het in logbestanden en de browsergeschiedenis terechtkomen.',
    tech: [pwGet.length ? `Formulier met wachtwoordveld en method="get" op ${pwGet.join(', ')}` : '', [...urlHits].filter(([, pw]) => pw).map(([k]) => k).join(', ')].filter(Boolean).join(' · ') + '. Alleen de parameternaam is bewaard, nooit de waarde. Versturen met POST.', wie: 'Webdeveloper' });
  else if (pwMaybeGet.length || urlHits.size) M({ key: 'sec|ww-in-url', ernst: 'middel', zekerheid: 'aanwijzing', titel: 'Inlog- of sessiegegevens mogelijk in de adresbalk',
    klant: 'Op uw site komen inloggegevens of een sessiecode mogelijk in de adresbalk terecht. Laat de webdeveloper nagaan of dat zo is.',
    tech: [pwMaybeGet.length ? `Formulier met wachtwoordveld zonder method-attribuut (standaard GET, tenzij een script het verstuurt) op ${pwMaybeGet.join(', ')}` : '', [...urlHits.keys()].join(', ')].filter(Boolean).join(' · ') + '. Niet getest of de server dit aanvaardt.', wie: 'Webdeveloper' });
  if (pwElders.length) M({ key: 'sec|ww-ander-domein', ernst: 'middel', zekerheid: 'vastgesteld', titel: 'Wachtwoorden gaan naar een ander domein',
    klant: 'Een inlogformulier op uw site stuurt het wachtwoord naar een ander domein. Ga na of u die partij vertrouwt en of dat de bedoeling is.',
    tech: pwElders.join(', ') + '. Niet beoordeeld of dit mag (bv. een gekende inlogdienst); alleen vastgesteld.', wie: 'Webdeveloper' });

  // Gekende lekken in WordPress en plugins (Wordfence Intelligence, lokaal opgeslagen)
  const index = lekken.loadIndex();
  if (scan.platform?.gehost) out.nietGecontroleerd.push(`software en plugins: niet van toepassing, ${scan.platform.naam} beheert de software zelf`);
  for (const [slug, v] of [...pluginVers].slice(0, 30)) {
    if (!index || NEVER.test(slug)) continue;
    try { const r = await get(`/wp-content/plugins/${slug}/readme.txt`); const st = r.status === 200 && (r.body.match(/^\s*Stable tag:\s*([\d.]+)\s*$/im) || [])[1];
      if (st) pluginVers.set(slug, st); } catch { /* geen readme */ }
  }
  out.gegevens.plugins = [...pluginVers].map(([s, v]) => (v ? `${s} ${v}` : s));
  if (!index) {
    if (pluginVers.size || wpVersion) out.nietGecontroleerd.push('gekende lekken in plugins en WordPress (lekkendatabank niet geladen: npm run lekken-bijwerken)');
    const shownP = [...pluginVers].filter(([, v]) => v);
    if (shownP.length) M({ key: 'sec|plugin-versies', ernst: 'te beoordelen', zekerheid: 'aanwijzing', titel: `${shownP.length} plugins met zichtbare versie`,
      klant: `Er zijn ${shownP.length} uitbreidingen (plugins) met hun versienummer zichtbaar. Laat de webdeveloper nagaan of ze allemaal up-to-date zijn: verouderde plugins zijn de meest voorkomende oorzaak van gehackte WordPress-sites.`,
      tech: shownP.map(([s, v]) => `${s} ${v}`).join(', ') + '. Niet vergeleken met een lekkendatabank.', wie: 'Webdeveloper' });
  } else {
    out.gegevens.lekkendatabank = { bron: index.bron, opgehaald: index.opgehaald };
    const checks = [...pluginVers].filter(([, v]) => v).map(([s, v]) => ['plugin', s, v]); if (wpVersion) checks.push(['core', 'wordpress', wpVersion]);
    for (const [type, slug, v] of checks) {
      const hits = lekken.matches(index, type, slug, v); if (!hits.length) continue;
      const order = { hoog: 0, middel: 1, laag: 2 }; const worst = hits.map(lekken.ernst).sort((a, b) => order[a] - order[b])[0];
      const naam = type === 'core' ? 'WordPress' : (hits[0].naam || slug); const top = hits[0]; const over = hits.some((l) => lekken.ernst(l) === 'hoog' && lekken.overname(l));
      const fix = [...new Set(hits.flatMap((l) => l.opgelost))].sort(lekken.cmpVersion).pop();
      M({ key: type === 'core' ? 'sec|cms-lek' : `sec|plugin-lek|${slug}`, ernst: worst, zekerheid: 'aanwijzing', dringend: worst === 'hoog', titel: `${naam} ${v}: ${hits.length} gekend${hits.length > 1 ? 'e' : ''} beveiligingsprobleem${hits.length > 1 ? 'en' : ''}`,
        klant: worst === 'hoog' ? `Uw site gebruikt ${type === 'core' ? 'een versie van WordPress' : `de plugin ${naam}`} waarin een ernstig beveiligingsprobleem bekend is.${over ? ' Daarmee kan een buitenstaander mogelijk de controle over uw website overnemen.' : ''} Laat dit vandaag nog bijwerken.`
          : `Uw site gebruikt ${type === 'core' ? 'een versie van WordPress' : `de plugin ${naam}`} waarin een beveiligingsprobleem bekend is. Laat dit bijwerken.`,
        tech: `${slug} ${v} (versie uit ${type === 'core' ? 'meta generator' : 'readme.txt of ?ver='}; alleen een aanwijzing, niet uitgeprobeerd). ${hits.slice(0, 3).map((l) => `${l.titel}${l.cve ? ` (${l.cve})` : ''}${l.cvss ? `, CVSS ${l.cvss}` : ''}${l.cwe ? `, CWE-${l.cwe}` : ''}`).join(' · ')}${hits.length > 3 ? ` · en ${hits.length - 3} meer` : ''}. ${fix ? `Opgelost in ${fix}.` : 'Nog geen oplossing bekend: overweeg de plugin te verwijderen.'} Bron: ${index.bron}${top.link ? `, ${top.link}` : ''}.`,
        wie: 'Webdeveloper' });
    }
  }

  // 3. Gevoelige bestanden (alleen lezen)
  for (const s of SENSITIVE) {
    try { const r = await get(s.path, { head: !!s.head });
      if ((s.head ? r.status === 200 : looksReal(r)) && s.test(r.body, r.ct)) M({ key: `sec|bestand|${s.path}`, ernst: s.ernst, titel: `Publiek bereikbaar: ${s.naam}`,
        klant: `Er staat een gevoelig bestand publiek online (${s.naam}). Dat kan wachtwoorden, broncode of interne gegevens bevatten.`, tech: `${origin}${s.path} geeft HTTP 200 met herkenbare inhoud. Onmiddellijk verwijderen of afschermen, en eventuele wachtwoorden wijzigen.`, wie: 'Webdeveloper, samen met de hostingpartij' });
      if (/phpinfo/.test(s.naam) && (s.head ? false : looksReal(r) && s.test(r.body, r.ct)) && !out.gegevens.phpinfo) {
        // phpinfo is al publiek: lees er twee instellingen uit (geen extra verzoek).
        const cell = (k) => ((r.body.match(new RegExp(`<td class="e">\\s*${k}\\s*</td><td class="v">([^<]*)</td>`, 'i')) || [])[1] || '').trim();
        const disabled = cell('disable_functions'); const user = cell('User/Group') || cell("\\$_SERVER\\['USER'\\]");
        const open = ['exec', 'shell_exec', 'system', 'passthru', 'proc_open', 'popen'].filter((f) => !new RegExp(`\\b${f}\\b`).test(disabled));
        out.gegevens.phpinfo = { disableFunctions: disabled || 'no value', gebruiker: user || null };
        if (/^root\b/i.test(user)) M({ key: 'sec|php-root', ernst: 'hoog', zekerheid: 'vastgesteld', titel: 'De webserver draait met de hoogste rechten (root)',
          klant: 'De software van uw site draait met de hoogste rechten op de server. Een lek in de site wordt daardoor meteen een lek in de hele server.', tech: `phpinfo op ${s.path}: User/Group ${user}. Een eigen gebruiker zonder extra rechten instellen.`, wie: 'Hostingpartij' });
        if (open.length) M({ key: 'sec|php-functies', ernst: 'laag', zekerheid: 'vastgesteld', titel: 'Functies om servercommando\'s uit te voeren staan aan',
          klant: 'Op de server staan functies aan waarmee de site opdrachten op de server kan uitvoeren. Bij een lek maakt dat de schade groter.', tech: `phpinfo op ${s.path}: niet uitgeschakeld: ${open.join(', ')} (disable_functions: ${disabled || 'no value'}). Uitschakelen als de site ze niet nodig heeft.`, wie: 'Hostingpartij' });
      }
    } catch (e) { /* onbereikbaar = niet blootgesteld */ }
  }

  // 4. Mapinhoud zichtbaar (directory listing)
  const listed = [];
  for (const d of LISTING_DIRS) { try { const r = await get(d); if (r.status === 200 && /<title>Index of|Directory listing for|<h1>Index of/i.test(r.body)) listed.push(d); } catch { /* geen */ } }
  if (listed.length) M({ key: 'sec|directory-listing', ernst: 'middel', titel: 'Inhoud van mappen is zichtbaar',
    klant: 'Bij sommige mappen ziet iedereen een lijst van alle bestanden. Zo kunnen ook bestanden gevonden worden die niet bedoeld zijn om te delen.', tech: `Directory listing op: ${listed.join(', ')}. Uitzetten (Options -Indexes).`, wie: 'Hostingpartij of webdeveloper' });

  // 5. Inlogpagina's (alleen bekijken, nooit iets invullen)
  const logins = [];
  for (const l of LOGIN_PAGES) { try { const r = await get(l.path); if (r.status === 200 && l.test(r.body)) logins.push(`${l.path} (${l.cms})`); } catch { /* geen */ } }
  out.gegevens.loginPaginas = logins;
  if (logins.length) M({ key: 'sec|login-publiek', ernst: 'te beoordelen', titel: 'Beheerlogin is publiek bereikbaar',
    klant: 'De inlogpagina voor het beheer van de site is voor iedereen bereikbaar. Dat is gangbaar, maar zorg voor sterke wachtwoorden, tweestapsverificatie en een beperking op het aantal inlogpogingen.', tech: logins.join(', '), wie: 'Webdeveloper' });

  // 6. WordPress-specifiek: gebruikersnamen en XML-RPC (alleen GET)
  if (/WordPress/i.test(out.gegevens.generator || '') || scan.platform?.naam === 'WordPress') {
    try { const r = await get('/wp-json/wp/v2/users');
      if (r.status === 200 && /^\s*\[/.test(r.body)) { const users = JSON.parse(r.body).map((u) => u.slug).filter(Boolean);
        if (users.length) M({ key: 'sec|wp-gebruikers', ernst: 'middel', titel: 'Gebruikersnamen van beheerders zijn op te vragen',
          klant: `Iedereen kan de gebruikersnamen opvragen van wie de site beheert (${users.length}). Een aanvaller hoeft dan alleen nog het wachtwoord te raden.`, tech: `/wp-json/wp/v2/users geeft ${users.length} gebruikers: ${users.slice(0, 5).join(', ')}. Afschermen (plugin of REST-filter).`, wie: 'Webdeveloper' }); } } catch { /* geen */ }
    try { const r = await get('/xmlrpc.php'); if ([200, 405].includes(r.status) && /XML-RPC server accepts POST requests only/i.test(r.body))
      M({ key: 'sec|xmlrpc', ernst: 'laag', titel: 'XML-RPC staat aan', klant: 'Een oude koppelingsfunctie (XML-RPC) staat aan. Die wordt vaak misbruikt om wachtwoorden te raden. Uitzetten als ze niet gebruikt wordt.', tech: '/xmlrpc.php actief. Uitzetten of afschermen.', wie: 'Webdeveloper' }); } catch { /* geen */ }
    try { const r = await get('/readme.html'); if (r.status === 200 && /WordPress/i.test(r.body) && /<title>/i.test(r.body)) M({ key: 'sec|wp-readme', ernst: 'laag', titel: 'WordPress-installatiebestand zichtbaar', klant: 'Een standaardbestand van WordPress staat nog online en verraadt details over de installatie.', tech: '/readme.html bereikbaar. Verwijderen.', wie: 'Webdeveloper' }); } catch { /* geen */ }
  }

  // Sleutels en wachtwoorden in publieke scripts en HTML-commentaar (alleen lezen wat elke bezoeker krijgt)
  const pagesForHtml = scan.pages.filter((p) => p.status && p.status < 400 && !NEVER.test(new URL(p.url).pathname)).slice(0, 10);
  const secretHits = []; const commentHits = [];
  for (const p of pagesForHtml) {
    let r; try { r = await get(new URL(p.url).pathname + new URL(p.url).search); } catch { continue; }
    const pg = p.url.replace(origin, '') || '/';
    for (const m of r.body.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)) { try { const u = new URL(m[1], p.url); if (u.origin === origin) { scriptUrls.add(u.href); zie(u.href); } } catch { /* geen */ } }
    for (const c of r.body.matchAll(/<!--([\s\S]*?)-->/g)) { const t = c[1]; const m = t.match(COMMENT_SECRET); if (m) commentHits.push(`${pg}: commentaar met "${m[1]}" (${mask(m[0].split(/[:=]/).slice(1).join('').trim())})`); }
    for (const s of SECRETS) { const m = r.body.match(s.re); if (m && (!s.ok || s.ok(m[1] || m[0]))) secretHits.push({ vast: s.vast, txt: `${s.naam} in de HTML van ${pg} (${mask(m[1] || m[0])})` }); }
  }
  for (const u of [...scriptUrls].slice(0, 25)) {
    const pth = new URL(u).pathname; if (NEVER.test(pth) || /\/wp-includes\/js\/|jquery(\.min)?\.js|\/node_modules\//i.test(pth)) continue;
    let r; try { r = await get(pth + new URL(u).search); } catch { continue; } if (r.status !== 200) continue;
    for (const s of SECRETS) { const m = r.body.match(s.re); if (m && (!s.ok || s.ok(m[1] || m[0]))) secretHits.push({ vast: s.vast, txt: `${s.naam} in ${pth} (${mask(m[1] || m[0])})` }); }
  }
  const sure = secretHits.filter((x) => x.vast); const maybe = [...secretHits.filter((x) => !x.vast).map((x) => x.txt), ...commentHits];
  if (sure.length) M({ key: 'sec|geheim-in-code', ernst: 'hoog', zekerheid: 'vastgesteld', dringend: true, titel: 'Geheime sleutel leesbaar in de code van de site',
    klant: 'In de code van uw site staat een geheime sleutel die iedereen kan lezen. Daarmee kan een buitenstaander mogelijk diensten op uw naam gebruiken.',
    tech: sure.map((x) => x.txt).join(' · ') + '. Sleutel intrekken en vervangen, en uit de publieke code halen. De sleutel is niet gebruikt of uitgeprobeerd.', wie: 'Webdeveloper' });
  if (maybe.length) M({ key: 'sec|wachtwoord-in-code', ernst: 'middel', zekerheid: 'aanwijzing', titel: 'Mogelijk een wachtwoord in de code van de site',
    klant: 'In de code van uw site of in verborgen opmerkingen staat iets dat op een wachtwoord lijkt. Laat de webdeveloper nagaan of het echt is.',
    tech: maybe.slice(0, 5).join(' · ') + '. Afgeschermd tot 4 tekens; nooit gebruikt. Verwijderen en, als het echt is, het wachtwoord wijzigen.', wie: 'Webdeveloper' });

  // API's van de site (voorstel 3): inventaris, persoonsvelden, documentatie, foutmeldingen, CORS, externe diensten
  try { await apiChecks({ scan, get, origin, M, out, NEVER, homeHeaders: h }); } catch (e) { out.nietGecontroleerd.push('API-controles (' + e.message.split('\n')[0] + ')'); }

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

  // Hoe volledig elk veiligheidsonderdeel gecontroleerd werd. In de veilige versie worden geen extra adressen
  // opgevraagd: software, gegevenslekken en inloggen zijn dan maar beperkt gecontroleerd. Een onderdeel zonder
  // meldingen krijgt dan geen 100 "in orde", maar "beperkt gecontroleerd" (zie summary.js).
  out.dekking = { software: veilig ? 'beperkt' : 'volledig', lekken: veilig ? 'beperkt' : 'volledig', email: spf.error || dmarc.error ? 'niet' : 'volledig',
    inloggen: veilig ? 'beperkt' : 'volledig', browser: scan.pages?.[0]?.headers ? 'volledig' : 'niet' };

  if (challenged.size) out.nietGecontroleerd.push(`${challenged.size} adressen: de server toonde een robotcontrole in plaats van de pagina (${[...challenged].slice(0, 4).join(', ')}${challenged.size > 4 ? ' …' : ''}). Wat daar staat, is niet beoordeeld.`);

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

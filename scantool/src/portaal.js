// Portalkeuring: een webapp achter een login (bv. een dispatcherportaal).
// De keurder meldt zich zelf aan in een zichtbaar browservenster. De tool leest of bewaart nooit een wachtwoord en slaat
// de sessie niet op: alles gebeurt in dat ene venster, dat na de keuring sluit.
// Na het aanmelden kijkt de tool alleen: ze opent de schermen uit het menu en blokkeert verzoeken die iets kunnen wijzigen
// (magVerzoekPortaal in veiligheid.js). Namen, nummers en waarden uit de portal komen niet in de bestanden of het rapport.
const { L, W, G, huidig, inTaal, gemist } = require('./taal');
const fs = require('fs'); const path = require('path');
const { chromium } = require('playwright');
const { magVerzoekPortaal, magVerzoekAfmelden, magMenuKlik } = require('./veiligheid');
const { certInfo, httpsDoorverwijzing } = require('./scan');
const { security } = require('./security');
const { buildFindings, compare } = require('./findings');
const norm = require('./norm');
const { renderReport } = require('./report');
const apiLog = require('./api');
const D = require('./diep');
const INST = require('./instellingen');
const V = require('./vraag');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hoofddomein = (h) => (/^(localhost|[\d.]+|\[.*\])$/.test(h) ? h : h.split('.').slice(-2).join('.'));
const FOUTTEKST = /\b(404|page not found|pagina niet gevonden|something went wrong|er ging iets mis|an error occurred|internal server error|access denied|unauthori[sz]ed|forbidden|geen toegang)\b/i;
// Geweigerd door de proxy of het netwerk van de keurder zelf: zegt niets over de portal.
const EIGEN_NETWERK = /ERR_(TUNNEL_CONNECTION_FAILED|PROXY_\w+|BLOCKED_BY_ADMINISTRATOR)/;
// Vertaal- en instelbestanden van de webapp zelf: openbaar, en vol woorden als "password" en "phone" die geen gegevens zijn.
const VERTALING = /\/(assets|static|i18n|locales?|lang|languages|translations?)\/.*\.json$/i;
const LOGIN_PAD = /(^|\/)(login|log-in|signin|sign-in|sso|authenticate|aanmelden|inloggen)(\/|$)/i;

// Technische woorden met een cijfer die geen persoon of nummer zijn: die blijven leesbaar in een adres.
const TECHWOORD = /^(g4s|oauth2?|s3|ipv[46]|e2e|x509|h26[45]|mp[34]|utf-?8|base64|sha(1|256|512)|md5|i18n|l10n|a11y|k8s|2fa)$/i;
// Een nummer, code, naam met punt of e-mailadres in een adres wordt ":id"; van parameters blijft alleen de naam.
function schoonAdres(u, origin) {
  const x = new URL(u, origin);
  const pad = x.pathname.split('/').map((s) => { let d = s; try { d = decodeURIComponent(s); } catch { /* ruw */ }
    return /^v\d{1,2}$/i.test(d) || TECHWOORD.test(d) || /\.(js|css|json|html|svg|png|woff2?)$/i.test(d) ? s : /[\d@.]/.test(d) || d.length > 40 ? ':id' : s; }).join('/');
  const namen = [...new Set([...x.searchParams.keys()].map((k) => k.slice(0, 40)))];
  return `${x.origin === origin ? '' : x.host}${pad}${namen.length ? `?${namen.map((k) => `${k}=`).join('&')}` : ''}`;
}
// Volledig adres (met https://host) waarvan alleen het pad opgeschoond is: voor lijsten die het adres later nog ontleden.
const schoonUrl = (u) => { const x = new URL(u); return x.origin + schoonAdres(x.origin + x.pathname, x.origin); };
// Tekst uit de browser (foutmelding, titel) zonder e-mailadressen, tokens, nummers en parameterwaarden.
const schoon = (t) => String(t || '').replace(/([?&][\w.-]+=)[^&\s"')]+/g, '$1…').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '(e-mail)')
  .replace(/eyJ[\w-]+\.[\w-]+(\.[\w-]*)?/g, '(token)').replace(/\+?\d[\d\s./-]{7,}\d/g, '(nummer)').replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b/gi, '(id)').slice(0, 300);

const nieuweRec = (url) => ({ url, status: 0, loadMs: 0, t0: Date.now(), consoleErrors: [], pageErrors: [], foutDetails: [], failedResources: [], mixedContent: [], api: [], apiTijden: [], externeApi: [], derden: [], derdenFout: [],
  apiFouten: [], geblokkeerd: [], eigenNetwerk: [], images: [], forms: [], buttons: [], links: [], navLinks: [], ctas: [], iframes: [], kernwoorden: [], h1: [] });

// Plaats van een fout in de code: functie en bestand:regel:kolom uit de stack. Geen parameters, geen gegevens.
function stackPlaats(stack, origin) {
  return String(stack || '').split('\n').map((r) => r.match(/^\s*at (?:(.+?) \()?(https?:\/\/[^\s)]+?):(\d+):(\d+)\)?$/)).filter(Boolean).slice(0, 3)
    .map(([, fn, u, r, k]) => `${fn && /^[\w$.<> ]{1,60}$/.test(fn) ? `${fn} ` : ''}(${schoonAdres(u, origin)}:${r}:${k})`);
}
// Versie en build die de portal zelf publiceert (bv. in /assets/config.json): zo weet het team welke versie gekeurd is.
const VERSIEVELD = /^(version|version_?full|build|build_?(number|id|date|time)|commit|revision|release)$/i;
function leesVersie(tekst) {
  try { const j = JSON.parse(tekst); if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
    const v = {}; for (const [k, w] of Object.entries(j)) if (VERSIEVELD.test(k) && ['string', 'number'].includes(typeof w) && /^[\w.+\-: ]{1,40}$/.test(String(w)) && /\d/.test(String(w))) v[k] = String(w);
    return Object.keys(v).length ? v : null; } catch { return null; }
}
const middelste = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
const TRAAG_MS = 3000; // een scherm dat later bruikbaar is, telt als traag

// Wisselen van scherm binnen de portal, zoals een gebruiker dat doet (zonder herladen): tijd tot de laatste gegevensvraag beantwoord is.
// Geeft null als er geen gegevensvraag kwam of als er een verzoek blijft openstaan: dan is er niets betrouwbaars te meten.
async function meetWissel(page, doel) {
  let open = 0; let klaarOp = 0; let n = 0; const t0 = Date.now(); const data = (q) => ['xhr', 'fetch'].includes(q.resourceType());
  const start = (q) => { if (data(q)) open++; }; const einde = (q) => { if (data(q)) { open = Math.max(0, open - 1); klaarOp = Date.now(); n++; } };
  page.on('request', start); page.on('requestfinished', einde); page.on('requestfailed', einde);
  try {
    await page.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, doel);
    while (Date.now() - t0 < 10000) { await sleep(100); if (!open && Date.now() - Math.max(klaarOp, t0) >= 700) return n ? klaarOp - t0 : null; }
    return null;
  } finally { page.off('request', start); page.off('requestfinished', einde); page.off('requestfailed', einde); }
}

// Toestand van het scherm, om te zien of een klik iets opende: adres, aantal dialoogvensters en een vingerafdruk van de tekst.
const STAND_JS = `(() => { const t = (document.body && document.body.innerText) || ''; let h = 0; for (let i = 0; i < t.length; i += 7) h = (h * 31 + t.charCodeAt(i)) | 0;
  return { url: location.href, dialogen: document.querySelectorAll('[role=dialog], [role=alertdialog], mat-dialog-container, .modal.show').length, vorm: t.length + ':' + h, woorden: t.trim().split(/\\s+/).filter(Boolean).length, tekst: t.trim().slice(0, 3000) }; })()`;
// Eerste rij van een tabel: een cel zonder knop, link of vinkje (of de link naar het detail, als die er is). Geeft de plaats om te klikken.
const RIJ_JS = `(() => {
  const rij = [...document.querySelectorAll('table tbody tr, [role=row], mat-row')].find((r) => r.getBoundingClientRect().height > 0 && r.querySelector('td, [role=cell], [role=gridcell], mat-cell') && !r.closest('[role=dialog]'));
  if (!rij) return null;
  const midden = (e) => { e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); const x = b.left + Math.min(b.width / 2, 60); const y = b.top + b.height / 2; const op = document.elementFromPoint(x, y); return op && (e === op || e.contains(op)) ? { x, y } : null; };
  const link = [...rij.querySelectorAll('a[href]')].find((a) => a.origin === location.origin && a.getBoundingClientRect().width > 0);
  if (link) { const p = midden(link); return p ? { ...p, pad: link.pathname } : null; }
  const cel = [...rij.querySelectorAll('td, [role=cell], [role=gridcell], mat-cell')].find((c) => c.innerText.trim() && c.getBoundingClientRect().width > 20 && !c.querySelector('a, button, input, select, textarea, label, mat-checkbox, mat-slide-toggle, mat-icon, [role=button], [role=checkbox], [role=switch], [onclick]'));
  return cel ? midden(cel) : null;
})()`;

async function opLogin(page) {
  if (LOGIN_PAD.test(new URL(page.url()).pathname)) return true;
  for (const f of page.frames()) if (await f.locator('input[type=password]').first().isVisible().catch(() => false)) return true;
  return false;
}

// Naam van een knop of link zoals een schermlezer hem hoort. Een pictogramlettertype (Material Icons) zet zijn naam als gewone tekst
// in de pagina ("warning"): dat is geen naam. Draait in de browser, daarom als tekst doorgegeven.
const NAAM_JS = `window.__wkNaam = (e) => {
  const k = e.cloneNode(true); k.querySelectorAll('mat-icon, [aria-hidden="true"], [class*="material-icons"], [class*="material-symbols"], style, script').forEach((x) => x.remove());
  const bij = (e.getAttribute('aria-labelledby') || '').split(' ').map((i) => (i && document.getElementById(i)?.innerText) || '').join(' ');
  return (e.getAttribute('aria-label') || bij.trim() || k.textContent.trim() || k.querySelector('img[alt]')?.alt || e.title || '').trim().replace(/\\s+/g, ' ').slice(0, 60);
};`;

// Een webapp bouwt zijn scherm pas op na het laden: wachten tot er tekst staat die niet meer verandert (hoogstens 12 seconden).
async function wachtKlaar(page, max = 12000) {
  const eind = Date.now() + max; let vorige = -1;
  await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
  while (Date.now() < eind) {
    const n = await page.evaluate(() => document.body?.innerText.trim().length || 0).catch(() => 0);
    if (n > 20 && n === vorige) return;
    vorige = n; await sleep(700);
  }
}

// Menu-items: links in een menu of zijbalk, en menuknoppen zonder link (die alleen na controle van hun tekst aangeklikt worden).
const MENU = ['nav', 'aside', '[role=navigation]', '[role=menubar]', '[class*="sidebar" i]', '[class*="sidenav" i]', '[class*="side-nav" i]', '[class*="drawer" i]', '[class*="navigation" i]'];
const KNOP = MENU.flatMap((m) => ['button', '[role=menuitem]', '[role=button]', 'mat-list-item', 'li[tabindex]', 'a:not([href])'].map((k) => `${m} ${k}`)).join(', ');
const menuLinks = (page) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((a) => ({ href: a.href, tekst: window.__wkNaam(a) })), MENU.map((m) => `${m} a[href]`).join(', '));

// Een ingeklapt menu toont alleen pictogrammen. Zonder naam weet de tool niet wat een knop doet, dus klapt ze het menu eerst open.
const UITKLAP = /^(menu|menu_open|keyboard_tab|keyboard_capslock|keyboard_double_arrow_right|chevron_right|double_arrow|last_page|first_page)$/;
async function klapMenuOpen(page) {
  const zonderNaam = () => page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().width && !window.__wkNaam(e)).length, KNOP).catch(() => 0);
  const voor = await zonderNaam(); if (voor < 3) return;
  const knoppen = page.locator(KNOP).filter({ visible: true });
  for (let i = Math.min(await knoppen.count(), 80) - 1; i >= 0; i--) {
    const el = knoppen.nth(i);
    const uitklap = await el.evaluate((e, bron) => new RegExp(bron).test(e.textContent.trim()) && !e.closest('header, [role=toolbar], [class*="toolbar" i]'), UITKLAP.source).catch(() => false);
    if (!uitklap) continue;
    await el.click({ timeout: 3000 }).catch(() => {}); await sleep(1000);
    if (await zonderNaam() < voor) return;
  }
}

async function zoekSchermen(page, startUrl, max, nietGeopend = new Set()) {
  const origin = new URL(startUrl).origin; const gevonden = new Map();
  const plus = (href, tekst) => {
    let u; try { u = new URL(href, startUrl); } catch { return; }
    // Bij adressen als /#/kaart zit het scherm achter het hekje; een gewoon anker (#top) is geen apart scherm.
    if (!/^#!?\//.test(u.hash)) u.hash = '';
    if (u.origin !== origin || !magMenuKlik(`${tekst} ${u.pathname}${u.hash}`) || gevonden.size >= max || gevonden.has(u.href)) return;
    gevonden.set(u.href, schoon(tekst));
  };
  plus(page.url(), 'Startscherm');
  await klapMenuOpen(page);
  for (const l of await menuLinks(page)) plus(l.href, l.tekst);
  // Menuknoppen zonder link: aanklikken en kijken of er een ander scherm of een submenu opengaat.
  const start = page.url(); const gedaan = new Set();
  for (let i = 0; i < 80; i++) {
    const el = page.locator(KNOP).filter({ visible: true }).nth(i);
    if (!(await el.count())) break;
    const info = await el.evaluate((e) => ({ tekst: window.__wkNaam(e),
      balk: !!e.closest('header, [role=toolbar], [class*="toolbar" i], table, form'), link: !!e.closest('a[href]') || !!e.querySelector('a[href]') })).catch(() => null);
    if (!info || !info.tekst || info.balk || info.link || gedaan.has(info.tekst)) continue;
    if (!magMenuKlik(info.tekst)) { nietGeopend.add(schoon(info.tekst)); continue; }
    gedaan.add(info.tekst);
    try { await el.click({ timeout: 3000 }); } catch { continue; }
    // Een scherm dat voor het eerst opent, laadt soms eerst een stuk code. Te kort wachten geeft het de naam van de volgende knop.
    await page.waitForURL((u) => u.href !== start, { timeout: 3000 }).catch(() => {}); await sleep(500);
    if (page.url() !== start) plus(page.url(), info.tekst);
    for (const l of await menuLinks(page).catch(() => [])) plus(l.href, l.tekst);
    // Terug naar het begin. Elk item wordt op naam onthouden, dus het zoeken gaat ook door als dat niet lukt.
    if (page.url() !== start) { await page.goBack({ timeout: 10000 }).catch(() => {}); await page.waitForURL(start, { timeout: 3000 }).catch(() => {}); await sleep(500); }
    else await page.keyboard.press('Escape').catch(() => {});
  }
  return [...gevonden].map(([url, naam]) => ({ url, naam: naam || new URL(url).pathname }));
}

async function portaalScan(url, o = {}) {
  const start = new URL(url); const origin = start.origin; const dom = hoofddomein(start.hostname);
  const eigen = (u) => { try { return hoofddomein(new URL(u).hostname) === dom; } catch { return false; } };
  const max = o.maxPages || 50; const delay = o.vertraging ?? 1000;
  const browser = await chromium.launch({ headless: !!o.headless });
  try {
    // Certificaatfouten worden hier niet genegeerd: de keurder typt in dit venster een echt wachtwoord.
    const proef = await browser.newPage(); const ua = await proef.evaluate(() => navigator.userAgent); await proef.close();
    const userAgent = `${ua.replace('HeadlessChrome', 'Chrome')} Websitekeuring-demo/0.1 (+toestemming eigenaar)`;
    // Zonder service workers: verzoeken daarvan zouden aan de bewaking ontsnappen.
    const ctx = await browser.newContext({ userAgent, viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    await ctx.addInitScript(NAAM_JS); await ctx.addInitScript(D.WS_JS);
    const page = await ctx.newPage();
    let bewaking = false; let rec = null; let lezen = []; let gezien = new Set(); let versie = null; const geblokkeerd = new Map();
    // Pakket C. fout: bootst een serverfout na in de browser. afmeldModus: alleen op het einde, laat het afmeldverzoek door.
    // leesAdres en oud blijven in het geheugen: de echte adressen en de sessie komen nooit in een bestand.
    const diep = o.diep !== false; let fout = null; let afmeldModus = false; let eerderGeblokkeerd = new Set(); const bijAfmelden = new Set(); const leesAdres = new Map(); let oud = null; let oudOp = 0; const geoserver = new Set();
    await ctx.route('**/*', (route) => {
      if (!bewaking) return route.continue();
      const q = route.request(); const v = (afmeldModus ? magVerzoekAfmelden : magVerzoekPortaal)({ method: q.method(), url: q.url(), postData: q.postData() || '' });
      if (v.ok) return fout && fout(q) ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }) : route.continue();
      const k = `${q.method()} ${schoonAdres(q.url(), origin)}`; geblokkeerd.set(k, (geblokkeerd.get(k) || 0) + 1);
      if (rec && eigen(q.url())) rec.geblokkeerd.push(k);
      // Tijdens het afmelden: een verzoek dat de portal nog niet eerder stuurde, kan bij het afmelden horen. Dan is de uitkomst niet te beoordelen.
      if (afmeldModus && eigen(q.url()) && !eerderGeblokkeerd.has(k)) bijAfmelden.add(k);
      return route.abort('blockedbyclient');
    });
    // Live verbinding (WebSocket): opent ze, en komen er gegevens binnen? De snelheid van een echt alarm meten we niet (vraagt een testtoestel).
    const ws = { geopend: 0, ontvangen: 0, host: null };
    page.on('websocket', (w) => { ws.geopend++; try { ws.host = new URL(w.url()).host; } catch { /* geen */ } w.on('framereceived', () => { ws.ontvangen++; }); });
    page.on('dialog', (d) => (afmeldModus ? d.accept() : d.dismiss()).catch(() => {})); // nooit een "bent u zeker?" bevestigen, behalve bij het afmelden op het einde
    // Bij elke fout ook de plaats in de code en het moment (ms sinds het openen van het scherm): daarmee kan een ontwikkelaar ze terugvinden.
    page.on('console', (m) => { if (!rec || m.type() !== 'error') return; const t = schoon(m.text()); rec.consoleErrors.push(t);
      const l = m.location(); if (!/Failed to load resource/.test(t) && l?.url) rec.foutDetails.push({ tekst: t, plaats: [`(${schoonAdres(l.url, origin)}:${l.lineNumber}:${l.columnNumber})`], t: Date.now() - rec.t0 }); });
    page.on('pageerror', (e) => { if (!rec) return; const t = /^\W*\w{0,3}\W*$/.test(e.message) ? ZONDER_TEKST : schoon(e.message);
      rec.pageErrors.push(t); rec.foutDetails.push({ tekst: t, plaats: stackPlaats(e.stack, origin), t: Date.now() - rec.t0 }); });
    page.on('request', (q) => {
      if (/\/geoserver\//i.test(q.url())) { try { geoserver.add(new URL(q.url()).host); } catch { /* geen */ } }
      if (!rec) return;
      if (start.protocol === 'https:' && q.url().startsWith('http://')) rec.mixedContent.push(schoonAdres(q.url(), origin));
      if (!eigen(q.url()) && ['xhr', 'fetch', 'script'].includes(q.resourceType()) && rec.externeApi.length < 20) {
        try { const e = apiLog.externCall(q.url(), start.hostname); if (e && (q.resourceType() !== 'script' || e.sleutels.length)) rec.externeApi.push({ ...e, pad: schoonAdres(new URL(q.url()).pathname, origin) }); } catch { /* geen */ }
      }
    });
    page.on('response', (r) => {
      const q = r.request(); if (!rec || (q.isNavigationRequest() && q.frame() === page.mainFrame())) return;
      const huidig = rec; const type = q.resourceType(); const ct = r.headers()['content-type'] || '';
      const data = ['xhr', 'fetch'].includes(type);
      if (r.status() >= 400) { huidig.failedResources.push({ url: schoonUrl(r.url()), status: r.status(), type });
        if (data && eigen(r.url())) huidig.apiFouten.push({ adres: schoonAdres(r.url(), origin), status: r.status(), methode: q.method(), t: Date.now() - huidig.t0 }); }
      // Elk adres één keer per scherm. Zonder dat vullen de opstartvragen, die op elk scherm terugkomen, de lijst en vallen de eigen adressen van het scherm weg.
      const sleutel = `${q.method()} ${schoonAdres(r.url(), origin)}`;
      // Voor de actieve controles op het einde: de leesvragen die de portal zelf stuurde, en de recentste leesvraag met sessie.
      if (data && eigen(r.url()) && q.method() === 'GET' && r.status() >= 200 && r.status() < 300 && !VERTALING.test(new URL(r.url()).pathname)) {
        if (!leesAdres.has(sleutel) && leesAdres.size < 150) leesAdres.set(sleutel, r.url());
        if (/json/.test(ct) && !D.AANMELD_ADRES.test(r.url()) && Date.now() - oudOp > 20000 && (!oud || r.url().startsWith(origin) || !oud.url.startsWith(origin))) { oudOp = Date.now(); const u = r.url();
          q.allHeaders().then((hh) => { const kop = Object.fromEntries(Object.entries(hh).filter(([k]) => !/^(:|host$|content-length$|connection$|accept-encoding$)/i.test(k))); if (kop.authorization || kop.cookie || Object.keys(kop).some((k) => /sess|token|auth/i.test(k))) oud = { url: u, adres: schoonAdres(u, origin), headers: kop }; }).catch(() => {}); }
      }
      if (data && eigen(r.url()) && !gezien.has(sleutel) && gezien.size < 200 && !/javascript|html|css/.test(ct)) { gezien.add(sleutel); lezen.push(r.body().then((b) => {
        if (b.length > 2e6) return;
        if (r.url().startsWith(origin) && b.length < 50000) versie = versie || leesVersie(b.toString('utf8'));
        const s = apiLog.summarize({ url: r.url(), method: q.method(), status: r.status(), headers: r.headers(), body: b.toString('utf8'), page: huidig.url, origin });
        // Velden die naar een wachtwoord, pincode of sleutel klinken: alleen de veldnaam en of de waarde afgeschermd is.
        let geheim = []; if (diep && !s.geenJson && b.length < 2e6 && !VERTALING.test(new URL(r.url()).pathname)) { try { geheim = D.geheimen(JSON.parse(b.toString('utf8')), r.url()); } catch { /* geen JSON */ } }
        // Achter een login horen persoonsvelden thuis: geen melding. Links en sleutels die op een naam lijken, niet bewaren.
        huidig.api.push({ ...s, adres: schoonAdres(r.url(), origin), pagina: huidig.url, gevoelig: [], links: [], velden: (s.velden || []).filter((v) => /^[A-Za-z_][A-Za-z_-]{0,40}$/.test(v)), ...(geheim.length ? { geheim } : {}) });
      }).catch(() => {})); }
    });
    // Duur en grootte van elke gegevensvraag: daarmee is "traag" aan te wijzen.
    page.on('requestfinished', (q) => { const huidig = rec; if (!huidig || !['xhr', 'fetch'].includes(q.resourceType()) || !eigen(q.url())) return;
      const ms = Math.round(q.timing().responseEnd); if (!(ms > 0)) return;
      lezen.push(q.sizes().then((g) => huidig.apiTijden.push({ adres: schoonAdres(q.url(), origin), methode: q.method(), ms, bytes: g.responseBodySize })).catch(() => {})); });
    page.on('requestfailed', (q) => { const f = q.failure()?.errorText || '';
      if (rec && EIGEN_NETWERK.test(f)) { const h = new URL(q.url()).host; if (!rec.eigenNetwerk.includes(h)) rec.eigenNetwerk.push(h); return; }
      if (rec && !/ERR_ABORTED|BLOCKED_BY_CLIENT/.test(f)) rec.failedResources.push({ url: schoonUrl(q.url()), status: 0, type: q.resourceType(), error: f }); });

    // Aanmelden: de bewaking staat dan uit, want aanmelden verstuurt gegevens. De tool doet in die tijd niets.
    const aanmelden = async (tekst) => {
      bewaking = false; rec = null;
      try {
        if (o.aanmelden) await o.aanmelden(page);
        else for (;;) {
          console.log(`\n   ${tekst}\n   Meld je aan in het browservenster (de tool leest je wachtwoord niet). Wacht tot je het eerste scherm ziet.`);
          const a = await V.vraag('   Druk daarna hier op Enter (of typ s om te stoppen): ');
          if (a === null || /^s/i.test(a)) return false;
          if (page.isClosed()) throw new Error('het browservenster is gesloten');
          if (!(await opLogin(page))) break;
          console.log('   Het aanmeldscherm staat er nog.');
        }
        return !(await opLogin(page));
      } finally { bewaking = true; }
    };
    const eerste = await page.goto(url, { waitUntil: 'load', timeout: 45000 });
    if (!(await aanmelden('Aanmelden op de portal'))) return null;
    if (new URL(page.url()).origin !== origin) await page.goto(url, { waitUntil: 'load', timeout: 45000 });
    await wachtKlaar(page);

    console.log('   Schermen zoeken in het menu');
    const nietGeopend = new Set(); let schermen = await zoekSchermen(page, url, max, nietGeopend);
    if (nietGeopend.size) console.log(`   Niet geopend uit voorzichtigheid: ${[...nietGeopend].join(', ')}`);
    if (o.interactief) {
      const toon = () => schermen.forEach((s, i) => console.log(`${String(i + 1).padStart(5)}  ${s.naam.padEnd(34)} ${schoonAdres(s.url, origin)}`));
      toon();
      console.log('\n   Mist er een scherm? Open het in het browservenster en typ + (opslaan of verzenden is geblokkeerd).');
      for (;;) {
        const a = await V.vraag('   Enter = starten, + = huidig scherm toevoegen, nummers (bv. 2 5) = weglaten, s = stoppen: ');
        if (a === null || a === '') break;
        if (/^s/i.test(a)) return null;
        if (a === '+') {
          const u = page.url();
          if (new URL(u).origin !== origin) console.log('   Dat scherm staat op een ander adres dan de portal.');
          else if (!schermen.some((s) => s.url === u)) schermen.push({ url: u, naam: schoon(await page.title()) || 'Toegevoegd scherm' });
        } else { const weg = new Set((a.match(/\d+/g) || []).map((n) => Number(n) - 1)); schermen = schermen.filter((_, i) => !weg.has(i)); }
        toon();
      }
    }
    if (!schermen.length) throw new Error('geen schermen om na te kijken');

    // Elk scherm openen. Verliest de portal de aanmelding bij herladen, dan daarna binnen de app van scherm wisselen.
    const pages = []; let headers = eerste ? await eerste.allHeaders().catch(() => ({})) : {}; let blijftAangemeld = null; let inApp = false; let opnieuw = 0; let afgebroken = null;
    const naar = async (doel) => {
      if (inApp) { await page.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, doel); return 200; }
      const hier = new URL(page.url()); const daar = new URL(doel); // alleen het deel na # verschilt: dan herlaadt de browser niet vanzelf
      if (daar.hash && hier.href.split('#')[0] === daar.href.split('#')[0]) await page.evaluate((u) => { location.href = u; }, doel).then(() => page.reload({ waitUntil: 'load', timeout: 45000 }));
      else { const r = await page.goto(doel, { waitUntil: 'load', timeout: 45000 }); if (r) { if (!pages.length) headers = await r.allHeaders(); return r.status(); } }
      return 200;
    };
    // Een scherm afwerken: per adres de traagste oproep (de tien traagste bewaren), en fouten die de tool zelf veroorzaakte weglaten.
    const afwerken = (r) => {
      delete r.t0;
      const traagst = new Map(); for (const a of r.apiTijden) { const k = `${a.methode} ${a.adres}`; if (!traagst.has(k) || traagst.get(k).ms < a.ms) traagst.set(k, a); }
      r.apiTijden = [...traagst.values()].sort((a, b) => b.ms - a.ms).slice(0, 10);
      if (r.eigenNetwerk.length) { const vals = (t) => EIGEN_NETWERK.test(t) || r.eigenNetwerk.some((h) => t.includes(h)); r.consoleErrors = r.consoleErrors.filter((t) => !vals(t)); r.pageErrors = r.pageErrors.filter((t) => !vals(t)); r.foutDetails = r.foutDetails.filter((d) => !vals(d.tekst)); }
      // Scherm waar de tool zelf een verzoek tegenhield: fouten kunnen daarvan komen en zijn dus geen bevinding.
      if (r.geblokkeerd.length) { r.foutenDoorBewaking = r.consoleErrors.length + r.pageErrors.length + (r.scherm ? 1 : 0); r.scriptOnzeker = r.pageErrors.length + r.consoleErrors.filter((t) => !/Failed to load resource/.test(t)).length; r.consoleErrors = []; r.pageErrors = []; r.foutDetails = []; if (r.scherm) { r.schermOnzeker = r.scherm; delete r.scherm; } }
    };
    // Een tabblad of detailscherm binnen een scherm: klikken, wachten, en noteren wat er fout loopt. Gaat er niets open, dan telt het niet.
    const onder = []; const maxOnder = o.maxOnder ?? 60; let wsTegengehouden = 0;
    const onderScherm = async (ouder, soort, naam, klik, kader) => {
      const voor = await page.evaluate(STAND_JS).catch(() => null); if (!voor) return null;
      rec = nieuweRec(`${ouder.url}#${soort}`); lezen = []; gezien = new Set(); const r = rec; let mis = false;
      await D.klikModus(page, true);
      try { await klik(); } catch { mis = true; }
      await wachtKlaar(page, 6000); await sleep(500);
      const tegen = (await D.klikModus(page, false)) - wsTegengehouden; wsTegengehouden += Math.max(0, tegen);
      const na = await page.evaluate(STAND_JS).catch(() => null);
      await Promise.all(lezen); rec = null;
      if (mis || !na || (await opLogin(page)) || (na.url === voor.url && na.dialogen <= voor.dialogen && na.vorm === voor.vorm)) return null;
      if (tegen > 0) r.geblokkeerd.push(`bericht over de live verbinding (${tegen}x)`);
      const m = na.woorden < 60 && na.tekst.match(FOUTTEKST); if (m) r.scherm = `toont een foutmelding ("${m[0]}")`;
      Object.assign(r, { naam, sub: soort.startsWith('tab') ? 'tabblad' : 'detail', ouder: ouder.naam, status: 200, loadMs: 0, title: '', words: na.woorden, finalUrl: origin + schoonAdres(page.url(), origin) });
      afwerken(r);
      r.axe = await D.axeScan(page, na.dialogen > voor.dialogen ? '[role=dialog], mat-dialog-container, .modal.show' : kader);
      if (na.dialogen > voor.dialogen) await page.keyboard.press('Escape').catch(() => {});
      return r;
    };
    for (const s of schermen) {
      const weergave = origin + schoonAdres(s.url, origin) + new URL(s.url).hash.replace(/[^#!/a-z-]/gi, '');
      for (let poging = 0; poging < 2; poging++) {
        rec = nieuweRec(weergave); lezen = []; gezien = new Set(); const t0 = Date.now();
        try { rec.status = await naar(s.url); rec.loadMs = Date.now() - t0; } catch (e) { rec.loadMs = Date.now() - t0; rec.error = schoon(e.message.split('\n')[0]); }
        await wachtKlaar(page); await sleep(inApp ? 1500 : Math.min(Math.max(delay, 300), 1000)); // binnen de app is er geen laadmoment om op te wachten
        if (!(await opLogin(page))) { if (blijftAangemeld === null && !inApp) blijftAangemeld = true; break; }
        rec.login = true;
        if (blijftAangemeld === null) { blijftAangemeld = false; inApp = true; }
        if (poging || opnieuw >= 3 || (!o.interactief && !o.aanmelden)) break;
        opnieuw++;
        if (!(await aanmelden(blijftAangemeld ? 'De sessie is verlopen: meld je opnieuw aan' : 'De portal vraagt na herladen om opnieuw aan te melden'))) { afgebroken = 'de sessie verliep en er werd niet opnieuw aangemeld'; break; }
      }
      const r = rec;
      if (afgebroken) break;
      // Eén trage meting kan toeval zijn: het scherm nog twee keer openen en de middelste van de drie nemen.
      if (!inApp && !r.login && !r.error && r.loadMs > TRAAG_MS) {
        await Promise.all(lezen); const eerste = lezen; r.metingen = [r.loadMs];
        for (let i = 0; i < 2; i++) { rec = null; await sleep(delay); const t1 = Date.now(); try { await naar(s.url); r.metingen.push(Date.now() - t1); } catch { break; } await wachtKlaar(page); if (await opLogin(page)) break; }
        if (r.metingen.length === 3) r.loadMs = middelste(r.metingen); lezen = eerste;
      }
      if (!r.login && !r.error) {
        const info = await page.evaluate(() => {
          const zicht = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
          const naam = (e) => window.__wkNaam(e);
          const veld = [...document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea')].filter(zicht);
          const zonderNaam = [...document.querySelectorAll('button, [role=button]')].filter((e) => zicht(e) && !naam(e));
          // Welke knoppen: het pictogram en de plaats in de opmaak (soort element en klassen uit de code, geen tekst uit het scherm).
          const stuk = (x) => x.tagName.toLowerCase() + [...x.classList].filter((c) => !/\d{2,}|^ng-|^cdk-/.test(c)).slice(0, 2).map((c) => '.' + c).join('');
          const groep = new Map();
          for (const e of zonderNaam) { const p = (e.querySelector('mat-icon, [class*="material-icons"], [class*="material-symbols"]')?.textContent || e.querySelector('svg use')?.getAttribute('href') || e.querySelector('i[class], svg[class]')?.getAttribute('class') || '').trim();
            const pictogram = /^[\w\-#. ]{1,40}$/.test(p) ? p : ''; const plek = [e.parentElement, e].filter(Boolean).map(stuk).join(' > ');
            const k = pictogram + '|' + plek; groep.set(k, { pictogram, plek, aantal: (groep.get(k)?.aantal || 0) + 1 }); }
          return { knoppenVoorbeelden: [...groep.values()].sort((a, b) => b.aantal - a.aantal).slice(0, 6), titel: document.title, tekst: document.body.innerText.trim().slice(0, 3000), woorden: document.body.innerText.trim().split(/\s+/).filter(Boolean).length,
            beeld: !!document.querySelector('canvas, svg, video, iframe'), taal: document.documentElement.lang || '',
            images: [...document.querySelectorAll('img')].map((i) => ({ broken: i.complete && i.naturalWidth === 0 && !!i.src })),
            forms: [...document.querySelectorAll('form')].map((f, index) => ({ index, action: f.getAttribute('action') || '', method: f.method, methodAttr: f.getAttribute('method'), fields: [...f.elements].filter((e) => e.type && !['hidden', 'submit', 'button', 'fieldset'].includes(e.type)).map((e) => ({ tag: e.tagName.toLowerCase(), type: e.type, name: '' })) })),
            knoppenZonderNaam: zonderNaam.length,
            veldenZonderNaam: veld.filter((e) => !e.labels?.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.title && !e.placeholder).length,
            // Alleen de naam van de opslagplaats, nooit de waarde.
            tokens: ['localStorage', 'sessionStorage'].flatMap((s) => { try { return Object.keys(window[s]).filter((k) => /eyJ[\w-]{10,}\.[\w-]{10,}\./.test(window[s].getItem(k) || '')).map((k) => [s, k]); } catch { return []; } }) };
        }).catch((e) => ({ fout: e.message }));
        if (info.fout) r.error = schoon(info.fout.split('\n')[0]);
        else {
          Object.assign(r, { title: schoon(info.titel), images: info.images, forms: info.forms, words: info.woorden, taal: info.taal, knoppenZonderNaam: info.knoppenZonderNaam, knoppenVoorbeelden: info.knoppenVoorbeelden, veldenZonderNaam: info.veldenZonderNaam,
            tokens: info.tokens.map(([s, k]) => `${s} (${/[\d@.]/.test(k) ? 'sleutel met een code' : k.slice(0, 40)})`) });
          const m = info.woorden < 60 && info.tekst.match(FOUTTEKST);
          if (m) r.scherm = `toont een foutmelding ("${m[0]}")`; else if (info.woorden < 3 && !info.beeld) r.scherm = 'blijft leeg';
        }
        r.finalUrl = origin + schoonAdres(page.url(), origin);
      }
      await Promise.all(lezen); rec = null;
      r.naam = s.naam; afwerken(r);
      pages.push(r);
      console.log(`   [${pages.length}/${schermen.length}] ${r.login ? 'aanmeldscherm' : r.error ? 'fout' : r.status} ${r.loadMs}ms ${s.naam}${r.apiFouten.length ? ` (${r.apiFouten.length} mislukte verzoeken)` : ''}${r.scherm ? ` (${r.scherm})` : ''}`);
      if (diep && !r.login && !r.error) {
        // Toegankelijkheid: axe-core op elk scherm, en op de eerste drie schermen een ronde met de Tab-toets.
        r.axe = await D.axeScan(page);
        if (pages.filter((x) => x.focus).length < 3) r.focus = await D.focusRonde(page);
        // Tabbladen en de eerste rij van een tabel: alleen openen. Opslaan blijft geblokkeerd, ook over de live verbinding.
        if (onder.length < maxOnder) {
          const tabs = (await page.evaluate(() => [...document.querySelectorAll('[role=tab]')].map((e, i) => ({ i, naam: window.__wkNaam(e), weg: e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-disabled') === 'true' || e.disabled || !e.getBoundingClientRect().width || !!e.closest('[role=dialog]') }))).catch(() => []))
            .filter((t) => !t.weg && t.naam && magMenuKlik(t.naam)).slice(0, 5);
          let open = 0;
          for (const [n, t] of tabs.entries()) { const x = await onderScherm(r, `tab-${n + 1}`, `${s.naam} › tabblad ${schoon(t.naam)}`, () => page.locator('[role=tab]').nth(t.i).click({ timeout: 3000 }), '[role=tabpanel]:not([hidden])'); if (x) { onder.push(x); open++; } }
          if (open) { try { await naar(s.url); await wachtKlaar(page); } catch { /* het volgende scherm laadt opnieuw */ } }
          const doel = await page.evaluate(RIJ_JS).catch(() => null);
          if (doel && (!doel.pad || magMenuKlik(doel.pad))) { const x = await onderScherm(r, 'rij', `${s.naam} › eerste rij`, () => page.mouse.click(doel.x, doel.y), null); if (x) onder.push(x); }
        }
      }
      await sleep(delay);
    }
    if (!pages.length) throw new Error(afgebroken || 'geen enkel scherm nagekeken');
    pages[0].headers = headers;
    if (onder.length) { console.log(`   ${onder.length} ${onder.length === 1 ? 'tabblad of detailscherm' : 'tabbladen en detailschermen'} geopend`); try { await naar(schermen[0].url); await wachtKlaar(page); } catch { /* het wisselen hieronder meet dan niets */ } }

    // Wisselen binnen de portal: een gebruiker herlaadt niet, hij klikt door. Elk scherm nog eens openen zonder herladen en de tijd meten.
    if (!afgebroken && !inApp && pages.length > 1) {
      console.log('   Wisselen tussen schermen meten');
      const goed = schermen.map((s, i) => [s, pages[i]]).filter(([, r]) => r && !r.login && !r.error);
      let teLang = 0;
      for (const [s, r] of goed) {
        if (page.url() === s.url) continue; // er staat al: niets om naartoe te wisselen
        const t1 = Date.now();
        try { r.wisselMs = await meetWissel(page, s.url); } catch { break; }
        if (await opLogin(page)) { delete r.wisselMs; break; }
        // Blijft er telkens een verzoek openstaan (bv. een portal die gegevens ophaalt via een verbinding die open blijft), dan valt er niets te meten: stoppen.
        if (r.wisselMs === null && Date.now() - t1 > 9000) { if (++teLang >= 2) break; } else teLang = 0;
        await sleep(Math.min(delay, 500));
      }
    }

    // Pakket C, alleen kijken: welke software de portal zelf toont, waar de aanmelding bewaard wordt, en wat de gebruiker ziet bij een storing.
    const D2 = { software: [], geoserver: [], sessie: null, storing: null, onder: { geopend: onder.length, tabbladen: onder.filter((x) => x.sub === 'tabblad').length, details: onder.filter((x) => x.sub === 'detail').length, wsTegengehouden }, actief: { stand: 'niet gevraagd' } };
    if (diep && !afgebroken) {
      D2.software = await D.leesSoftware(page); D2.geoserver = [...geoserver];
      const tokens = await D.sessieInfo(page);
      const kop = oud?.headers?.authorization ? D.tokenInfo(oud.headers.authorization, Date.now() / 1000) : null;
      if (kop && !tokens.length) tokens.push({ ...kop, opslag: 'geheugen', sleutel: 'kop Authorization', soort: 'toegangstoken' });
      D2.sessie = { tokens, viaKop: !!oud?.headers?.authorization, viaCookie: !!oud?.headers?.cookie };
      const goed = schermen.map((x, i) => ({ ...x, r: pages[i] })).filter((x) => x.r && !x.r.login && !x.r.error && !x.r.geblokkeerd.length).sort((a, b) => b.r.api.length - a.r.api.length);
      if (goed.length) {
        console.log('   Storing nabootsen in de browser (serverfout, geen netwerk, live verbinding weg)');
        const wissel = (u) => page.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u);
        D2.storing = await D.storing(page, ctx, goed, { origin, eigen, wissel, zetFout: (f) => { fout = f; }, opLogin: () => opLogin(page), ws });
        // Terug naar het eerste scherm, zodat een foutmelding van de proef niet blijft staan.
        if (!D2.storing.sessieKwijt) { try { await naar(schermen[0].url); await wachtKlaar(page); } catch { /* geen */ } }
      }
    }
    pages.push(...onder);

    // Smal scherm (gsm of tablet): past het startscherm in de breedte?
    let smal = null;
    if (!afgebroken && !D2.storing?.sessieKwijt) { await page.setViewportSize({ width: 390, height: 844 }); await sleep(1200);
      smal = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth).catch(() => null); await page.setViewportSize({ width: 1440, height: 900 }); }

    const cookies = (await ctx.cookies()).filter((c) => eigen(`https://${c.domain.replace(/^\./, '')}`)).map((c) => ({ name: /\d{4,}/.test(c.name) ? c.name.replace(/\d{4,}/g, '…') : c.name, domain: c.domain, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite, sessie: c.expires === -1,
      ...(c.expires > 0 ? { dagen: Math.max(0, Math.round((c.expires - Date.now() / 1000) / 86400)) } : {}) }));

    // Zonder aanmelding: toont een los venster zonder cookies het aanmeldscherm?
    const zonder = []; const anon = await browser.newContext({ userAgent, serviceWorkers: 'block' });
    await anon.route('**/*', (route) => (magVerzoekPortaal({ method: route.request().method(), url: route.request().url(), postData: route.request().postData() || '' }).ok ? route.continue() : route.abort('blockedbyclient')));
    for (const s of schermen.slice(0, 5)) {
      const p = await anon.newPage(); let gegevens = 0;
      const wacht = []; p.on('response', (r) => { if (['xhr', 'fetch'].includes(r.request().resourceType()) && eigen(r.url()) && !VERTALING.test(new URL(r.url()).pathname) && r.ok() && /json/.test(r.headers()['content-type'] || '')) wacht.push(r.body().then((b) => { const a = apiLog.analyseJson(JSON.parse(b.toString('utf8')), origin); if (a.gevoelig.length) gegevens++; }).catch(() => {})); });
      try { const r = await p.goto(s.url, { waitUntil: 'load', timeout: 45000 }); await p.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {}); await sleep(500); await Promise.all(wacht);
        const dicht = [401, 403].includes(r?.status()) || new URL(p.url()).origin !== origin || await opLogin(p);
        zonder.push({ naam: s.naam, url: origin + schoonAdres(s.url, origin), uitkomst: gegevens ? 'gegevens' : dicht ? 'dicht' : 'onduidelijk' });
      } catch (e) { zonder.push({ naam: s.naam, uitkomst: 'onduidelijk', fout: e.message.split('\n')[0] }); }
      await p.close(); await sleep(delay);
    }
    await anon.close();

    // Pakket C, actief: leesvragen zonder sessie, één leesvraag met een vreemde herkomst, en afmelden. Alleen als de keurder het aanzet,
    // en alleen op hosts die als testomgeving bevestigd zijn. Altijd GET, elk adres één keer, in een laag tempo.
    if (diep && !afgebroken) {
      let aan = o.actief; const hosts = [...new Set([...leesAdres.values()].map((u) => new URL(u).host))]; const eigenHost = start.host;
      if (aan === undefined && o.interactief) {
        console.log(`\n   Actieve controles (pakket C). Tot nu toe keek de tool alleen. Deze drie controles sturen leesvragen (GET) die de portal zelf niet zou sturen:\n     - ${leesAdres.size} API-adressen één keer opvragen zonder aanmelding, één per seconde\n     - per dienst één leesvraag met een vreemde herkomst (CORS)\n     - op het einde afmelden en één leesvraag herhalen met de oude sessie; werkt die nog, dan na 5 minuten nog één keer\n   Doe dit alleen op een testomgeving en met toestemming van de eigenaar. Verwittig de eigenaar vooraf: een firewall kan erop reageren.`);
        aan = await V.jaNee('   Deze actieve controles uitvoeren?', false);
      }
      if (!aan) D2.actief = { stand: aan === false ? 'niet gekozen' : 'niet gevraagd' };
      else {
        // Welke hosts? De host van de portal zelf, en elke andere host alleen als de keurder bevestigt dat het een testomgeving is.
        let toe = o.actiefHosts === 'alle' ? hosts : Array.isArray(o.actiefHosts) ? hosts.filter((x) => x === eigenHost || o.actiefHosts.includes(x)) : null;
        if (!toe) { toe = hosts.filter((x) => x === eigenHost);
          if (o.interactief) for (const x of hosts.filter((y) => y !== eigenHost)) if (await V.jaNee(`   Is ${x} een testomgeving waarvoor je toestemming hebt?`, false)) toe.push(x); }
        const lijst = [...leesAdres].map(([k, u]) => ({ adres: k.replace(/^GET /, ''), url: u })).filter((a) => toe.includes(new URL(a.url).host));
        const tempo = o.actiefTempo ?? 1000;
        const los = await require('playwright').request.newContext({ userAgent });
        try {
          console.log(`   API's zonder aanmelding: ${Math.min(lijst.length, 60)} leesvragen op ${toe.join(', ') || 'geen host'}`);
          const zonderApi = await D.zonderSessie(los, lijst, { origin, tempo });
          const perHost = new Map(); for (const a of lijst) { const hst = new URL(a.url).host; if (!perHost.has(hst)) perHost.set(hst, a); }
          const cors = await D.herkomst(los, perHost, { tempo });
          // Afmelden komt helemaal laatst: daarna is de sessie weg.
          let af = { stand: 'niet uitgevoerd' };
          if (!oud || !toe.includes(new URL(oud.url).host)) af = { stand: 'geen leesvraag met sessie gezien' };
          else if (await opLogin(page)) af = { stand: 'de sessie was al weg' };
          else { console.log('   Afmelden en nagaan of de oude sessie nog werkt'); afmeldModus = true; rec = null; eerderGeblokkeerd = new Set(geblokkeerd.keys());
            af = await D.afmelden(page, { request: los, oud, opLogin: () => opLogin(page), schermUrl: schermen[0].url, wacht: o.afmeldWacht, tegengehouden: () => [...bijAfmelden],
              zelf: async () => (o.afmelden ? o.afmelden(page) : o.interactief ? !/^o/i.test((await V.vraag('   De tool vond geen afmeldknop. Klik zelf op afmelden in het browservenster en druk daarna op Enter (of typ o om over te slaan): ')) || '') : false) });
            afmeldModus = false; }
          D2.actief = { stand: 'uitgevoerd', hosts: toe, nietBevestigd: hosts.filter((x) => !toe.includes(x)), zonder: zonderApi, herkomst: cors, afmelden: af };
        } finally { await los.dispose(); oud = null; }
      }
    }
    return { startUrl: url, origin, scannedAt: new Date().toISOString(), modus: 'portaal', maxPages: max, robotsDisallow: [], sitemapCount: 0, sitemaps: null, steekproef: {}, platform: null, taskPages: [], pages,
      linkChecks: [], externeLinks: { links: [] }, truncated: false, queued: 0, cookies, wettelijk: null,
      portaal: { schermen: schermen.length, blijftAangemeld, smal, zonder, afgebroken, versie, websocket: ws, diep: diep ? D2 : null, nietGeopend: [...nietGeopend], geblokkeerd: [...geblokkeerd].map(([k, n]) => `${k}${n > 1 ? ` (${n}x)` : ''}`) } };
  } finally { await browser.close(); }
}

// Testcases en uitkomsten in dezelfde vorm als de Playwright-tests van de gewone keuring.
function portaalTests(scan) {
  const p = scan.portaal; const cases = []; const tests = [];
  const add = (sleutel, prioriteit, titel, goed, impact, waarom, uitkomst, steps = []) => {
    const id = `TC${String(cases.length + 1).padStart(2, '0')}`;
    cases.push({ id, type: 'portaal', sleutel: `portaal|${sleutel}`, prioriteit, pagina: scan.pages[0].url, titel, goed, impact, waarom, klantreis: true, automatiseerbaar: true, geautomatiseerd: true, data: {} });
    tests.push({ id, title: `${id} ${titel}`, status: uitkomst.fout?.length ? 'failed' : uitkomst.nota ? 'skipped' : 'passed', errors: uitkomst.fout || [], notes: uitkomst.nota ? [uitkomst.nota] : [], steps });
  };
  const slecht = scan.pages.filter((x) => x.login || x.error || x.status >= 400 || x.scherm); const subs = scan.pages.filter((x) => x.sub).length;
  add('schermen', 'hoog', L`Alle schermen uit het menu openen`, L`Alle nagekeken schermen openen`, L`Niet alle schermen van de portal werken. Gebruikers lopen vast op een fout of een leeg scherm.`,
    L`De tool opende ${scan.pages.length - subs} schermen na het aanmelden${subs ? L`, en daarbinnen ${subs} ${subs === 1 ? 'tabblad of detailscherm' : 'tabbladen en detailschermen'}` : ''}.` + L` Geslaagd betekent: elk scherm toont zijn inhoud, zonder aanmeldscherm, foutscherm of foutcode van de server. Scriptfouten staan in de volgende testcase.`, { fout: slecht.map((x) => `${x.naam}: ${x.login ? L`toont het aanmeldscherm` : x.error || x.scherm || `HTTP ${x.status}`}`),
      nota: scan.pages.some((x) => x.schermOnzeker) ? L`Niet te beoordelen: ${scan.pages.filter((x) => x.schermOnzeker).map((x) => x.naam).join(', ')} (de tool hield daar zelf een verzoek tegen).` : null }, scan.pages.map((x) => ({ title: x.naam, ok: !slecht.includes(x) })));
  // Een scherm kan openen en toch een script laten vastlopen: dat is een eigen testcase, anders spreekt "geslaagd" het ticket tegen.
  // De bevinding zelf bestaat al (script|...), dus deze testcase maakt er geen tweede van.
  const metScript = scan.pages.filter((x) => [...(x.pageErrors || []), ...(x.consoleErrors || []).filter((m) => !/Failed to load resource/.test(m))].length);
  // Hield de tool op een scherm zelf een verzoek tegen, dan zijn de scriptfouten daar niet te beoordelen (een oudere scan bewaarde alleen het totaal).
  const nietBeoordeeld = scan.pages.filter((x) => (x.scriptOnzeker ?? x.foutenDoorBewaking) && !metScript.includes(x));
  add('scriptfouten', 'middel', L`Schermen laden zonder scriptfout`, L`Geen scriptfouten op de schermen`, L`Een scherm geeft een niet-opgevangen fout. Een onderdeel van het scherm werkt mogelijk niet.`,
    L`Niet-opgevangen fouten in de browser, genoteerd terwijl elk scherm openging.` + (nietBeoordeeld.length ? L` Niet te beoordelen op ${nietBeoordeeld.length} van de ${scan.pages.length} schermen (${nietBeoordeeld.map((x) => x.naam).join(', ')}): de tool hield daar zelf een verzoek tegen.` : ''), { fout: metScript.map((x) => { const af = nietOpgevangen(x); return af ? L`${x.naam}: de portal vangt een antwoord ${af[0].status} van de server niet op (zie het ticket over dit scherm)` : L`${x.naam}: een script loopt vast (zie het ticket over dit scherm)`; }),
      nota: nietBeoordeeld.length === scan.pages.length ? L`Niet te beoordelen: ${nietBeoordeeld.map((x) => x.naam).join(', ')} (de tool hield daar zelf een verzoek tegen).` : null }, scan.pages.map((x) => ({ title: x.naam, ok: !metScript.includes(x) })));
  cases[cases.length - 1].bevindingElders = true;
  add('aangemeld-blijven', 'middel', L`Gebruiker blijft aangemeld na het herladen van een scherm`, L`Gebruikers blijven aangemeld na herladen`, L`Wie een scherm herlaadt, moet zich opnieuw aanmelden.`,
    L`Een dispatcher die F5 drukt, mag de opvolging niet verliezen.`, p.blijftAangemeld === false ? { fout: [L`Na het herladen verscheen het aanmeldscherm.`] } : p.blijftAangemeld ? {} : { nota: L`Niet gemeten.` });
  const open = p.zonder.filter((x) => x.uitkomst === 'gegevens'); const vaag = p.zonder.filter((x) => x.uitkomst === 'onduidelijk');
  add('zonder-aanmelden', 'hoog', L`Schermen zijn niet te openen zonder aanmelding`, L`Zonder aanmelding is de portal afgeschermd`, L`Een deel van de portal toont gegevens aan wie niet is aangemeld.`,
    L`Geopend in een los venster zonder sessie, via dezelfde adressen als in het menu.`, { fout: open.map((x) => L`${x.naam}: toont gegevens zonder aanmelding`),
      nota: vaag.length ? L`Bij ${vaag.map((x) => x.naam).join(', ')} verscheen geen herkenbaar aanmeldscherm, maar ook geen persoonsgegevens. Kijk dit met de hand na.` : null }, p.zonder.map((x) => ({ title: x.naam, ok: x.uitkomst !== 'gegevens' })));
  add('smal-scherm', 'laag', L`Portal schuift niet zijwaarts op een smal scherm (390 pixels breed)`, L`De portal schuift niet zijwaarts op een smal scherm`, L`Op een gsm of klein scherm valt een deel van de portal buiten beeld.`,
    L`Alleen de breedte gemeten, op het laatst geopende scherm. Of alles bruikbaar blijft, is met de hand te bekijken.`, p.smal === null ? { nota: L`Niet gemeten.` } : p.smal > 10 ? { fout: [L`De inhoud is ${p.smal} pixels breder dan het scherm.`] } : {});
  const ws = p.websocket || { geopend: 0, ontvangen: 0 };
  add('live-verbinding', 'middel', L`Live verbinding (WebSocket) opent en ontvangt gegevens`, L`De live verbinding werkt`,
    L`Een dispatcher krijgt alarmen via een live verbinding. Opent die niet of geeft ze niets door, dan ziet de dispatcher nieuwe meldingen niet.`,
    L`Gemeten terwijl de schermen werden bekeken; de snelheid van een echt alarm is niet getest (dat vraagt een testtoestel).`,
    ws.geopend ? (ws.ontvangen ? {} : { fout: [L`De live verbinding ging open, maar gaf geen gegevens door.`] }) : { nota: L`Geen live verbinding gezien tijdens de keuring.` });
  // Pakket C: storing nabootsen, en (als de keurder de actieve controles aanzette) API's zonder aanmelding en afmelden.
  const diep = D.tests(scan, add);
  // De keuring gaat alleen over de portal zelf, met het ene account van de keurder: geen test met een telefoon of een tweede rol.
  for (const [titel, waarom] of diep.afmelden ? [] : [[L`Na afmelden is de portal niet meer te openen`, L`De tool meldt zich niet af. Klik op afmelden en daarna op de knop Vorige van de browser.`]])
    cases.push({ id: `TC${String(cases.length + 1).padStart(2, '0')}`, type: 'handmatig', sleutel: `hand|${titel}`, prioriteit: 'hoog', pagina: scan.pages[0].url, titel, waarom, automatiseerbaar: false, geautomatiseerd: false, data: {} });
  return { cases, tests };
}

// Bevindingen die alleen bij een portal horen.
function portaalBevindingen(scan) {
  const out = []; const rel = (u) => u.replace(scan.origin, '') || '/'; const originHost = new URL(scan.origin).host;
  const host = (adres) => (adres.startsWith('/') ? originHost : adres.split(/[/?]/)[0]);
  // Een scherm met een scriptfout én een gegevensvraag die de server niet beantwoordt: vermoedelijk één bug.
  // Die vraag hoort dan bij de scriptfout (zie eenBug) en staat hier niet nog eens apart.
  const metScript = new Set(scan.pages.filter((p) => p.pageErrors?.length && p.apiFouten?.length).map((p) => p.naam));
  const fouten = new Map();
  for (const p of scan.pages) for (const f of p.apiFouten) { if (metScript.has(p.naam) && f.status < 500) continue;
    const k = `${f.methode} ${f.adres} (HTTP ${f.status})`; if (!fouten.has(k)) fouten.set(k, { ...f, schermen: new Set() }); fouten.get(k).schermen.add(p.naam); }
  for (const [soort, test, tekst] of [['server', (s) => s >= 500, L`De server geeft een fout wanneer de portal gegevens opvraagt. Een deel van het scherm kan leeg of verouderd zijn.`],
    ['geweigerd', (s) => s < 500, L`De portal vraagt gegevens op die de server weigert of niet vindt. Nagaan of de gebruiker daardoor iets mist.`]]) {
    const l = [...fouten].filter(([, f]) => test(f.status)); if (!l.length) continue;
    const schermen = [...new Set(l.flatMap(([, f]) => [...f.schermen]))];
    // Alleen 404: dat kan verwacht zijn (bv. een koppeling die in deze omgeving niet ingesteld is). Dan is het een vraag aan het team, geen fout.
    const alleen404 = soort === 'geweigerd' && l.every(([, f]) => f.status === 404);
    out.push({ key: `portaal|api-${soort}`, prioriteit: soort === 'server' ? 'hoog' : alleen404 ? 'te beoordelen' : 'middel', zekerheid: soort === 'server' ? 'vastgesteld' : 'aanwijzing', categorie: 'Gegevens', pagina: schermen.slice(0, 4).join(', '), aantal: l.length,
      hosts: [...new Set(l.map(([, f]) => host(f.adres)))],
      klant: alleen404 ? L`De portal vraagt gegevens op die de server niet vindt (404). Dat kan verwacht zijn, bijvoorbeeld bij een koppeling die in deze omgeving niet ingesteld is. Te bevestigen door het team.` : tekst,
      webbouwer: l.slice(0, 8).map(([k, f]) => L`${k} op ${[...f.schermen].join(', ')}`).join(' | ') + (alleen404 ? L`. Verwacht? Zet het ticket dan op de aanvaard-lijst; anders de vraag niet sturen of een leeg antwoord geven.` : '') });
  }
  const sessie = scan.cookies.filter((c) => /sess|sid|token|auth|login|jwt/i.test(c.name)); const https = scan.origin.startsWith('https');
  const js = sessie.filter((c) => !c.httpOnly); const open = https ? sessie.filter((c) => !c.secure) : [];
  if (js.length || open.length) out.push({ key: 'sec|cookies', prioriteit: 'middel', zekerheid: 'vastgesteld', categorie: 'Beveiliging', pagina: '/', titel: L`Sessiecookies zonder beveiligingsvlaggen`, wie: 'Webdeveloper',
    klant: L`De cookie die de aanmelding onthoudt, is niet volledig afgeschermd. Bij een ander lek kan een aanvaller de sessie makkelijker overnemen.`, webbouwer: [js.length && L`Zonder HttpOnly: ${js.map((c) => c.name).join(', ')}`, open.length && L`Zonder Secure: ${open.map((c) => c.name).join(', ')}`].filter(Boolean).join(' · ') + L`. Gelezen na aanmelding, alleen namen bewaard.` });
  const tokens = [...new Set(scan.pages.flatMap((p) => p.tokens || []))];
  if (tokens.length) out.push({ key: 'portaal|token-opslag', prioriteit: 'laag', zekerheid: 'aanwijzing', categorie: 'Beveiliging', pagina: '/', titel: L`Aanmeldtoken leesbaar voor scripts`,
    klant: L`De portal bewaart het bewijs van aanmelding op een plaats die elk script op de pagina kan lezen. Dat komt vaak voor, maar vergroot de schade als er ooit een scriptlek is.`, webbouwer: L`JWT in ${tokens.join(', ')}. Alleen de naam gelezen, niet de waarde. Overwegen: HttpOnly-cookie, korte geldigheid en een strikte Content-Security-Policy.` });
  out.push(...D.bevindingen(scan));
  const naamloos = scan.pages.filter((p) => p.knoppenZonderNaam || p.veldenZonderNaam);
  // Per scherm ook welke knoppen: het pictogram en de plaats in de opmaak. Zonder dat moet een ontwikkelaar ze zelf gaan zoeken.
  const welke = (p) => (p.knoppenVoorbeelden?.length ? ` (${p.knoppenVoorbeelden.slice(0, 3).map((v) => `${v.aantal}× ${v.pictogram ? L`pictogram "${v.pictogram}"` : L`zonder pictogram`} in ${v.plek}`).join('; ')})` : '');
  // Op de helft van de schermen of meer (en minstens drie) is het geen detail meer: wie een schermlezer gebruikt, loopt er overal tegenaan.
  const breed = naamloos.length >= 3 && naamloos.length * 2 >= scan.pages.length; const zonderNaam = naamloos.reduce((a, p) => a + (p.knoppenZonderNaam || 0) + (p.veldenZonderNaam || 0), 0);
  const waar = naamloos.length === 1 ? L`het scherm ${naamloos[0]?.naam}` : naamloos.length === scan.pages.length ? L`alle ${naamloos.length} schermen` : L`${naamloos.length} van de ${scan.pages.length} schermen`;
  if (naamloos.length) out.push({ key: 'portaal|namen', prioriteit: breed ? 'middel' : 'laag', breed, categorie: 'Toegankelijkheid', pagina: naamloos.length === 1 ? naamloos[0].url : L`${naamloos.length} schermen`,
    klant: L`Op ${waar} staan knoppen of velden zonder naam (${zonderNaam} in totaal). Wie met een schermlezer of spraakbediening werkt, weet niet waarvoor ze dienen.`, webbouwer: naamloos.slice(0, 10).map((p) => L`${p.naam}: ${p.knoppenZonderNaam} knoppen, ${p.veldenZonderNaam} velden${welke(p)}`).join(' | ') + L`. Een tekst, label of aria-label toevoegen (WCAG 4.1.2).` });
  if (scan.pages.some((p) => p.words) && !scan.pages.some((p) => p.taal)) out.push({ key: 'portaal|taal', prioriteit: 'laag', categorie: 'Toegankelijkheid', pagina: '/', klant: L`De taal van de portal is niet ingesteld. Een schermlezer leest de tekst dan mogelijk in de verkeerde taal voor.`, webbouwer: L`Attribuut lang ontbreekt op <html> (WCAG 3.1.1).` });
  // Trage schermen. Gemeten na een volledige herlaadbeurt (bij twijfel drie keer) en bij het wisselen binnen de portal, want zo werkt een gebruiker.
  const traag = scan.pages.filter((p) => !p.login && !p.error && (p.loadMs > TRAAG_MS || (p.wisselMs || 0) > TRAAG_MS)).sort((a, b) => Math.max(b.loadMs, b.wisselMs || 0) - Math.max(a.loadMs, a.wisselMs || 0));
  if (traag.length) {
    const sec = (ms) => G((ms / 1000).toFixed(1).replace('.', ',')); const grootte = (b) => (b > 1e6 ? `${G((b / 1e6).toFixed(1).replace('.', ','))} MB` : `${Math.max(1, Math.round(b / 1000))} kB`);
    const zin = (p) => L`${sec(p.loadMs)} s na een volledige herlaadbeurt (${p.metingen?.length === 3 ? L`middelste van 3 metingen` : L`één meting`})${p.wisselMs != null ? L` en ${sec(p.wisselMs)} s bij het wisselen binnen de portal` : ''}`;
    // Eén meting kan toeval zijn (een oudere scan mat maar één keer): dan is het een aanwijzing en telt het voor de helft.
    out.push({ key: 'traag', prioriteit: 'middel', categorie: 'Snelheid', pagina: traag.length === 1 ? traag[0].url : L`${traag.length} schermen`, aantal: traag.length, ...(traag.some((p) => p.metingen?.length === 3 || (p.wisselMs || 0) > TRAAG_MS) ? {} : { zekerheid: 'aanwijzing' }),
      hosts: [originHost, ...new Set(traag.flatMap((p) => (p.apiTijden || []).filter((a) => a.ms > 1000).map((a) => host(a.adres))))],
      klant: traag.length === 1 ? L`Het scherm ${traag[0].naam} opent traag: ${zin(traag[0])}.` : L`${traag.length} schermen openen traag (meer dan 3 seconden): ${traag.slice(0, 3).map((p) => p.naam).join(', ')}${traag.length > 3 ? L` en andere` : ''}.`,
      webbouwer: traag.map((p) => L`${rel(p.url)}: herladen ${(p.metingen || [p.loadMs]).join(', ')} ms${p.wisselMs != null ? L`, wisselen ${p.wisselMs} ms` : ''}${p.apiTijden?.length ? L`; traagste gegevensvragen: ${p.apiTijden.slice(0, 3).map((a) => `${a.methode} ${a.adres} ${a.ms} ms${a.bytes ? ` (${grootte(a.bytes)})` : ''}`).join(', ')}` : ''}`).join(' | ') + L`. Drempel: 3000 ms.` });
  }
  return out.map((f) => ({ ...f, pagina: rel(f.pagina) }));
}

// Gooit een webapp het antwoord van een mislukte gegevensvraag als fout, dan heeft die fout geen leesbare tekst en geen plaats in de code.
// Volgt ze kort op een antwoord 4xx, dan is dat antwoord niet opgevangen; dat is geen vastgelopen script. Geeft die antwoorden terug, of null.
const ZONDER_TEKST = 'Niet opgevangen fout zonder leesbare tekst';
function nietOpgevangen(p) {
  const fouten = (p.foutDetails || []).filter((d) => d.tekst);
  if (!p.pageErrors?.length || fouten.length < p.pageErrors.length || (p.consoleErrors || []).some((m) => !/Failed to load resource/.test(m))) return null;
  if (!fouten.every((d) => [ZONDER_TEKST, W(ZONDER_TEKST)].includes(d.tekst) && !d.plaats?.length && d.t != null)) return null;
  const vlakVoor = (d) => (p.apiFouten || []).filter((a) => a.status >= 400 && a.status < 500 && a.t != null && d.t >= a.t && d.t - a.t <= 2000);
  return fouten.every((d) => vlakVoor(d).length) ? [...new Set(fouten.flatMap(vlakVoor))] : null;
}

// Een scriptfout krijgt de plaats in de code erbij. Mislukte op hetzelfde scherm ook een gegevensvraag, dan is dat vermoedelijk
// de oorzaak: één bevinding in plaats van twee.
function eenBug(f, scan) {
  const p = scan.pages.find((x) => (x.url.replace(scan.origin, '') || '/') === f.pagina); if (!p) return f;
  const originHost = new URL(scan.origin).host;
  const details = (p.foutDetails || []).slice(0, 3).map((d) => `${d.tekst}${d.plaats?.length ? L` bij ${d.plaats.join(' ← ')}` : ''}${d.t != null ? L` (${d.t} ms na het openen)` : ''}`);
  const af = (p.pageErrors?.length ? p.apiFouten || [] : []).filter((a) => a.status < 500);
  const uit = { ...f, scherm: p.naam, klant: L`Op het scherm ${p.naam} loopt een script vast. Een onderdeel van het scherm werkt mogelijk niet.`,
    webbouwer: details.length ? details.join(' | ') : L`${f.webbouwer}. De plaats in de code is bij deze scan niet bewaard.` };
  if (af.length) {
    uit.oorzaak = L`${af.map((a) => L`${a.methode} ${a.adres} gaf HTTP ${a.status}`).join(', ')} op hetzelfde scherm, en de portal vangt dat antwoord niet op`;
    uit.klant = L`Op het scherm ${p.naam} loopt een script vast, vermoedelijk omdat de server een gegevensvraag niet beantwoordt en de portal dat niet opvangt. Een onderdeel van het scherm werkt mogelijk niet.`;
    uit.webbouwer += L` | Op hetzelfde scherm: ${af.map((a) => `${a.methode} ${a.adres} (HTTP ${a.status}${a.t != null ? L`, ${a.t} ms na het openen` : ''})`).join(', ')}`;
    uit.hosts = [originHost, ...new Set(af.map((a) => (a.adres.startsWith('/') ? originHost : a.adres.split(/[/?]/)[0])))];
  }
  const gemistAntwoord = nietOpgevangen(p);
  if (gemistAntwoord) {
    const status = gemistAntwoord[0].status;
    Object.assign(uit, { nietOpgevangen: status, prioriteit: 'laag', zekerheid: 'aanwijzing', titel: L`Antwoord ${status} van de server wordt niet opgevangen op het scherm ${p.naam}`,
      klant: L`Op het scherm ${p.naam} geeft de server op een gegevensvraag het antwoord ${status}, en de portal vangt dat niet op. Er is geen teken dat het scherm daardoor vastloopt. Te bevestigen dat de gebruiker niets mist.` });
  }
  return uit;
}

// Controles van de gewone keuring die voor een portal achter een login geen zin hebben, of die de portal op haar eigen manier doet (traag).
const NIET_VOOR_PORTAAL = /^(home-contact|home-tekst|kopiepaginas|sitemap|taakpaginas|traag|sec\|(spf|dmarc|api-velden|cookies|login-publiek)$)/;
// Teksten van de gewone keuring spreken over "uw site" en "de koppeling": bij een portal is dat de portal en haar API.
const portaalTaal = (t) => (t == null ? t : huidig() === 'en' ? String(t).replace(/The integration behind your site/g, 'The API behind the portal').replace(/\bThe integration\b/g, 'The API').replace(/\bthe integration\b/g, 'the API').replace(/\byour (web)?site\b/g, 'the portal') : String(t).replace(/De koppeling achter uw site/g, 'De API achter de portal').replace(/\bDe koppeling\b/g, 'De API').replace(/\bde koppeling\b/g, 'de API').replace(/\buw site\b/g, 'de portal'));

// Software zonder ondersteuning én met bekende lekken (bv. Jetty 9.4): dezelfde oplossing, dus één ticket. Het ticket over de ondersteuning blijft.
function voegSoftwareSamen(findings) {
  for (const eol of findings.filter((f) => f.key.startsWith('sec|server-eol|'))) {
    const [, naam, versie] = eol.key.slice(15).match(/^(.*?)\s+(\d[\w.]*)$/) || []; const i = findings.findIndex((f) => f.key === `sec|lek-versie|${naam}` && String(f.versie || '').startsWith(versie)); if (i < 0) continue;
    const lek = findings[i]; const orde = ['hoog', 'middel', 'laag', 'te beoordelen'];
    eol.samengevoegd = [lek.key]; eol.prioriteit = orde[Math.min(orde.indexOf(eol.prioriteit), orde.indexOf(lek.prioriteit))]; eol.hosts = [...new Set([...(eol.hosts || []), ...lek.hosts])];
    eol.klant += L` Voor versie ${lek.versie} ${lek.aantal === 1 ? L`is ook 1 beveiligingslek` : L`zijn ook ${lek.aantal} beveiligingslekken`} publiek bekend${lek.zwaar ? L`, waaronder ernstige` : ''}. Of de dienst er kwetsbaar voor is, is niet getest.`;
    eol.webbouwer += ` | ${lek.webbouwer}`; findings.splice(i, 1);
  }
}

const PDF_SCHAAL = 0.8; // het technische rapport van een portal op 80%: de brede tabellen passen dan op de pagina
// Stap 3: van een scan naar bevindingen, tickets en de rapporten. Staat los van de scan, zodat een bewaarde scan
// opnieuw opgemaakt kan worden zonder opnieuw aan te melden (src/heropmaak.js).
// De scan voor het Engelse rapport: dezelfde gegevens, met de vaste woorden die de tool zelf in de scan zette vertaald
// (bv. "Startscherm", "blijft leeg"). Namen uit de portal zelf blijven zoals ze zijn.
function scanEngels(scan) {
  const s = JSON.parse(JSON.stringify(scan)); const lijst = (a) => (a || []).map(W);
  for (const p of s.pages) { p.naam = W(p.naam); if (p.ouder) p.ouder = W(p.ouder); if (p.scherm) p.scherm = W(p.scherm); p.geblokkeerd = lijst(p.geblokkeerd); p.pageErrors = lijst(p.pageErrors);
    for (const f of p.foutDetails || []) if (f.tekst) f.tekst = W(f.tekst); }
  for (const z of s.portaal?.zonder || []) if (z.naam) z.naam = W(z.naam);
  const d = s.portaal?.diep;
  if (d) { for (const x of [...(d.software || []), ...(d.osv || [])]) if (x.bron) x.bron = W(x.bron);
    for (const t of d.sessie?.tokens || []) { t.opslag = W(t.opslag); t.sleutel = W(t.sleutel); }
    for (const k of ['api', 'offline']) if (d.storing?.[k]?.scherm) d.storing[k].scherm = W(d.storing[k].scherm); }
  return s;
}
// Rapporten opmaken: eerst in het Nederlands, daarna dezelfde rapporten in het Engels (report-en, summary-en, findings-en).
async function rapporteer(scan, o) {
  const r = await opmaak(scan, { ...o, taal: 'nl' });
  if (o.engels !== false) {
    const voor = gemist().length;
    await inTaal('en', () => opmaak(scanEngels(scan), { ...o, taal: 'en' }));
    const mis = gemist().slice(voor); if (mis.length) console.log(`   Let op: ${mis.length} teksten hebben nog geen Engelse vertaling en staan in het Nederlands in het Engelse rapport (aanvullen in src/engels.js).`);
  }
  return r;
}
async function opmaak(scan, { hostDir, runDir, previous = null, bewaarScan = true, taal = 'nl' }) {
  const en = taal === 'en';
  const K = require('./keuring'); const T = require('./ticket'); const { rule } = require('./summary'); // hier, omdat keuring.js ook naar dit bestand verwijst
  // Het onderdeel "E-mail en domein" is bij een portal "Domein en certificaat": zonder leesbaar certificaat is het maar deels gecontroleerd.
  if (scan.security?.dekking) scan.security.dekking.email = scan.cert && !scan.cert.viaProxy && !scan.cert.error ? 'volledig' : 'beperkt';
  const { cases, tests } = portaalTests(scan);
  const basis = buildFindings(scan, cases, tests, runDir); const extra = portaalBevindingen(scan);
  const orde = { hoog: 0, middel: 1, laag: 2, 'te beoordelen': 3 };
  const findings = [...basis.filter((f) => !NIET_VOOR_PORTAAL.test(f.key)), ...extra].map((f) => ({ ...f, portaal: true, klant: portaalTaal(f.klant), titel: portaalTaal(f.titel), ...(f.categorie === 'Klantproces' ? { categorie: 'Testcase' } : {}), ...(f.key.endsWith('zonder-aanmelden') ? { dringend: true, categorie: 'Beveiliging', titel: L`Gegevens zichtbaar zonder aanmelding` } : {}),
    ...(f.key.endsWith('api-zonder-sessie') ? { dringend: true, categorie: 'Beveiliging', titel: L`API geeft gegevens zonder aanmelding` } : {}), ...(f.key.endsWith('|afmelden') ? { categorie: 'Beveiliging', ...D.afmeldTicket(scan.portaal.diep?.actief?.afmelden) } : {}),
    // Nagebootst in de browser en herkend aan meldingsvakken en woorden: een aanwijzing, met de hand te bevestigen.
    ...(/\|(storing-melding|live-herstel)$/.test(f.key) ? { zekerheid: 'aanwijzing' } : {}) }))
    .map((f) => (f.key.startsWith('script|') ? eenBug(f, scan) : f)).map((f) => {
      // Versie-informatie komt soms van één dienst (bv. de kaartserver), niet van de hele portal: die dienst bij naam noemen.
      if (!/^sec\|(server-eol|api-versie-headers)/.test(f.key)) return f;
      const hosts = T.hostsMetVersie(scan, new URL(scan.origin).host); if (!hosts.length) return f;
      return { ...f, hosts, klant: f.klant.replace(en ? /^The API( behind the portal)?/ : /^De API( achter de portal)?/, L`De dienst op ${hosts.join(', ')}`), titel: f.titel?.replace(en ? /^The API shows/ : /^De API toont/, L`Een dienst toont`), webbouwer: L`${f.webbouwer} Gezien op: ${hosts.join(', ')}.` };
    });
  voegSoftwareSamen(findings); findings.sort((a, b) => orde[a.prioriteit] - orde[b.prioriteit]);
  // Ondersteunt de portal bewust geen schermlezers (instellingen.json), dan staan die punten apart en tellen ze niet mee.
  const keuze = INST.lees(hostDir).schermlezers || scan.portaal.schermlezers;
  if (keuze) scan.portaal.schermlezers = keuze;
  if (keuze === INST.NIET) {
    for (const f of findings) if (INST.alleenSchermlezer(f.key)) f.buiten = 'schermlezers';
    const over = findings.filter((f) => f.key.startsWith('a11y|') && !f.buiten); for (const f of over) f.gewicht = Math.min(1, 2 / over.length);
  }
  norm.verrijk(findings); // normreferenties en ernstreden per bevinding

  const lees = (f) => { try { return JSON.parse(fs.readFileSync(path.join(hostDir, previous, f), 'utf8')); } catch { return null; } };
  const vorigeBevindingen = previous ? lees('bevindingen.json') : null;
  // Vaste ticketnummers: uit tickets.json naast de keuringen, of anders uit de vorige keuring.
  const nummerBestand = path.join(hostDir, 'tickets.json');
  let bekend = {}; try { bekend = JSON.parse(fs.readFileSync(nummerBestand, 'utf8')); } catch { bekend = { nummers: Object.fromEntries((vorigeBevindingen || []).filter((f) => f.nummer).map((f) => [f.key, f.nummer])) }; }
  const nummers = T.verrijk(findings, scan, bekend, (f) => (!f.key.startsWith('script|') ? W(rule(f, scan.platform).advies)
    : f.oorzaak ? L`Het antwoord opvangen in de code, of de gegevensvraag niet sturen.` : L`De fout nabootsen met de stappen hierboven en herstellen.`));
  for (const f of findings) { const oud = (f.samengevoegd || []).map((k) => bekend.nummers?.[k]).filter(Boolean); if (oud.length) f.webbouwer += L` Eerder ook apart gemeld als ${oud.join(', ')}.`; }
  const aanvaard = T.leesAanvaard(path.join(hostDir, 'aanvaard.json'));
  const nietGebruikt = T.pasAanvaardToe(findings, aanvaard.lijst);
  if (!en) for (const m of [...aanvaard.fouten, ...nietGebruikt]) console.log(`   Aanvaard-lijst: ${m}`);

  // Wat niet beoordeeld is. De lijst van de gewone keuring (WordPress, plugins, vaste bestandsnamen) hoort niet bij een portal.
  const unchecked = [...basis.unchecked.filter((u) => !/: niet gecontroleerd in (een portalkeuring|de veilige versie)$/.test(u) && !/certificaat \(meting via proxy\)/.test(u)),
    L`vaste plaatsen waar gevoelige bestanden of API-documentatie kunnen staan: niet opgevraagd, de keuring raadt geen adressen`,
    L`alles wat iets wijzigt (aanmaken, opslaan, verwijderen, melding versturen): bewust niet uitgevoerd`, L`live verbinding (WebSocket): getest op openen en gegevens; de snelheid waarmee een echt alarm binnenkomt is niet gemeten (vraagt een testtoestel)`,
    scan.portaal.diep ? L`verdere rijen van een tabel: per tabel is alleen de eerste rij geopend` : L`schermen achter een rij in een tabel (detail van een gebruiker, toestel of alarm), tenzij de keurder ze toevoegde`];
  const dp = scan.portaal.diep;
  if (dp) {
    if (dp.actief?.stand !== 'uitgevoerd') unchecked.push(L`actieve controles (API's zonder aanmelding, herkomst en afmelden): niet uitgevoerd${dp.actief?.stand === 'niet gekozen' ? L`, de keurder koos om alleen te kijken` : ''}`);
    else if (dp.actief.nietBevestigd?.length) unchecked.push(L`${dp.actief.nietBevestigd.join(', ')}: geen actieve controles, niet bevestigd als testomgeving`);
    if (dp.actief?.zonder?.overgeslagen) unchecked.push(L`${dp.actief.zonder.overgeslagen} API-adressen: niet gevraagd zonder aanmelding (hoogstens 60 per keuring)`);
    const nietOp = (dp.osv || []).filter((x) => x.stand === 'niet bereikbaar');
    if (nietOp.length) unchecked.push(L`bekende lekken voor ${nietOp.map((x) => `${x.naam} ${x.versie}`).join(', ')}: niet opgezocht, de databank OSV.dev was niet bereikbaar vanaf deze meetplaats`);
    else if (!dp.osv && (dp.software || []).length) unchecked.push(L`bekende lekken per softwareversie: niet opgezocht bij deze keuring`);
    const axeFout = scan.pages.filter((x) => x.axe?.fout); if (axeFout.length) unchecked.push(L`toegankelijkheid met axe-core op ${axeFout.map((x) => x.naam).slice(0, 5).join(', ')}: niet gelukt (${axeFout[0].axe.fout})`);
    if (dp.storing?.sessieKwijt) unchecked.push(L`de sessie ging verloren ${dp.storing.sessieKwijt}: wat daarna kwam, is niet beoordeeld`);
  }
  if (scan.cert?.viaProxy) unchecked.push(L`certificaat: niet te lezen vanaf deze meetplaats (verbinding via een proxy); een keuring vanaf een gewone pc leest het wel`);
  if (scan.portaal.afgebroken) unchecked.push(L`${scan.portaal.schermen - scan.pages.filter((x) => !x.sub).length} schermen: ${scan.portaal.afgebroken}`);
  for (const p of scan.pages.filter((x) => x.geblokkeerd.length)) unchecked.push(L`${p.naam}: de tool hield ${[...new Set(p.geblokkeerd)].slice(0, 3).join(', ')} tegen${p.foutenDoorBewaking ? L`; scriptfouten op dit scherm zijn daarom niet beoordeeld` : ''}`);
  const net = [...new Set(scan.pages.flatMap((p) => p.eigenNetwerk))];
  if (net.length) unchecked.push(L`${net.join(', ')}: niet bereikbaar vanaf het netwerk van de keurder. Wat de portal daar ophaalt (bv. kaartbeelden), is niet beoordeeld`);
  if (scan.portaal.nietGeopend.length) unchecked.push(L`menu-items die de tool uit voorzichtigheid niet opende: ${scan.portaal.nietGeopend.join(', ')}`);
  for (const m of nietGebruikt) unchecked.push(L`aanvaard-lijst, ${m}`);

  const vorigeScan = previous && lees('scan.json');
  // Wat deze keer niet gemeten is of nu in een ander ticket zit, is niet hersteld: niet meetellen in de vergelijking.
  const opgegaan = new Set(findings.flatMap((f) => f.samengevoegd || [])); const nietGemeten = new Set(cases.filter((c) => tests.find((t) => t.id === c.id)?.status === 'skipped').map((c) => `test|${c.sleutel}`));
  if (dp?.actief?.stand !== 'uitgevoerd') for (const k of ['sec|api-cors-weerkaatst', 'sec|api-cors-open', 'portaal|api-open', 'test|portaal|afmelden', 'test|portaal|api-zonder-sessie']) nietGemeten.add(k);
  if (findings.some((f) => f.key === 'sec|api-cors-open')) opgegaan.add('sec|api-cors-weerkaatst');
  const huidige = new Set(findings.map((f) => f.key)); const open = (vorigeBevindingen || []).filter((f) => nietGemeten.has(f.key) && !huidige.has(f.key));
  if (open.length) unchecked.push(L`niet opnieuw gemeten en dus nog open: ${open.map((f) => f.nummer || f.key).join(', ')}`);
  const compared = compare(findings, vorigeBevindingen && vorigeBevindingen.filter((f) => huidige.has(f.key) || !(opgegaan.has(f.key) || nietGemeten.has(f.key))));
  fs.mkdirSync(runDir, { recursive: true }); if (!en) fs.writeFileSync(nummerBestand, JSON.stringify(nummers, null, 2));
  const schrijf = (f, d) => fs.writeFileSync(path.join(runDir, f), typeof d === 'string' ? d : JSON.stringify(d, null, 2));
  const data = (previousScores) => ({ scan, findings: findings.filter((f) => !f.aanvaard && !f.buiten), tests, cases, previousScores });
  if (en) {
    schrijf('findings-en.csv', norm.csvBijlage(compared.current.concat(compared.fixed), scan.origin));
    schrijf('report-en.html', renderReport({ scan, cases, tests, compared, previousRun: vorigeScan?.scannedAt, unchecked, vorigeModus: vorigeScan?.modus || null, dekking: norm.dekking(scan, findings, tests) }));
    await K.writeSummary(runDir, data(previous ? lees('scores.json') : null), { html: 'summary-en.html', pdf: 'summary-en.pdf', scores: null });
    await K.writeReportPdf(runDir, 'report-en.html', 'report-en.pdf', PDF_SCHAAL);
    return { findings, tests, cases, compared };
  }
  if (bewaarScan) schrijf('scan.json', scan);
  schrijf('testcases.json', cases); schrijf('bevindingen.json', findings); schrijf('bevindingen.csv', norm.csvBijlage(compared.current.concat(compared.fixed), scan.origin));
  schrijf('rapport.html', renderReport({ scan, cases, tests, compared, previousRun: vorigeScan?.scannedAt, unchecked, vorigeModus: vorigeScan?.modus || null, dekking: norm.dekking(scan, findings, tests) }));
  // Wat aanvaard of verwacht is, telt niet mee in de score en staat niet bij "wat er moet gebeuren".
  await K.writeSummary(runDir, data(previous ? lees('scores.json') : null));
  await K.writeReportPdf(runDir, 'rapport.html', 'rapport.pdf', PDF_SCHAAL);
  return { findings, tests, cases, compared };
}

async function runPortaal(url, o = {}) {
  const K = require('./keuring'); // hier, omdat keuring.js ook naar dit bestand verwijst
  const hostDir = K.hostDirVan(url, true); const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const runDir = path.join(hostDir, stamp); const previous = K.vorigeRun(hostDir, stamp);
  const interactief = o.interactief ?? V.interactief();
  // Eén keer per portal gevraagd en dan onthouden; op de opdrachtregel met --zonder-schermlezers of --met-schermlezers.
  let schermlezers = o.schermlezers;
  if (schermlezers === undefined && interactief && !INST.lees(hostDir).schermlezers) schermlezers = await V.jaNee('Ondersteunt deze portal schermlezers? Zegt de eigenaar bewust nee, dan staan die punten apart en tellen ze niet mee in de score.', true);
  if (!interactief && !o.aanmelden) throw new Error('Een portalkeuring vraagt een terminal: je meldt je zelf aan.');
  console.log('PORTALKEURING: je meldt je zelf aan; daarna kijkt de tool alleen en blokkeert ze alles wat iets kan wijzigen.');
  if (o.actief) console.log('Met actieve controles: op het einde ook leesvragen zonder aanmelding, één leesvraag met een vreemde herkomst, en afmelden.');
  console.log(`1/3 Aanmelden en schermen nakijken op ${url}`);
  const scan = await portaalScan(url, { ...o, interactief });
  if (!scan) { console.log('Gestopt. Er is niets bewaard.'); return null; }
  console.log('2/3 Passieve securitycontroles (zonder aanmelding)');
  if (scan.origin.startsWith('https:')) { scan.cert = await certInfo(new URL(scan.origin).hostname); if (process.env.HTTPS_PROXY || process.env.https_proxy) scan.cert.viaProxy = true; scan.httpsRedirect = await httpsDoorverwijzing(new URL(scan.origin)); }
  scan.security = await security(scan, { veilig: true });
  scan.security.nietGecontroleerd = scan.security.nietGecontroleerd.map((t) => t.replace('in de veilige versie', 'in een portalkeuring'));
  // Bekende lekken per versie: alleen de naam en het versienummer van de software gaan naar OSV.dev, niets over de portal.
  if (scan.portaal.diep && o.osv !== false) { const soft = [...scan.portaal.diep.software, ...D.softwareUitHeaders(scan)];
    if (soft.length) { console.log(`   Bekende lekken opzoeken voor ${soft.map((x) => `${x.naam} ${x.versie}`).join(', ')}`); scan.portaal.diep.osv = await D.osv(soft, o.osvUrl ? { url: o.osvUrl } : {}); } }
  const g = scan.security.meldingen.filter((m) => m.dringend); if (g.length) console.log(`\n   !! DEZELFDE DAG MELDEN aan de eigenaar:\n${g.map((m) => `      - ${m.titel}`).join('\n')}\n`);

  console.log('3/3 Rapport');
  if (schermlezers !== undefined) INST.bewaar(hostDir, { schermlezers: schermlezers ? INST.WEL : INST.NIET });
  const { findings, tests, cases, compared } = await rapporteer(scan, { hostDir, runDir, previous });
  if (findings.some((f) => f.key.endsWith('zonder-aanmelden'))) console.log('\n   !! DEZELFDE DAG MELDEN aan de eigenaar: de portal toont gegevens zonder aanmelding.\n');
  console.log(`\nKlaar. ${scan.pages.length} schermen, ${findings.length} bevindingen${previous ? `, ${compared.fixed.length} hersteld sinds vorige keuring` : ''}.\nRapport: ${path.join(runDir, 'rapport.pdf')}\nSamenvatting: ${path.join(runDir, 'samenvatting.pdf')}\nTickets: ${path.join(runDir, 'bevindingen.csv')}\nEngels: report-en.pdf, summary-en.pdf en findings-en.csv in dezelfde map`);
  if (scan.portaal.geblokkeerd.length) console.log(`Tegengehouden verzoeken: ${scan.portaal.geblokkeerd.slice(0, 8).join(', ')}`);
  return { runDir, findings, tests, cases, scan, compared };
}

module.exports = { runPortaal, rapporteer, portaalScan, portaalTests, portaalBevindingen, schoonAdres, schoonUrl, schoon, leesVersie, stackPlaats, nietOpgevangen, voegSoftwareSamen, ZONDER_TEKST };

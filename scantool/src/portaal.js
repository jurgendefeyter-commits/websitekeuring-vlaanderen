// Portalkeuring: een webapp achter een login (bv. een dispatcherportaal).
// De keurder meldt zich zelf aan in een zichtbaar browservenster. De tool leest of bewaart nooit een wachtwoord en slaat
// de sessie niet op: alles gebeurt in dat ene venster, dat na de keuring sluit.
// Na het aanmelden kijkt de tool alleen: ze opent de schermen uit het menu en blokkeert verzoeken die iets kunnen wijzigen
// (magVerzoekPortaal in veiligheid.js). Namen, nummers en waarden uit de portal komen niet in de bestanden of het rapport.
const fs = require('fs'); const path = require('path');
const { chromium } = require('playwright');
const { magVerzoekPortaal, magMenuKlik } = require('./veiligheid');
const { certInfo, httpsDoorverwijzing } = require('./scan');
const { security } = require('./security');
const { buildFindings, compare } = require('./findings');
const norm = require('./norm');
const { renderReport } = require('./report');
const apiLog = require('./api');
const V = require('./vraag');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hoofddomein = (h) => (/^(localhost|[\d.]+|\[.*\])$/.test(h) ? h : h.split('.').slice(-2).join('.'));
const FOUTTEKST = /\b(404|page not found|pagina niet gevonden|something went wrong|er ging iets mis|an error occurred|internal server error|access denied|unauthori[sz]ed|forbidden|geen toegang)\b/i;
// Geweigerd door de proxy of het netwerk van de keurder zelf: zegt niets over de portal.
const EIGEN_NETWERK = /ERR_(TUNNEL_CONNECTION_FAILED|PROXY_\w+|BLOCKED_BY_ADMINISTRATOR)/;
// Vertaal- en instelbestanden van de webapp zelf: openbaar, en vol woorden als "password" en "phone" die geen gegevens zijn.
const VERTALING = /\/(assets|static|i18n|locales?|lang|languages|translations?)\/.*\.json$/i;
const LOGIN_PAD = /(^|\/)(login|log-in|signin|sign-in|sso|authenticate|aanmelden|inloggen)(\/|$)/i;

// Een nummer, code, naam met punt of e-mailadres in een adres wordt ":id"; van parameters blijft alleen de naam.
function schoonAdres(u, origin) {
  const x = new URL(u, origin);
  const pad = x.pathname.split('/').map((s) => { let d = s; try { d = decodeURIComponent(s); } catch { /* ruw */ }
    return /^v\d{1,2}$/i.test(d) || /\.(js|css|json|html|svg|png|woff2?)$/i.test(d) ? s : /[\d@.]/.test(d) || d.length > 40 ? ':id' : s; }).join('/');
  const namen = [...new Set([...x.searchParams.keys()].map((k) => k.slice(0, 40)))];
  return `${x.origin === origin ? '' : x.host}${pad}${namen.length ? `?${namen.map((k) => `${k}=`).join('&')}` : ''}`;
}
// Tekst uit de browser (foutmelding, titel) zonder e-mailadressen, tokens, nummers en parameterwaarden.
const schoon = (t) => String(t || '').replace(/([?&][\w.-]+=)[^&\s"')]+/g, '$1…').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '(e-mail)')
  .replace(/eyJ[\w-]+\.[\w-]+(\.[\w-]*)?/g, '(token)').replace(/\+?\d[\d\s./-]{7,}\d/g, '(nummer)').replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b/gi, '(id)').slice(0, 300);

const nieuweRec = (url) => ({ url, status: 0, loadMs: 0, consoleErrors: [], pageErrors: [], failedResources: [], mixedContent: [], api: [], externeApi: [], derden: [], derdenFout: [],
  apiFouten: [], geblokkeerd: [], eigenNetwerk: [], images: [], forms: [], buttons: [], links: [], navLinks: [], ctas: [], iframes: [], kernwoorden: [], h1: [] });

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
    await ctx.addInitScript(NAAM_JS);
    const page = await ctx.newPage();
    let bewaking = false; let rec = null; let lezen = []; const geblokkeerd = new Map();
    await ctx.route('**/*', (route) => {
      if (!bewaking) return route.continue();
      const q = route.request(); const v = magVerzoekPortaal({ method: q.method(), url: q.url(), postData: q.postData() || '' });
      if (v.ok) return route.continue();
      const k = `${q.method()} ${schoonAdres(q.url(), origin)}`; geblokkeerd.set(k, (geblokkeerd.get(k) || 0) + 1);
      if (rec && eigen(q.url())) rec.geblokkeerd.push(k);
      return route.abort('blockedbyclient');
    });
    // Live verbinding (WebSocket): opent ze, en komen er gegevens binnen? De snelheid van een echt alarm meten we niet (vraagt een testtoestel).
    const ws = { geopend: 0, ontvangen: 0, host: null };
    page.on('websocket', (w) => { ws.geopend++; try { ws.host = new URL(w.url()).host; } catch { /* geen */ } w.on('framereceived', () => { ws.ontvangen++; }); });
    page.on('dialog', (d) => d.dismiss().catch(() => {})); // nooit een "bent u zeker?" bevestigen
    page.on('console', (m) => { if (rec && m.type() === 'error') rec.consoleErrors.push(schoon(m.text())); });
    page.on('pageerror', (e) => rec?.pageErrors.push(/^\W*\w{0,3}\W*$/.test(e.message) ? 'Niet opgevangen fout zonder leesbare tekst (zie de console op dit scherm)' : schoon(e.message)));
    page.on('request', (q) => {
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
      if (r.status() >= 400) { huidig.failedResources.push({ url: r.url().split('?')[0], status: r.status(), type });
        if (data && eigen(r.url())) huidig.apiFouten.push({ adres: schoonAdres(r.url(), origin), status: r.status(), methode: q.method() }); }
      if (data && eigen(r.url()) && huidig.api.length < 40 && !/javascript|html|css/.test(ct)) lezen.push(r.body().then((b) => {
        if (b.length > 2e6) return;
        const s = apiLog.summarize({ url: r.url(), method: q.method(), status: r.status(), headers: r.headers(), body: b.toString('utf8'), page: huidig.url, origin });
        // Achter een login horen persoonsvelden thuis: geen melding. Links en sleutels die op een naam lijken, niet bewaren.
        huidig.api.push({ ...s, adres: schoonAdres(r.url(), origin), pagina: huidig.url, gevoelig: [], links: [], velden: (s.velden || []).filter((v) => /^[A-Za-z_][A-Za-z_-]{0,40}$/.test(v)) });
      }).catch(() => {}));
    });
    page.on('requestfailed', (q) => { const f = q.failure()?.errorText || '';
      if (rec && EIGEN_NETWERK.test(f)) { const h = new URL(q.url()).host; if (!rec.eigenNetwerk.includes(h)) rec.eigenNetwerk.push(h); return; }
      if (rec && !/ERR_ABORTED|BLOCKED_BY_CLIENT/.test(f)) rec.failedResources.push({ url: q.url().split('?')[0], status: 0, type: q.resourceType(), error: f }); });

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
    for (const s of schermen) {
      const weergave = origin + schoonAdres(s.url, origin) + new URL(s.url).hash.replace(/[^#!/a-z-]/gi, '');
      for (let poging = 0; poging < 2; poging++) {
        rec = nieuweRec(weergave); lezen = []; const t0 = Date.now();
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
      if (!r.login && !r.error) {
        const info = await page.evaluate(() => {
          const zicht = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
          const naam = (e) => window.__wkNaam(e);
          const veld = [...document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea')].filter(zicht);
          return { titel: document.title, tekst: document.body.innerText.trim().slice(0, 3000), woorden: document.body.innerText.trim().split(/\s+/).filter(Boolean).length,
            beeld: !!document.querySelector('canvas, svg, video, iframe'), taal: document.documentElement.lang || '',
            images: [...document.querySelectorAll('img')].map((i) => ({ broken: i.complete && i.naturalWidth === 0 && !!i.src })),
            forms: [...document.querySelectorAll('form')].map((f, index) => ({ index, action: f.getAttribute('action') || '', method: f.method, methodAttr: f.getAttribute('method'), fields: [...f.elements].filter((e) => e.type && !['hidden', 'submit', 'button', 'fieldset'].includes(e.type)).map((e) => ({ tag: e.tagName.toLowerCase(), type: e.type, name: '' })) })),
            knoppenZonderNaam: [...document.querySelectorAll('button, [role=button]')].filter((e) => zicht(e) && !naam(e)).length,
            veldenZonderNaam: veld.filter((e) => !e.labels?.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.title && !e.placeholder).length,
            // Alleen de naam van de opslagplaats, nooit de waarde.
            tokens: ['localStorage', 'sessionStorage'].flatMap((s) => { try { return Object.keys(window[s]).filter((k) => /eyJ[\w-]{10,}\.[\w-]{10,}\./.test(window[s].getItem(k) || '')).map((k) => [s, k]); } catch { return []; } }) };
        }).catch((e) => ({ fout: e.message }));
        if (info.fout) r.error = schoon(info.fout.split('\n')[0]);
        else {
          Object.assign(r, { title: schoon(info.titel), images: info.images, forms: info.forms, words: info.woorden, taal: info.taal, knoppenZonderNaam: info.knoppenZonderNaam, veldenZonderNaam: info.veldenZonderNaam,
            tokens: info.tokens.map(([s, k]) => `${s} (${/[\d@.]/.test(k) ? 'sleutel met een code' : k.slice(0, 40)})`) });
          const m = info.woorden < 60 && info.tekst.match(FOUTTEKST);
          if (m) r.scherm = `toont een foutmelding ("${m[0]}")`; else if (info.woorden < 3 && !info.beeld) r.scherm = 'blijft leeg';
        }
        r.finalUrl = origin + schoonAdres(page.url(), origin);
      }
      await Promise.all(lezen); rec = null;
      r.naam = s.naam;
      if (r.eigenNetwerk.length) { const vals = (t) => EIGEN_NETWERK.test(t) || r.eigenNetwerk.some((h) => t.includes(h)); r.consoleErrors = r.consoleErrors.filter((t) => !vals(t)); r.pageErrors = r.pageErrors.filter((t) => !vals(t)); }
      // Scherm waar de tool zelf een verzoek tegenhield: fouten kunnen daarvan komen en zijn dus geen bevinding.
      if (r.geblokkeerd.length) { r.foutenDoorBewaking = r.consoleErrors.length + r.pageErrors.length + (r.scherm ? 1 : 0); r.consoleErrors = []; r.pageErrors = []; if (r.scherm) { r.schermOnzeker = r.scherm; delete r.scherm; } }
      pages.push(r);
      console.log(`   [${pages.length}/${schermen.length}] ${r.login ? 'aanmeldscherm' : r.error ? 'fout' : r.status} ${r.loadMs}ms ${s.naam}${r.apiFouten.length ? ` (${r.apiFouten.length} mislukte verzoeken)` : ''}${r.scherm ? ` (${r.scherm})` : ''}`);
      await sleep(delay);
    }
    if (!pages.length) throw new Error(afgebroken || 'geen enkel scherm nagekeken');
    pages[0].headers = headers;

    // Smal scherm (gsm of tablet): past het startscherm in de breedte?
    let smal = null;
    if (!afgebroken) { await page.setViewportSize({ width: 390, height: 844 }); await sleep(1200);
      smal = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth).catch(() => null); await page.setViewportSize({ width: 1440, height: 900 }); }

    const cookies = (await ctx.cookies()).filter((c) => eigen(`https://${c.domain.replace(/^\./, '')}`)).map((c) => ({ name: /\d{4,}/.test(c.name) ? c.name.replace(/\d{4,}/g, '…') : c.name, domain: c.domain, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite, sessie: c.expires === -1 }));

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
    return { startUrl: url, origin, scannedAt: new Date().toISOString(), modus: 'portaal', maxPages: max, robotsDisallow: [], sitemapCount: 0, sitemaps: null, steekproef: {}, platform: null, taskPages: [], pages,
      linkChecks: [], externeLinks: { links: [] }, truncated: false, queued: 0, cookies, wettelijk: null,
      portaal: { schermen: schermen.length, blijftAangemeld, smal, zonder, afgebroken, websocket: ws, nietGeopend: [...nietGeopend], geblokkeerd: [...geblokkeerd].map(([k, n]) => `${k}${n > 1 ? ` (${n}x)` : ''}`) } };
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
  const slecht = scan.pages.filter((x) => x.login || x.error || x.status >= 400 || x.scherm);
  add('schermen', 'hoog', 'Alle schermen uit het menu openen zonder fout', 'Alle nagekeken schermen openen', 'Niet alle schermen van de portal werken. Gebruikers lopen vast op een fout of een leeg scherm.',
    `De tool opende ${scan.pages.length} schermen na het aanmelden.`, { fout: slecht.map((x) => `${x.naam}: ${x.login ? 'toont het aanmeldscherm' : x.error || x.scherm || `HTTP ${x.status}`}`),
      nota: scan.pages.some((x) => x.schermOnzeker) ? `Niet te beoordelen: ${scan.pages.filter((x) => x.schermOnzeker).map((x) => x.naam).join(', ')} (de tool hield daar zelf een verzoek tegen).` : null }, scan.pages.map((x) => ({ title: x.naam, ok: !slecht.includes(x) })));
  add('aangemeld-blijven', 'middel', 'Gebruiker blijft aangemeld na het herladen van een scherm', 'Gebruikers blijven aangemeld na herladen', 'Wie een scherm herlaadt, moet zich opnieuw aanmelden.',
    'Een dispatcher die F5 drukt, mag de opvolging niet verliezen.', p.blijftAangemeld === false ? { fout: ['Na het herladen verscheen het aanmeldscherm.'] } : p.blijftAangemeld ? {} : { nota: 'Niet gemeten.' });
  const open = p.zonder.filter((x) => x.uitkomst === 'gegevens'); const vaag = p.zonder.filter((x) => x.uitkomst === 'onduidelijk');
  add('zonder-aanmelden', 'hoog', 'Schermen zijn niet te openen zonder aanmelding', 'Zonder aanmelding is de portal afgeschermd', 'Een deel van de portal toont gegevens aan wie niet is aangemeld.',
    'Geopend in een los venster zonder sessie, via dezelfde adressen als in het menu.', { fout: open.map((x) => `${x.naam}: toont gegevens zonder aanmelding`),
      nota: vaag.length ? `Bij ${vaag.map((x) => x.naam).join(', ')} verscheen geen herkenbaar aanmeldscherm, maar ook geen persoonsgegevens. Kijk dit met de hand na.` : null }, p.zonder.map((x) => ({ title: x.naam, ok: x.uitkomst !== 'gegevens' })));
  add('smal-scherm', 'laag', 'Portal schuift niet zijwaarts op een smal scherm (390 pixels breed)', 'De portal schuift niet zijwaarts op een smal scherm', 'Op een gsm of klein scherm valt een deel van de portal buiten beeld.',
    'Alleen de breedte gemeten, op het laatst geopende scherm. Of alles bruikbaar blijft, is met de hand te bekijken.', p.smal === null ? { nota: 'Niet gemeten.' } : p.smal > 10 ? { fout: [`De inhoud is ${p.smal} pixels breder dan het scherm.`] } : {});
  const ws = p.websocket || { geopend: 0, ontvangen: 0 };
  add('live-verbinding', 'middel', 'Live verbinding (WebSocket) opent en ontvangt gegevens', 'De live verbinding werkt',
    'Een dispatcher krijgt alarmen via een live verbinding. Opent die niet of geeft ze niets door, dan ziet de dispatcher nieuwe meldingen niet.',
    'Gemeten terwijl de schermen werden bekeken; de snelheid van een echt alarm is niet getest (dat vraagt een testtoestel).',
    ws.geopend ? (ws.ontvangen ? {} : { fout: ['De live verbinding ging open, maar gaf geen gegevens door.'] }) : { nota: 'Geen live verbinding gezien tijdens de keuring.' });
  // De keuring gaat alleen over de portal zelf, met het ene account van de keurder: geen test met een telefoon of een tweede rol.
  for (const [titel, waarom] of [['Na afmelden is de portal niet meer te openen', 'De tool meldt zich niet af. Klik op afmelden en daarna op de knop Vorige van de browser.']])
    cases.push({ id: `TC${String(cases.length + 1).padStart(2, '0')}`, type: 'handmatig', sleutel: `hand|${titel}`, prioriteit: 'hoog', pagina: scan.pages[0].url, titel, waarom, automatiseerbaar: false, geautomatiseerd: false, data: {} });
  return { cases, tests };
}

// Bevindingen die alleen bij een portal horen.
function portaalBevindingen(scan) {
  const out = []; const rel = (u) => u.replace(scan.origin, '') || '/';
  const fouten = new Map();
  for (const p of scan.pages) for (const f of p.apiFouten) { const k = `${f.methode} ${f.adres} (HTTP ${f.status})`; if (!fouten.has(k)) fouten.set(k, { ...f, schermen: new Set() }); fouten.get(k).schermen.add(p.naam); }
  for (const [soort, prioriteit, test, tekst] of [['server', 'hoog', (s) => s >= 500, 'De server geeft een fout wanneer de portal gegevens opvraagt. Een deel van het scherm kan leeg of verouderd zijn.'],
    ['geweigerd', 'middel', (s) => s < 500, 'De portal vraagt gegevens op die de server weigert of niet vindt. Nagaan of de gebruiker daardoor iets mist.']]) {
    const l = [...fouten].filter(([, f]) => test(f.status)); if (!l.length) continue;
    const schermen = [...new Set(l.flatMap(([, f]) => [...f.schermen]))];
    out.push({ key: `portaal|api-${soort}`, prioriteit, zekerheid: soort === 'server' ? 'vastgesteld' : 'aanwijzing', categorie: 'Gegevens', pagina: schermen.slice(0, 4).join(', '), aantal: l.length, klant: tekst, webbouwer: l.slice(0, 8).map(([k, f]) => `${k} op ${[...f.schermen].join(', ')}`).join(' | ') });
  }
  const sessie = scan.cookies.filter((c) => /sess|sid|token|auth|login|jwt/i.test(c.name)); const https = scan.origin.startsWith('https');
  const js = sessie.filter((c) => !c.httpOnly); const open = https ? sessie.filter((c) => !c.secure) : [];
  if (js.length || open.length) out.push({ key: 'sec|cookies', prioriteit: 'middel', zekerheid: 'vastgesteld', categorie: 'Beveiliging', pagina: '/', titel: 'Sessiecookies zonder beveiligingsvlaggen', wie: 'Webdeveloper',
    klant: 'De cookie die de aanmelding onthoudt, is niet volledig afgeschermd. Bij een ander lek kan een aanvaller de sessie makkelijker overnemen.', webbouwer: [js.length && `Zonder HttpOnly: ${js.map((c) => c.name).join(', ')}`, open.length && `Zonder Secure: ${open.map((c) => c.name).join(', ')}`].filter(Boolean).join(' · ') + '. Gelezen na aanmelding, alleen namen bewaard.' });
  const tokens = [...new Set(scan.pages.flatMap((p) => p.tokens || []))];
  if (tokens.length) out.push({ key: 'portaal|token-opslag', prioriteit: 'laag', zekerheid: 'aanwijzing', categorie: 'Beveiliging', pagina: '/', titel: 'Aanmeldtoken leesbaar voor scripts',
    klant: 'De portal bewaart het bewijs van aanmelding op een plaats die elk script op de pagina kan lezen. Dat komt vaak voor, maar vergroot de schade als er ooit een scriptlek is.', webbouwer: `JWT in ${tokens.join(', ')}. Alleen de naam gelezen, niet de waarde. Overwegen: HttpOnly-cookie, korte geldigheid en een strikte Content-Security-Policy.` });
  const naamloos = scan.pages.filter((p) => p.knoppenZonderNaam || p.veldenZonderNaam);
  if (naamloos.length) out.push({ key: 'portaal|namen', prioriteit: 'laag', categorie: 'Toegankelijkheid', pagina: `${naamloos.length} schermen`,
    klant: 'Sommige knoppen of velden hebben geen naam. Wie met een schermlezer of spraakbediening werkt, weet niet waarvoor ze dienen.', webbouwer: naamloos.slice(0, 10).map((p) => `${p.naam}: ${p.knoppenZonderNaam} knoppen, ${p.veldenZonderNaam} velden`).join(' | ') + '. Een tekst, label of aria-label toevoegen (WCAG 4.1.2).' });
  if (scan.pages.some((p) => p.words) && !scan.pages.some((p) => p.taal)) out.push({ key: 'portaal|taal', prioriteit: 'laag', categorie: 'Toegankelijkheid', pagina: '/', klant: 'De taal van de portal is niet ingesteld. Een schermlezer leest de tekst dan mogelijk in de verkeerde taal voor.', webbouwer: 'Attribuut lang ontbreekt op <html> (WCAG 3.1.1).' });
  return out.map((f) => ({ ...f, pagina: rel(f.pagina) }));
}

// Controles van de gewone keuring die voor een portal achter een login geen zin hebben.
const NIET_VOOR_PORTAAL = /^(home-contact|home-tekst|kopiepaginas|sitemap|taakpaginas|sec\|(spf|dmarc|api-velden|cookies|login-publiek)$)/;

async function runPortaal(url, o = {}) {
  const K = require('./keuring'); // hier, omdat keuring.js ook naar dit bestand verwijst
  const hostDir = K.hostDirVan(url, true); const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const runDir = path.join(hostDir, stamp); const previous = K.vorigeRun(hostDir, stamp);
  const interactief = o.interactief ?? V.interactief();
  if (!interactief && !o.aanmelden) throw new Error('Een portalkeuring vraagt een terminal: je meldt je zelf aan.');
  console.log('PORTALKEURING: je meldt je zelf aan; daarna kijkt de tool alleen en blokkeert ze alles wat iets kan wijzigen.');
  console.log(`1/3 Aanmelden en schermen nakijken op ${url}`);
  const scan = await portaalScan(url, { ...o, interactief });
  if (!scan) { console.log('Gestopt. Er is niets bewaard.'); return null; }
  console.log('2/3 Passieve securitycontroles (zonder aanmelding)');
  if (scan.origin.startsWith('https:')) { scan.cert = await certInfo(new URL(scan.origin).hostname); if (process.env.HTTPS_PROXY || process.env.https_proxy) scan.cert.viaProxy = true; scan.httpsRedirect = await httpsDoorverwijzing(new URL(scan.origin)); }
  scan.security = await security(scan, { veilig: true });
  scan.security.nietGecontroleerd = scan.security.nietGecontroleerd.map((t) => t.replace('in de veilige versie', 'in een portalkeuring'));
  const g = scan.security.meldingen.filter((m) => m.dringend); if (g.length) console.log(`\n   !! DEZELFDE DAG MELDEN aan de eigenaar:\n${g.map((m) => `      - ${m.titel}`).join('\n')}\n`);

  console.log('3/3 Rapport');
  const { cases, tests } = portaalTests(scan);
  const basis = buildFindings(scan, cases, tests, runDir); const extra = portaalBevindingen(scan);
  const orde = { hoog: 0, middel: 1, laag: 2, 'te beoordelen': 3 };
  const findings = [...basis.filter((f) => !NIET_VOOR_PORTAAL.test(f.key)), ...extra].map((f) => ({ ...f, portaal: true, ...(f.categorie === 'Klantproces' ? { categorie: 'Testcase' } : {}), ...(f.key.endsWith('zonder-aanmelden') ? { dringend: true, categorie: 'Beveiliging', titel: 'Gegevens zichtbaar zonder aanmelding' } : {}) })).sort((a, b) => orde[a.prioriteit] - orde[b.prioriteit]);
  norm.verrijk(findings); // normreferenties en ernstreden per bevinding
  if (findings.some((f) => f.key.endsWith('zonder-aanmelden'))) console.log('\n   !! DEZELFDE DAG MELDEN aan de eigenaar: de portal toont gegevens zonder aanmelding.\n');
  const unchecked = [...basis.unchecked, 'alles wat iets wijzigt (aanmaken, opslaan, verwijderen, melding versturen): bewust niet uitgevoerd', 'live verbinding (WebSocket): getest op openen en gegevens; de snelheid waarmee een echt alarm binnenkomt is niet gemeten (vraagt een testtoestel)', 'schermen achter een rij in een tabel (detail van een gebruiker, toestel of alarm), tenzij de keurder ze toevoegde'];
  if (scan.portaal.afgebroken) unchecked.push(`${scan.portaal.schermen - scan.pages.length} schermen: ${scan.portaal.afgebroken}`);
  for (const p of scan.pages.filter((x) => x.geblokkeerd.length)) unchecked.push(`${p.naam}: de tool hield ${[...new Set(p.geblokkeerd)].slice(0, 3).join(', ')} tegen${p.foutenDoorBewaking ? '; scriptfouten op dit scherm zijn daarom niet beoordeeld' : ''}`);

  const net = [...new Set(scan.pages.flatMap((p) => p.eigenNetwerk))];
  if (net.length) unchecked.push(`${net.join(', ')}: niet bereikbaar vanaf het netwerk van de keurder. Wat de portal daar ophaalt (bv. kaartbeelden), is niet beoordeeld`);
  if (scan.portaal.nietGeopend.length) unchecked.push(`menu-items die de tool uit voorzichtigheid niet opende: ${scan.portaal.nietGeopend.join(', ')}`);

  const lees = (f) => { try { return JSON.parse(fs.readFileSync(path.join(hostDir, previous, f), 'utf8')); } catch { return null; } };
  const vorigeScan = previous && lees('scan.json');
  const compared = compare(findings, previous ? lees('bevindingen.json') : null);
  fs.mkdirSync(runDir, { recursive: true });
  const schrijf = (f, d) => fs.writeFileSync(path.join(runDir, f), typeof d === 'string' ? d : JSON.stringify(d, null, 2));
  schrijf('scan.json', scan); schrijf('testcases.json', cases); schrijf('bevindingen.json', findings); schrijf('bevindingen.csv', norm.csvBijlage(compared.current.concat(compared.fixed), scan.origin));
  schrijf('rapport.html', renderReport({ scan, cases, tests, compared, previousRun: vorigeScan?.scannedAt, unchecked, vorigeModus: vorigeScan?.modus || null }));
  await K.writeSummary(runDir, { scan, findings, tests, cases, previousScores: previous ? lees('scores.json') : null });
  await K.writeReportPdf(runDir);
  console.log(`\nKlaar. ${scan.pages.length} schermen, ${findings.length} bevindingen${previous ? `, ${compared.fixed.length} hersteld sinds vorige keuring` : ''}.\nRapport: ${path.join(runDir, 'rapport.pdf')}\nSamenvatting: ${path.join(runDir, 'samenvatting.pdf')}`);
  if (scan.portaal.geblokkeerd.length) console.log(`Tegengehouden verzoeken: ${scan.portaal.geblokkeerd.slice(0, 8).join(', ')}`);
  return { runDir, findings, tests, cases, scan };
}

module.exports = { runPortaal, portaalScan, portaalTests, portaalBevindingen, schoonAdres, schoon };

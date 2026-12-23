// Stap 1: volledige scan van een website met Playwright.
// Volgt alleen interne links, respecteert robots.txt, verstuurt nooit formulieren.
const { chromium, request: pwRequest } = require('playwright');
const tls = require('tls');
const apiLog = require('./api');
const { herkenDiensten } = require('./sitetype');
const wettelijk = require('./wettelijk');
const externeLinks = require('./externelinks');

const UA = 'Websitekeuring-demo/0.1 (+toestemming eigenaar)';
// Webshop-veiligheid: links die iets in een mandje leggen, afrekenen, inloggen of uitloggen worden niet gevolgd.
const SKIP_ACTION = /([?&](add-to-cart|add_to_cart|remove_item|action|wc-ajax|logout|empty-cart|orderby|filter_|min_price|max_price)=)|\/(cart|winkelmand|winkelwagen|checkout|afrekenen|kassa|my-account|mijn-account|account|login|inloggen|wp-admin|wp-login\.php|wp-json|feed)(\/|$)/i;
// Interne taakpagina's (cron, import, synchronisatie) worden niet geopend: een bezoek kan een zware taak starten.
const SKIP_TASK = /(cron|wp-cron|sync|import)[-_./]?/i;
const SKIP_EXT = /\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|pptx?|mp3|mp4|mov|ics|xml)$/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function normalize(href, base) {
  try {
    const u = new URL(href, base);
    if (!/^https?:$/.test(u.protocol)) return null;
    u.hash = '';
    return u.toString();
  } catch { return null; }
}

async function robotsRules(api, origin) {
  try {
    const res = await api.get(origin + '/robots.txt', { timeout: 10000 });
    if (!res.ok()) return { rules: [], sitemaps: [] };
    const rules = []; const sitemaps = []; let applies = false;
    for (const raw of (await res.text()).split('\n')) {
      const line = raw.split('#')[0].trim(); const [k, ...v] = line.split(':'); const val = v.join(':').trim();
      if (/^sitemap$/i.test(k) && val) sitemaps.push(val);
      if (/^user-agent$/i.test(k)) applies = val === '*';
      else if (applies && /^disallow$/i.test(k) && val) rules.push(val);
    }
    return { rules, sitemaps };
  } catch { return { rules: [], sitemaps: [] }; }
}

async function sitemapUrls(api, origin, listed, report) {
  const found = new Set(); const queue = [...new Set([...listed, origin + '/sitemap.xml'])];
  while (queue.length && found.size < 2000) {
    const sm = queue.shift();
    try {
      const res = await api.get(sm, { timeout: 15000 });
      const xml = res.ok() ? await res.text() : '';
      const isXml = /<(urlset|sitemapindex)/i.test(xml);
      report.push({ url: sm, status: res.status(), ok: res.ok() && isXml, listedInRobots: listed.includes(sm) });
      if (!isXml) continue;
      const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
      if (/<sitemapindex/i.test(xml)) queue.push(...locs.slice(0, 20)); else locs.forEach((l) => found.add(l));
    } catch (e) { report.push({ url: sm, status: 0, ok: false, error: e.message.split('\n')[0], listedInRobots: listed.includes(sm) }); }
  }
  return [...found];
}

function certInfo(host) {
  return new Promise((resolve) => {
    const s = tls.connect({ host, port: 443, servername: host, timeout: 10000 }, () => {
      const c = s.getPeerCertificate(); s.end();
      const validTo = new Date(c.valid_to);
      resolve({ host, issuer: c.issuer && (c.issuer.O || c.issuer.CN), validTo: validTo.toISOString(),
        daysLeft: Math.floor((validTo - Date.now()) / 86400000), authorized: s.authorized });
    });
    s.on('error', (e) => resolve({ host, error: e.message }));
    s.on('timeout', () => { s.destroy(); resolve({ host, error: 'timeout' }); });
  });
}

// Stuurt http://… door naar https? Zonder `api` maakt de functie zelf een verbinding.
async function httpsDoorverwijzing(start, api) {
  const eigen = api ? null : await pwRequest.newContext({ userAgent: UA, ...(process.env.HTTPS_PROXY || process.env.https_proxy ? { proxy: { server: process.env.HTTPS_PROXY || process.env.https_proxy } } : {}) });
  try {
    const r = await (api || eigen).get('http://' + start.host + '/', { maxRedirects: 0, timeout: 10000 });
    const loc = r.headers()['location'] || '';
    return { status: r.status(), location: loc, ok: r.status() >= 300 && r.status() < 400 && loc.startsWith('https://') };
  } catch (e) { return { error: e.message.split('\n')[0] }; } finally { if (eigen) await eigen.dispose(); }
}

function detectPlatform(t) {
  const P = [[/myportfolio\.com/i, 'Adobe Portfolio', true], [/wixstatic|wix\.com/i, 'Wix', true], [/squarespace/i, 'Squarespace', true], [/shopify/i, 'Shopify', true],
    [/webflow/i, 'Webflow', true], [/wp-content|wordpress/i, 'WordPress', false], [/joomla|\/media\/com_/i, 'Joomla', false], [/drupal/i, 'Drupal', false]];
  const m = P.find(([re]) => re.test(t)); return m ? { naam: m[1], gehost: m[2] } : null;
}

async function scan(startUrl, opts = {}) {
  const maxPages = opts.maxPages || 100;
  const delay = opts.delayMs ?? 300;
  const start = new URL(startUrl); const origin = start.origin;
  const proxyUrl = /^(localhost|127\.|\[::1\])/.test(new URL(startUrl).hostname) ? null : (process.env.HTTPS_PROXY || process.env.https_proxy);
  const api = await pwRequest.newContext({ userAgent: UA, ignoreHTTPSErrors: true, ...(proxyUrl ? { proxy: { server: proxyUrl } } : {}) });
  const robots = await robotsRules(api, origin); const disallow = robots.rules;
  const bare = (h) => h.replace(/^www\./, '');
  // www.domein.be en domein.be gelden als dezelfde site; links worden naar het startdomein herschreven.
  const sameSite = (u) => { const x = new URL(u); if (x.host !== start.host && bare(x.host) === bare(start.host) && x.protocol === start.protocol) x.host = start.host; return x.toString(); };
  const taskPages = new Set();
  const allowed = (url) => { const u = new URL(url); if (u.origin === origin && SKIP_TASK.test(u.pathname)) { taskPages.add(u.toString()); return false; } return u.origin === origin && !disallow.some((d) => u.pathname.startsWith(d)) && !SKIP_EXT.test(u.pathname) && !SKIP_ACTION.test(u.pathname + u.search); };

  const sitemapReport = [];
  const sitemap = (await sitemapUrls(api, origin, robots.sitemaps, sitemapReport)).map(sameSite).filter((u) => { try { return allowed(u); } catch { return false; } });
  const seen = new Set([normalize(startUrl), ...sitemap.map((u) => normalize(u)).filter(Boolean)]); const queue = [...seen];
  // Privacy-, voorwaarden- en retourpagina's uit de sitemap meteen na de startpagina bekijken.
  { const jur = queue.slice(1).filter((u) => wettelijk.isJuridischeLink('', u)); queue.splice(1, queue.length, ...jur, ...queue.slice(1).filter((u) => !jur.includes(u))); }
  const sectionCap = opts.sectionCap || 25; const sectionCount = new Map(); const skippedBySection = new Map();
  const linkRefs = new Map(); // doel -> [{from, text}]
  const pages = [];

  const browser = await chromium.launch();
  const context = await browser.newContext({ userAgent: UA, ignoreHTTPSErrors: true });
  // Veiligheid: de scan doet alleen GET-verzoeken.
  await context.route('**/*', (route) => (route.request().method() === 'GET' || route.request().method() === 'HEAD') ? route.continue() : route.abort());

  while (queue.length && pages.length < maxPages) {
    const url = queue.shift();
    const page = await context.newPage();
    const rec = { url, consoleErrors: [], pageErrors: [], failedResources: [], mixedContent: [], api: [], externeApi: [], derden: [], derdenFout: [] };
    const apiReads = []; // API-antwoorden die de browser zelf opvraagt: alleen veldnamen bewaren, geen waarden
    page.on('console', (m) => { if (m.type() === 'error') rec.consoleErrors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => rec.pageErrors.push(String(e.message).slice(0, 300)));
    page.on('response', (r) => {
      const req = r.request();
      if (req.isNavigationRequest() && req.frame() === page.mainFrame()) return;
      if (r.status() >= 400) rec.failedResources.push({ url: r.url(), status: r.status(), type: req.resourceType() });
      const ct = r.headers()['content-type'] || '';
      let same = false; try { same = bare(new URL(r.url()).hostname) === bare(start.hostname); } catch { /* geen */ } // www. en zonder www. zijn dezelfde site
      if (same && rec.api.length < 20 && (['xhr', 'fetch'].includes(req.resourceType()) || /json/.test(ct)) && !/javascript|html|css/.test(ct)) {
        apiReads.push(r.body().then((b) => { if (b.length < 2e6) rec.api.push(apiLog.summarize({ url: r.url(), method: req.method(), status: r.status(), headers: r.headers(), body: b.toString('utf8'), page: url, origin })); }).catch(() => {}));
      }
    });
    page.on('requestfailed', (req) => {
      // Script van een dienst dat niet laadde (bv. geblokkeerd op de meetlocatie): dan is "meet vóór toestemming" niet te beoordelen.
      { const d = req.method() === 'GET' ? wettelijk.herkenDienst(req.url()) : null; if (d && !d.meet && !rec.derdenFout.includes(d.id)) rec.derdenFout.push(d.id); } if (!/ERR_ABORTED/.test(req.failure()?.errorText || '')) rec.failedResources.push({ url: req.url(), status: 0, type: req.resourceType(), error: req.failure()?.errorText }); });
    page.on('request', (req) => {
      // Diensten van derden (statistieken, advertenties, video's): alleen welke dienst en of er gegevens vertrokken.
      // Ook verzoeken die de crawl daarna blokkeert (bv. een POST van een meetscript) tellen: de site probeerde ze te versturen.
      { const d = wettelijk.herkenDienst(req.url()); if (d && rec.derden.length < 40 && !rec.derden.some((x) => x.id === d.id && x.meet === d.meet)) rec.derden.push(d); }
      if (start.protocol === 'https:' && req.url().startsWith('http://')) rec.mixedContent.push(req.url());
      // Externe diensten die de browser aanroept (kaart, nieuwsbrief, reservatie): alleen dienst en sleutelnamen
      // Scripts alleen als ze een sleutel meekrijgen (bv. een kaart); gewone bibliotheken en lettertypes zijn geen koppeling.
      if (['xhr', 'fetch', 'script'].includes(req.resourceType()) && rec.externeApi.length < 20) { try { const e = apiLog.externCall(req.url(), start.hostname); if (e && (req.resourceType() !== 'script' || e.sleutels.length)) rec.externeApi.push(e); } catch { /* geen */ } }
    });

    const t0 = Date.now();
    try {
      const res = await page.goto(url, { waitUntil: 'load', timeout: 30000 });
      rec.loadMs = Date.now() - t0;
      rec.status = res ? res.status() : 0;
      rec.finalUrl = page.url();
      if (pages.length === 0 && res) rec.headers = await res.allHeaders();
      await page.waitForLoadState('networkidle', { timeout: 2500 }).catch(() => {});
      const info = await page.evaluate(() => {
        const txt = (el) => (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 80);
        const inNav = (el) => !!el.closest('nav, header, [role=navigation]');
        return {
          title: document.title,
          h1: [...document.querySelectorAll('h1')].map(txt).slice(0, 3),
          links: [...document.querySelectorAll('a[href]')].map((a) => ({ href: a.href, text: txt(a), nav: inNav(a) })),
          images: [...document.querySelectorAll('img')].map((i) => ({ src: i.currentSrc || i.src, broken: i.complete && i.naturalWidth === 0 && i.loading !== 'lazy' && !!(i.currentSrc || i.src), alt: i.getAttribute('alt') })),
          forms: [...document.querySelectorAll('form')].map((f, idx) => ({
            index: idx, id: f.id || null, cls: f.className || '', action: f.getAttribute('action') || '', method: (f.getAttribute('method') || 'get').toLowerCase(), methodAttr: f.getAttribute('method'),
            role: f.getAttribute('role'), novalidate: f.noValidate,
            fields: [...f.querySelectorAll('input, textarea, select')].filter((e) => !['hidden', 'submit', 'button'].includes(e.type))
              .map((e) => ({ tag: e.tagName.toLowerCase(), type: e.type, name: e.name || e.id || '', required: e.required || e.getAttribute('aria-required') === 'true' })),
            submitText: txt(f.querySelector('button, input[type=submit]') || f),
          })),
          buttons: [...document.querySelectorAll('button, a.button, [role=button], input[type=submit]')].map(txt).filter(Boolean).slice(0, 50),
          hasTel: !!document.querySelector('a[href^="tel:"]') || /(\+32|0\d{1,2})[\s./]?\d{2,3}[\s./]?\d{2}[\s./]?\d{2}/.test(document.body.innerText),
          hasMail: !!document.querySelector('a[href^="mailto:"]') || /[\w.-]+@[\w-]+\.[\w.]+/.test(document.body.innerText),
          words: document.body.innerText.trim().split(/\s+/).filter(Boolean).length,
          generator: document.querySelector('meta[name=generator]')?.content || '',
          // Signalen voor het sitetype (webshop, reservatie, offerte): klasse van body, ingebedde diensten,
          // knoppen en links met een duidelijke actie en enkele kernwoorden uit de tekst.
          bodyClass: String(document.body.className || '').slice(0, 300),
          iframes: [...document.querySelectorAll('iframe[src]')].map((f) => f.src).slice(0, 10),
          ctas: [...document.querySelectorAll('a[href], button, [role=button], input[type=submit]')]
            .map((e) => ({ text: txt(e), href: e.href || '' }))
            .filter((x) => /winkelmand|winkelwagen|mandje|\bcart\b|afrekenen|checkout|kassa|bestel|koop|shop|winkel|reserv|boek|booking|afspraak|tickets?|offerte|prijsaanvraag|prijsopgave|bestek|vrijblijvend/i.test(x.text + ' ' + x.href))
            .slice(0, 40),
          kernwoorden: [...new Set((document.body.innerText.toLowerCase().match(/afhalen|afhaling|click\s*(&|and|en)\s*collect|levering|verzendkosten|winkelmandje|in mandje|reserveren|reservatie|reservering|beschikbaarheid|afspraak maken|tickets|offerte|prijsaanvraag|prijsofferte|vrijblijvend|bestek|gratis verplaatsing/g) || []).map((w) => w.replace(/\s+/g, ' ')))],
          // Artikels (blog, nieuws): is deze pagina zelf een artikel, hoeveel artikels met een datum staan erop, en welke RSS-feed.
          artikel: (() => {
            const types = []; const lees = (x) => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) return x.forEach(lees); types.push(...[].concat(x['@type'] || [])); lees(x['@graph']); };
            for (const s of document.querySelectorAll('script[type="application/ld+json"]')) { try { lees(JSON.parse(s.textContent)); } catch { /* ongeldig */ } }
            const lijst = [...document.querySelectorAll('article')].filter((a) => a.querySelector('a[href]') && (a.querySelector('time') || /\b\d{1,2}[ ./-]([a-z]{3,9}\.?|\d{1,2})[ ./-]\d{4}\b/i.test(a.innerText))).length;
            return { isArtikel: types.some((t) => /^(Article|NewsArticle|BlogPosting|ReportageNewsArticle)$/.test(t)) || !!document.querySelector('meta[property="article:published_time"]') || /\bsingle-post\b/.test(document.body.className),
              lijst, rss: [...document.querySelectorAll('link[rel~=alternate][type="application/rss+xml"], link[rel~=alternate][type="application/atom+xml"]')].map((l) => l.href).slice(0, 3) };
          })(),
          // Hoeveel plaatsen het menu heeft, ook links naar een deel van dezelfde pagina (#diensten); de link naar de startpagina telt niet.
          menuItems: new Set([...document.querySelectorAll('a[href]')].filter((a) => inNav(a) && !/^(tel|mailto):/.test(a.href)).map((a) => a.href.replace(location.origin, '')).filter((h) => h !== '/' && h !== '#' && h !== location.pathname)).size,
          html: [...document.querySelectorAll('script[src], link[href]')].map((e) => e.src || e.href).join(' ').slice(0, 5000),
        };
      });
      if (pages.length === 0) rec.platform = detectPlatform(info.generator + ' ' + info.html);
      Object.assign(rec, { title: info.title, h1: info.h1, images: info.images, forms: info.forms, buttons: info.buttons, hasTel: info.hasTel, hasMail: info.hasMail, words: info.words, artikel: info.artikel, menuItems: info.menuItems,
        bodyClass: info.bodyClass, iframes: info.iframes, ctas: info.ctas.map((x) => ({ text: x.text, href: normalize(x.href, url) })), kernwoorden: info.kernwoorden, diensten: herkenDiensten(info.html + ' ' + info.iframes.join(' ') + ' ' + info.bodyClass) });
      // Privacy en wettelijke vermeldingen: links, ondernemingsnummer, adres, cookiebanner, toegankelijkheid (alleen lezen).
      if (rec.status < 400) rec.wet = await page.evaluate(wettelijk.paginaSignalen).catch(() => null);
      rec.navLinks = info.links.filter((l) => l.nav).map((l) => ({ href: normalize(l.href), text: l.text })).filter((l) => l.href);
      rec.links = [];
      // Links op een foutpagina (404, 500) worden niet gevolgd: die horen niet bij de echte site.
      for (const l of (rec.status < 400 ? info.links : [])) {
        let n = normalize(l.href, url); if (!n) continue; n = sameSite(n);
        rec.links.push(n);
        if (!linkRefs.has(n)) linkRefs.set(n, []);
        if (linkRefs.get(n).length < 5) linkRefs.get(n).push({ from: url, text: l.text });
        if (seen.has(n) && wettelijk.isJuridischeLink(l.text, n)) { const i = queue.indexOf(n); if (i > 0) { queue.splice(i, 1); queue.unshift(n); } }
        if (!seen.has(n) && allowed(n)) {
          seen.add(n);
          // Privacy-, voorwaarden- en retourpagina's eerst bekijken, zodat ze ook bij een kleine paginalimiet in de keuring zitten.
          if (wettelijk.isJuridischeLink(l.text, n)) { queue.unshift(n); continue; }
          // Steekproef: per sectie (eerste padsegment, bv. /product/) hoogstens sectionCap pagina's.
          const sec = new URL(n).pathname.split('/')[1] || '';
          const cnt = (sectionCount.get(sec) || 0) + 1; sectionCount.set(sec, cnt);
          if (sec && cnt > sectionCap) { skippedBySection.set(sec, (skippedBySection.get(sec) || 0) + 1); continue; }
          queue.push(n);
        }
      }
      rec.links = [...new Set(rec.links)];
    } catch (e) {
      rec.loadMs = Date.now() - t0; rec.status = 0; rec.error = e.message.split('\n')[0];
    }
    await Promise.all(apiReads);
    pages.push(rec);
    if (opts.onPage) opts.onPage(rec, pages.length, queue.length);
    await page.close();
    await sleep(delay);
  }
  // Cookies die de site zette zonder dat er op een banner geklikt werd: alleen naam en domein, nooit de waarde.
  const cookies = (await context.cookies().catch(() => [])).map((c) => ({ name: c.name, domain: c.domain, sessie: c.expires === -1 }));
  // Links naar andere websites: komt de bezoeker nog op de bedoelde site (geen overgenomen domein, geen pornosite)?
  let extern = { links: [], overgeslagen: 0 };
  if (opts.externeLinks !== false) {
    if (opts.onFase) opts.onFase('Links naar andere websites nakijken');
    extern = await externeLinks.controleer(browser, linkRefs, start.hostname, { max: opts.maxExterneLinks ?? 30, onLink: opts.onExterneLink, proxy: process.env.HTTPS_PROXY || process.env.https_proxy }).catch((e) => ({ links: [], overgeslagen: 0, fout: e.message }));
  }
  await browser.close();

  // Links controleren die niet als pagina zijn bezocht (bestanden, externe links, pagina's boven de limiet).
  const pageStatus = new Map(pages.map((p) => [p.url, p.status]));
  const linkChecks = []; let extraChecks = 0; let nietGecontroleerdeLinks = 0;
  for (const [target, refs] of linkRefs) {
    if (pageStatus.has(target)) { linkChecks.push({ target, status: pageStatus.get(target), refs, internal: true }); continue; }
    const internal = bare(new URL(target).hostname) === bare(start.hostname);
    if (!internal && !opts.external) continue;
    if (SKIP_ACTION.test(new URL(target).pathname + new URL(target).search) || (new URL(target).origin === origin && SKIP_TASK.test(new URL(target).pathname))) continue;
    if (new URL(target).origin === origin && disallow.some((d) => new URL(target).pathname.startsWith(d))) continue;
    // Veilige versie: hoogstens zoveel extra links controleren, zodat een kleine server weinig verzoeken krijgt.
    if (opts.maxLinkChecks != null && extraChecks >= opts.maxLinkChecks) { nietGecontroleerdeLinks++; continue; }
    extraChecks++;
    let status = 0, error;
    try {
      let r = await api.head(target, { timeout: 15000, maxRedirects: 5 });
      if (r.status() >= 400) r = await api.get(target, { timeout: 15000, maxRedirects: 5 });
      status = r.status();
    } catch (e) {
      error = e.message.split('\n')[0];
      try { await sleep(1000); const r = await api.get(target, { timeout: 20000, maxRedirects: 5 }); status = r.status(); error = undefined; } catch { /* blijft onbereikbaar */ }
    }
    linkChecks.push({ target, status, error, refs, internal });
    await sleep(internal ? delay : 100);
  }

  // HTTP naar HTTPS doorverwijzing en certificaat.
  let httpsRedirect = null, cert = null;
  if (start.protocol === 'https:') {
    cert = await certInfo(start.hostname);
    if (process.env.HTTPS_PROXY || process.env.https_proxy) cert.viaProxy = true; // een proxy kan het certificaat vervangen
    httpsRedirect = await httpsDoorverwijzing(start, api);
  }
  await api.dispose();

  const result = { startUrl, origin, scannedAt: new Date().toISOString(), maxPages, robotsDisallow: disallow,
    sitemapCount: sitemap.length, sitemaps: sitemapReport, steekproef: Object.fromEntries(skippedBySection), sectionCap, platform: pages[0]?.platform || null, taskPages: [...taskPages], pages, linkChecks, nietGecontroleerdeLinks, externeLinks: extern, cert, httpsRedirect, truncated: queue.length > 0, queued: queue.length, cookies };
  result.wettelijk = wettelijk.analyseer(result);
  return result;
}

module.exports = { scan, certInfo, httpsDoorverwijzing };

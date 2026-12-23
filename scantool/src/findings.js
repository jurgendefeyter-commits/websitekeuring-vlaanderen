// Zet scan- en testresultaten om in bevindingen met een vaste sleutel,
// zodat een herkeuring kan tonen wat hersteld, open of nieuw is.
const { L, W, G, V } = require('./taal');
const path = require('path');
const wettelijk = require('./wettelijk');
const { hoofddomein } = require('./externelinks');

const IMPACT = {
  menu: 'Niet alle menu-items werken foutloos. Bezoekers die via het menu navigeren, lopen tegen een fout aan.',
  'formulier-validatie': 'Het formulier laat lege inzendingen door. U kunt lege of onvolledige aanvragen ontvangen, of de inzending loopt fout.',
  zoeken: 'De zoekfunctie geeft geen bruikbaar resultaat. Bezoekers die iets zoeken, vinden niets.',
  contactgegevens: 'Bezoekers vinden op de startpagina geen telefoonnummer of e-mailadres.',
  'eigen-tekst': 'Een pagina die u belangrijk vindt, toont niet wat ze hoort te tonen.',
  'eigen-pagina': 'Een pagina die u belangrijk vindt, werkt niet.',
};
const IMPACT_REIS = {
  'webshop-zoeken': 'Een klant die in de webshop een product zoekt, vindt het niet.',
  'webshop-bestellen': 'Een klant raakt in de webshop niet tot aan de kassa. Dat kost rechtstreeks verkoop.',
  'webshop-bestellen-veilig': 'In de webshop werkt de bestelknop, het mandje of de kassa niet. Dat kost rechtstreeks verkoop.',
  reservatie: 'Een klant die wil reserveren, raakt niet tot aan het bevestigen van de reservatie.',
  offerte: 'Een klant die een offerte wil aanvragen, kan het aanvraagformulier niet volledig invullen.',
  contact: 'Een bezoeker vindt via het menu niet hoe hij of zij u kan bereiken.',
  'inhoud-artikel': 'Een lezer kan een artikel niet openen of lezen.',
  'inhoud-datum': 'Bij een artikel staat geen datum. Lezers weten niet of de informatie nog klopt.',
  'inhoud-zoeken': 'Wie een artikel zoekt, vindt het niet.',
  'inhoud-rss': 'De RSS-feed werkt niet. Lezers en diensten die uw site volgen, krijgen geen nieuwe artikels.',
  'landing-knop': 'Op een gsm ziet een bezoeker niet meteen wat hij of zij kan doen. Een deel haakt dan af.',
  'landing-formulier': 'Een bezoeker kan het formulier niet volledig invullen. De pagina mist dan haar doel.',
  'landing-campagne': 'Een link uit een advertentie of nieuwsbrief komt niet goed aan. U kunt uw campagne dan niet meten, of bezoekers zien een andere pagina.',
  'portfolio-project': 'Een bezoeker kan een project niet openen of ziet de beelden niet.',
  'gsm-menu': 'Op een gsm werkt het menu niet goed. Meer dan de helft van de bezoekers gebruikt een gsm.',
};

const strip = (s) => String(s || '').replace(/\u001b\[[0-9;]*m/g, '');
const rel = (u, origin) => (u && u.startsWith(origin) ? u.slice(origin.length) || '/' : u);

// Brede toelatingen in een Content-Security-Policy: wat de bescherming grotendeels opheft.
function cspZwak(beleid) {
  const uit = [];
  for (const deel of String(beleid || '').split(';')) {
    const [naam, ...bronnen] = deel.trim().split(/\s+/); if (!naam || !bronnen.length) continue;
    if (bronnen.some((b) => /^(https?:|\*)$/i.test(b)) && /^(default|script|connect|img|frame|object|style|font|media|worker)-src$/i.test(naam)) uit.push(L`${naam} laat elk ${bronnen.includes('*') ? 'adres' : 'https-adres'} toe`);
    if (bronnen.includes("'unsafe-inline'") && /^(default|script|style)-src$/i.test(naam)) uit.push(L`${naam} staat 'unsafe-inline' toe`);
    if (bronnen.includes("'unsafe-eval'") && /^(default|script)-src$/i.test(naam)) uit.push(L`${naam} staat 'unsafe-eval' toe`);
  }
  return uit;
}

function testResults(json) {
  const out = [];
  const walk = (suite) => {
    for (const spec of suite.specs || []) for (const t of spec.tests || []) {
      const r = t.results?.[t.results.length - 1] || {};
      const msgs = (r.errors || []).map((e) => strip(e.message).replace(/^Error:\s*/, '').split('\n')[0]).filter(Boolean);
      out.push({ title: spec.title, id: spec.title.split(' ')[0], status: r.status || t.status, durationMs: r.duration,
        errors: [...new Set(msgs)], notes: [...(t.annotations || []), ...(r.annotations || [])].filter((a) => a.type === 'niet-te-beoordelen').map((a) => a.description).filter((v, i, a) => a.indexOf(v) === i), screenshot: (r.attachments || []).find((a) => a.name === 'screenshot')?.path,
        steps: (r.steps || []).map((s) => ({ title: s.title, ok: !s.error })) });
    }
    (suite.suites || []).forEach(walk);
  };
  (json?.suites || []).forEach(walk);
  return out;
}

function buildFindings(scan, cases, tests, runDir) {
  const F = []; const o = scan.origin;
  const add = (f) => F.push(f);
  const unchecked = new Set(); const missing = new Map();

  const isTask = (u) => /(cron|wp-cron|sync|import)[-_./]?/i.test(new URL(u).pathname);
  const tasks = [...new Set([...(scan.taskPages || []), ...scan.pages.filter((p) => isTask(p.url)).map((p) => p.url)])];
  const inSitemap = (scan.sitemapCount || 0) > 0;
  if (tasks.length) add({ key: 'taakpaginas', prioriteit: 'hoog', categorie: 'Beveiliging', pagina: `${tasks.length} pagina's`, aantal: tasks.length,
    klant: `Er ${tasks.length === 1 ? 'is een interne taakpagina' : `zijn ${tasks.length} interne taakpagina's`} (bv. voor het bijwerken van producten) publiek bereikbaar${inSitemap ? ' en vindbaar via de sitemap' : ''}. Iedereen kan zo een zware taak op uw website starten.`,
    webbouwer: tasks.map((u) => rel(u, o)).join(', ') + '. Afschermen (geheime sleutel, IP-beperking of server-cron) en uit de sitemap halen.' });
  const isAdmin = (u) => /\/(phpmyadmin|adminer|install(\.php)?|setup(\.php)?|phpinfo(\.php)?|server-status|\.env|\.git)(\/|$)/i.test(new URL(u).pathname);
  const admins = scan.pages.filter((p) => p.status && p.status < 400 && isAdmin(p.url));
  if (admins.length) add({ key: 'beheerpaginas', prioriteit: 'hoog', categorie: 'Beveiliging', pagina: `${admins.length} pagina's`, aantal: admins.length,
    klant: 'Er zijn beheer- of installatiepagina\'s publiek bereikbaar. Daarmee kan een buitenstaander mogelijk gegevens zien of de site aanpassen.', webbouwer: admins.map((p) => rel(p.url, o)).join(', ') });
  for (const p of scan.pages) {
    const pg = rel(p.url, o);
    if (isTask(p.url) || isAdmin(p.url)) continue;
    if (!p.status || p.status >= 500) add({ key: `pagina-fout|${pg}`, prioriteit: 'hoog', categorie: 'Pagina',
      klant: L`De pagina ${pg} geeft een foutmelding in plaats van inhoud.`, pagina: pg, webbouwer: `HTTP ${p.status || L`geen antwoord`}${p.error ? ' · ' + p.error : ''}` });
    const jsErr = [...new Set([...p.pageErrors, ...p.consoleErrors.filter((m) => !/Failed to load resource/.test(m))])];
    if (jsErr.length) add({ key: `script|${pg}`, prioriteit: 'middel', categorie: 'Browserfout',
      klant: L`Op ${pg} loopt een script vast. Een onderdeel van de pagina werkt mogelijk niet.`, pagina: pg, webbouwer: jsErr.slice(0, 3).join(' | ') });

    if (!p.status || p.status >= 400) continue; // bestanden van een foutpagina tellen niet apart
    for (const r of p.failedResources) {
      if (!r.status && !r.url.startsWith(o)) { unchecked.add(new URL(r.url).hostname); continue; } // externe dienst niet bereikbaar vanaf de meetlocatie
      const kind = r.type === 'image' ? 'afbeelding' : ['script', 'stylesheet', 'font'].includes(r.type) ? r.type : null;
      if (!kind) continue;
      if (!missing.has(kind)) missing.set(kind, new Map());
      const m = missing.get(kind); const u = rel(r.url.split('?')[0], o);
      if (!m.has(u)) m.set(u, { status: r.status || r.error, pages: new Set() }); m.get(u).pages.add(pg);
    }
    if (p.mixedContent.length) add({ key: `mixed|${pg}`, prioriteit: 'middel', categorie: 'Beveiliging',
      klant: L`Op ${pg} wordt inhoud via een onbeveiligde verbinding geladen; browsers kunnen dit blokkeren.`, pagina: pg, webbouwer: p.mixedContent.slice(0, 3).join(', ') });
  }

  const slow = scan.pages.filter((p) => p.loadMs > 3000 && p.status && p.status < 400 && !isTask(p.url));
  if (slow.length) {
    const avg = slow.reduce((a, p) => a + p.loadMs, 0) / slow.length / 1000;
    add({ key: 'traag', prioriteit: 'middel', categorie: 'Snelheid', pagina: slow.length === 1 ? rel(slow[0].url, o) : `${slow.length} pagina's`,
      klant: slow.length === 1 ? `De pagina ${rel(slow[0].url, o)} laadt traag (${avg.toFixed(1)} s). Veel bezoekers haken af na ongeveer 3 seconden.`
        : `${slow.length} pagina's laden traag (gemiddeld ${avg.toFixed(1)} s). Veel bezoekers haken af na ongeveer 3 seconden.`,
      webbouwer: 'Laadtijd tot load-event: ' + slow.sort((a, b) => b.loadMs - a.loadMs).map((p) => `${rel(p.url, o)} ${p.loadMs} ms`).join(', ') });
  }
  const KIND = { afbeelding: ['Afbeelding', 'afbeelding', 'afbeeldingen'], script: ['Bestand', 'script', 'scripts'], stylesheet: ['Bestand', 'opmaakbestand', 'opmaakbestanden'], font: ['Bestand', 'lettertype', 'lettertypes'] };
  for (const [kind, m] of missing) {
    const [cat, one, many] = KIND[kind]; const pages = new Set([...m.values()].flatMap((x) => [...x.pages]));
    const list = [...m].slice(0, 6).map(([u, x]) => `${u} (HTTP ${x.status})`).join(', ') + (m.size > 6 ? L` en ${m.size - 6} meer` : '');
    add({ key: `ontbreekt|${kind}`, prioriteit: 'middel', categorie: cat, pagina: pages.size === 1 ? [...pages][0] : L`${pages.size} pagina's`,
      klant: m.size === 1 ? L`Een ${one} ontbreekt op ${pages.size === 1 ? [...pages][0] : pages.size + L` pagina's`}.` : L`${m.size} ${many} ontbreken, op ${pages.size} pagina's.${kind === 'afbeelding' ? '' : L` De opmaak of werking kan daardoor afwijken.`}`,
      webbouwer: list, aantal: m.size });
  }
  for (const l of scan.linkChecks) {
    if (l.status && l.status < 400) continue;
    if (!l.internal && !l.status) { unchecked.add(new URL(l.target).hostname); continue; }
    if (/^\+?\d[\d.]*$/.test(new URL(l.target).hostname) && !/^\d+\.\d+\.\d+\.\d+$/.test(new URL(l.target).hostname)) {
      if (!F.some((f) => f.key === 'tel-link')) add({ key: 'tel-link', prioriteit: 'middel', categorie: 'Klantcontact', pagina: rel(l.refs[0].from, o),
        klant: `Wie op het telefoonnummer "${l.refs[0].text}" klikt, krijgt een foutpagina in plaats van te kunnen bellen.`,
        webbouwer: `Link is ${l.target} in plaats van tel:${new URL(l.target).hostname}. Gelinkt vanaf: ${l.refs.map((r) => rel(r.from, o)).join(', ')}` });
      continue;
    }
    if (!l.internal && [401, 403, 429, 999].includes(l.status)) { unchecked.add(new URL(l.target).hostname + ' (weigert automatische controles)'); continue; }
    if (l.internal && !l.status) { unchecked.add(`${rel(l.target, o)} (niet bereikbaar tijdens de meting)`); continue; }
    const from = l.refs.map((r) => `${rel(r.from, o)}${r.text ? ` ("${r.text}")` : ''}`).join(', ');
    const seg = decodeURIComponent(new URL(l.target).pathname.replace(/\/$/, '').split('/').pop() || '/');
    const gk = `link|${seg}`;
    const prev = F.find((f) => f.key === gk);
    if (prev) { prev.aantal = (prev.aantal || 1) + 1; prev.webbouwer += ` | ${rel(l.target, o)} (vanaf ${rel(l.refs[0].from, o)})`;
      prev.klant = `Bezoekers die op "${l.refs[0].text || seg}" klikken, komen op een foutpagina. Dit gebeurt op ${prev.aantal} plaatsen.`; continue; }
    add({ key: gk, prioriteit: l.internal ? 'middel' : 'laag', categorie: l.internal ? 'Dode link' : 'Externe link',
      klant: `Bezoekers die op "${l.refs[0].text || rel(l.target, o)}" klikken, komen op een foutpagina.`, pagina: rel(l.refs[0].from, o),
      webbouwer: `Doel ${rel(l.target, o)} geeft HTTP ${l.status || l.error}. Gelinkt vanaf: ${from}` });
  }

  // Links naar andere websites die niet (meer) naar de bedoelde site leiden: overgenomen domein, te koop, andere site.
  const ext = scan.externeLinks || { links: [] };
  for (const l of ext.links || []) {
    const dom = hoofddomein(new URL(l.doel).hostname);
    const waar = l.refs.map((r) => `${rel(r.from, o)}${r.text ? ` ("${r.text}")` : ''}`).join(', ');
    const pagina = rel(l.refs[0]?.from || o, o); const tekst = l.refs[0]?.text || dom;
    const eind = l.eindUrl ? new URL(l.eindUrl).hostname : '';
    if (l.oordeel === 'ongepast') add({ key: `extern|ongepast|${dom}`, prioriteit: 'hoog', dringend: true, categorie: 'Externe link', pagina,
      titel: `Link naar ${dom} leidt naar ${l.naam}`,
      klant: `De link "${tekst}" leidt niet meer naar de bedoelde website, maar naar ${l.naam}. Waarschijnlijk heeft iemand anders de domeinnaam opgekocht. Bezoekers die erop klikken, zien dat onder uw naam.`,
      webbouwer: `Link ${l.doel} komt uit op ${eind}${l.status ? ` (HTTP ${l.status})` : ''}. Kenmerken: ${l.kenmerken.join(', ')}${l.viaHttps ? ' (via https nagekeken)' : ''}. Gelinkt vanaf: ${waar}. Link onmiddellijk verwijderen; de eigenaar van de gelinkte site vragen naar het juiste adres.` });
    else if (l.oordeel === 'geparkeerd') add({ key: `extern|geparkeerd|${dom}`, prioriteit: 'middel', categorie: 'Externe link', pagina,
      klant: `De link "${tekst}" leidt naar een domeinnaam die te koop staat of geparkeerd is. De bedoelde website bestaat daar niet meer, en wie de naam koopt, kan er om het even wat op zetten.`,
      webbouwer: `Link ${l.doel} komt uit op ${eind}. Kenmerken: ${l.kenmerken.join(', ')}. Gelinkt vanaf: ${waar}.` });
    else if (l.oordeel === 'ander-domein') add({ key: `extern|ander-domein|${dom}`, prioriteit: 'te beoordelen', zekerheid: 'aanwijzing', categorie: 'Externe link', pagina,
      klant: `De link "${tekst}" stuurt door naar een andere website (${eind}) dan vermeld. Dat kan normaal zijn (bv. na een naamswijziging), maar kijk na of het nog de bedoelde site is.`,
      webbouwer: `Link ${l.doel} komt uit op ${l.eindUrl}${l.titel ? ` (titel "${l.titel}")` : ''}. Gelinkt vanaf: ${waar}.` });
    else if (l.oordeel === 'onbereikbaar' && l.status >= 400 && ![401, 403, 405, 429, 999].includes(l.status) && !scan.linkChecks.some((c) => c.target === l.doel))
      add({ key: `link|${dom}`, prioriteit: 'laag', categorie: 'Externe link', pagina,
        klant: `Bezoekers die op "${tekst}" klikken, komen op een foutpagina.`, webbouwer: `Doel ${l.doel} geeft HTTP ${l.status}. Gelinkt vanaf: ${waar}` });
    else if (l.oordeel === 'onbereikbaar' && !l.status) unchecked.add(`${new URL(l.doel).hostname} (link naar andere website, niet bereikbaar vanaf de meetlocatie)`);
  }
  if (ext.overgeslagen) unchecked.add(`${ext.overgeslagen} andere externe domeinen: niet nagekeken (hoogstens 30 per keuring)`);

  const home = scan.pages[0];
  if (home && home.status < 400) {
    if (!home.hasTel && !home.hasMail && scan.pages.some((p) => p.hasTel || p.hasMail)) {
      const cp = scan.pages.find((p) => p.hasTel || p.hasMail);
      add({ key: 'home-contact', prioriteit: 'middel', categorie: 'Klantcontact', pagina: '/',
        klant: `Op de startpagina staan geen contactgegevens; bezoekers moeten die zelf zoeken (ze staan op ${rel(cp.url, o)}).`, webbouwer: `Geen tel:, mailto: of telefoon/e-mailpatroon op ${o}/` });
    }
    if (home.words < 30) add({ key: 'home-tekst', prioriteit: 'laag', categorie: 'Vindbaarheid', pagina: '/',
      klant: 'De startpagina bevat (bijna) geen tekst. Zoekmachines en bezoekers zien niet meteen wat u doet.', webbouwer: `${home.words} woorden, ${(home.h1 || []).length} h1-koppen, ${(home.navLinks || []).length} menulinks op ${o}/` });
  }
  const copies = scan.pages.filter((p) => p.status < 400 && /(^|\/)(kopie-van|copy-of|copie-de|test|draft|concept)[-/]?/i.test(new URL(p.url).pathname));
  if (copies.length) add({ key: 'kopiepaginas', prioriteit: 'laag', categorie: 'Vindbaarheid', pagina: `${copies.length} pagina's`, aantal: copies.length,
    klant: `Er staan ${copies.length} kopie- of testpagina's publiek online. Bezoekers en zoekmachines kunnen die vinden.`, webbouwer: copies.map((p) => rel(p.url, o)).join(', ') });
  for (const m of scan.security?.meldingen || []) add({ key: m.key, prioriteit: m.ernst, categorie: 'Beveiliging', pagina: '/', titel: V(m.titel), klant: V(m.klant), webbouwer: V(m.tech), wie: m.wie, zekerheid: m.zekerheid || 'vastgesteld', ...(m.dringend ? { dringend: true } : {}) });
  for (const n of scan.security?.nietGecontroleerd || []) unchecked.add(n);
  if (scan.nietGecontroleerdeLinks) unchecked.add(`${scan.nietGecontroleerdeLinks} links naar niet bezochte pagina's: niet gecontroleerd in de veilige versie (minder verzoeken)`);
  if (scan.modus === 'veilig') unchecked.add('lege formulieren indienen en een product in het winkelmandje leggen: niet gedaan in de veilige versie');
  const h = scan.pages[0]?.headers || {};
  const hdrs = [['strict-transport-security', 'HSTS', o.startsWith('https')], ['content-security-policy', 'Content-Security-Policy', true],
    ['x-content-type-options', 'X-Content-Type-Options', true], ['x-frame-options', 'X-Frame-Options (of CSP frame-ancestors)', !/frame-ancestors/.test(h['content-security-policy'] || '')],
    ['referrer-policy', 'Referrer-Policy', true]];
  for (const [k, name, relevant] of hdrs) {
    if (!relevant) continue;
    // CSP die alleen als report-only meegestuurd wordt, is geen ontbrekende header. Ze blokkeert niets, en zonder meldadres
    // (report-to of report-uri) worden overtredingen ook nergens verzameld: de header heeft dan geen effect.
    if (k === 'content-security-policy' && !h[k] && h['content-security-policy-report-only']) {
      const beleid = h['content-security-policy-report-only']; const meldadres = /(^|;)\s*report-(to|uri)\s/i.test(beleid);
      const zwak = cspZwak(beleid);
      add({ key: 'header|csp-report-only', prioriteit: 'middel', categorie: 'Beveiliging', meldadres,
        klant: meldadres ? L`De Content-Security-Policy staat in "report-only": overtredingen worden wel gemeld, maar niet geblokkeerd. De extra beschermingslaag is dus nog niet actief.`
          : L`De Content-Security-Policy staat in "report-only" en heeft geen meldadres: overtredingen worden niet geblokkeerd en ook nergens verzameld. De extra beschermingslaag is dus niet actief.`,
        pagina: '/', webbouwer: L`Alleen Content-Security-Policy-Report-Only aanwezig op ${o}/, geen afdwingende Content-Security-Policy. ${meldadres ? L`Na controle van de gemelde overtredingen de policy afdwingend instellen.` : L`De policy heeft geen report-to of report-uri: zonder meldadres heeft de header geen effect. Een meldadres toevoegen of de policy in een testomgeving nakijken, en ze daarna afdwingend instellen.`}${zwak.length ? L` Brede toelatingen in de policy: ${zwak.join('; ')}.` : ''}` });
      continue;
    }
    if (!h[k]) add({ key: `header|${k}`, prioriteit: 'te beoordelen', categorie: 'Beveiliging',
      klant: L`Een aanbevolen beveiligingsinstelling (${name}) ontbreekt. Dit is geen lek, wel een extra beschermingslaag.`, pagina: '/', webbouwer: L`Response-header ${name} niet aanwezig op ${o}/` });
  }
  if (!scan.cert?.viaProxy && scan.cert?.daysLeft !== undefined && scan.cert.daysLeft < 30) add({ key: `cert|${scan.cert.host}`, prioriteit: scan.cert.daysLeft < 14 ? 'hoog' : 'te beoordelen', categorie: 'Certificaat',
    klant: L`Het websitecertificaat vervalt over ${scan.cert.daysLeft} dagen.`, pagina: '/', webbouwer: L`${scan.cert.host}, geldig tot ${scan.cert.validTo}, uitgever ${scan.cert.issuer}` });
  if (scan.cert?.viaProxy) { /* niet betrouwbaar te meten achter een proxy */ } else if (scan.cert?.error) add({ key: `cert|${new URL(o).hostname}`, prioriteit: 'hoog', categorie: 'Certificaat', klant: L`Het websitecertificaat kon niet gecontroleerd worden.`, pagina: '/', webbouwer: scan.cert.error });
  if (scan.httpsRedirect && !scan.httpsRedirect.ok) add({ key: 'https-redirect', prioriteit: 'middel', categorie: 'Beveiliging',
    klant: L`Wie het adres zonder https intypt, wordt niet automatisch naar de beveiligde versie gestuurd.`, pagina: '/', webbouwer: JSON.stringify(scan.httpsRedirect) });

  if (scan.sitemaps && !scan.sitemaps.some((x) => x.ok)) {
    const listed = scan.sitemaps.find((x) => x.listedInRobots);
    add({ key: 'sitemap', prioriteit: 'laag', categorie: 'Vindbaarheid',
      klant: listed ? 'De sitemap die in robots.txt staat, bestaat niet. Zoekmachines vinden daardoor minder makkelijk alle pagina\'s.' : 'De website heeft geen sitemap. Zoekmachines vinden daardoor minder makkelijk alle pagina\'s.',
      pagina: '/robots.txt', webbouwer: scan.sitemaps.map((x) => `${x.url} geeft HTTP ${x.status || x.error}${x.listedInRobots ? ' (vermeld in robots.txt)' : ''}`).join(' | ') });
  }
  for (const t of tests.filter((t) => t.status !== 'passed' && t.status !== 'skipped')) {
    const c = cases.find((c) => c.id === t.id) || {};
    if (c.bevindingElders) continue; // de testcase verwijst naar een bevinding die er al is
    add({ key: `test|${c.sleutel || `${c.type}|${rel(c.pagina, o)}`}`, prioriteit: c.prioriteit === 'hoog' ? 'hoog' : c.type === 'portaal' ? c.prioriteit : 'middel', categorie: 'Klantproces',
      klant: c.impact || (c.type === 'klantreis' ? IMPACT_REIS[c.reis] : IMPACT[c.type]) || L`Test "${c.titel}" faalt.`, pagina: rel(c.pagina, o), webbouwer: t.errors.join(' | '),
      screenshot: t.screenshot ? path.relative(runDir, t.screenshot) : null });
  }
  // Privacy en wettelijke vermeldingen (cookietoestemming, privacyverklaring, ondernemingsnummer, webshopregels, toegankelijkheid).
  for (const f of wettelijk.bevindingen(scan)) add(f);
  for (const d of scan.wettelijk?.diensten || []) if (d.onzeker) unchecked.add(`${d.naam}: of het al meet vóór toestemming (het script laadde niet vanaf de meetlocatie)`);
  // Dubbele sleutels samenvoegen
  const uniq = new Map(); for (const f of F) if (!uniq.has(f.key)) uniq.set(f.key, f);
  const order = { hoog: 0, middel: 1, laag: 2, 'te beoordelen': 3 };
  const out = [...uniq.values()].sort((a, b) => order[a.prioriteit] - order[b.prioriteit]);
  out.unchecked = [...unchecked].sort();
  return out;
}

// Meldingen die alleen de uitgebreide versie kan vinden. In een veilige keuring tellen ze niet als "hersteld":
// ze werden gewoon niet opnieuw gecontroleerd.
const ALLEEN_UITGEBREID = /^(sec\|(bestand\||directory-listing|login-publiek|php-|wp-gebruikers|wp-readme|xmlrpc|api-|plugin-lek|cms-lek|plugin-versies)|test\|formulier-validatie|test\|klantreis\|webshop-bestellen\|)/;

// nieuweControles: sleutels van controles die de vorige keuring nog niet deed. Die tonen we als "gevonden", niet als "nieuw".
function compare(current, previous, { veilig = false, nieuweControles = null } = {}) {
  if (!previous) return { current: current.map((f) => ({ ...f, status: 'gevonden' })), fixed: [], overgeslagen: [] };
  const prevKeys = new Set(previous.map((f) => f.key)); const curKeys = new Set(current.map((f) => f.key));
  const weg = previous.filter((f) => !curKeys.has(f.key));
  const overgeslagen = veilig ? weg.filter((f) => ALLEEN_UITGEBREID.test(f.key)) : [];
  return { current: current.map((f) => ({ ...f, status: prevKeys.has(f.key) ? 'open' : nieuweControles && nieuweControles.test(f.key) ? 'gevonden' : 'nieuw' })),
    fixed: weg.filter((f) => !overgeslagen.includes(f)).map((f) => ({ ...f, status: 'hersteld' })), overgeslagen };
}

module.exports = { testResults, buildFindings, compare, cspZwak };

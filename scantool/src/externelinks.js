// Controle van links naar andere websites: komt de bezoeker nog op de bedoelde site terecht?
// Aanleiding (20 Dec, drvaneynde.be): een link naar de website van een diëtist leidde naar een pornosite,
// omdat iemand anders de vervallen domeinnaam had opgekocht. De gewone linkcontrole ziet dan "HTTP 200" en vindt alles in orde.
//
// Werkwijze: per extern domein één keer de eerste gelinkte pagina openen in de browser, zoals een bezoeker die op de link klikt.
// Geen afbeeldingen, video of lettertypes; niets invullen, niets aanklikken. Ook in de veilige versie: het is wat een bezoeker doet,
// en het is niet de server van de klant.
// Bewaard worden alleen het eindadres, of er een omleiding was en welke kenmerken gevonden werden. Nooit de tekst of de titel
// van een ongepaste pagina.

// Grote platformen: worden niet overgenomen en weigeren vaak automatische bezoeken.
const OVERSLAAN = /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|linkedin\.com|youtube\.com|youtu\.be|x\.com|twitter\.com|tiktok\.com|pinterest\.[a-z]+|google\.[a-z.]+|goo\.gl|g\.page|apple\.com|microsoft\.com|wa\.me|whatsapp\.com|wikipedia\.org|vimeo\.com|spotify\.com|threads\.net)$/i;

// Tweedeelsachtervoegsels waarbij het domein drie delen telt (bv. voorbeeld.co.uk).
const TWEEDELIG = /\.(co|com|org|net|ac|gov|edu)\.[a-z]{2}$/i;
function hoofddomein(host) {
  const h = String(host || '').toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
  const d = h.split('.');
  return d.slice(TWEEDELIG.test(h) ? -3 : -2).join('.');
}

// Kenmerken. Sterk = één volstaat. Zwak = er zijn er minstens twee verschillende nodig.
// "seks" of "sex" alleen telt bewust niet: een huisarts of vroedvrouw kan daar gewoon over schrijven.
const SOORTEN = [
  { soort: 'volwassenen', naam: 'een site voor volwassenen (porno of erotiek)',
    sterk: [/\bporn\w*/i, /\bporno\w*/i, /\bhentai\b/i, /\bsex ?cams?\b/i, /\blive ?sex\b/i, /\bcam ?girls?\b/i, /\badult content\b/i, /\bage[- ]restricted content\b/i, /\b18\+ ?(verified )?access\b/i, /\bxxx\b/i, /\bnsfw\b/i],
    zwak: [/\bescorts?\b/i, /\bmilfs?\b/i, /\bnudes?\b/i, /\bnaakt\w*/i, /\berot(ic|iek|ische|ique)\b/i, /\bonlyfans\b/i, /\badult dating\b/i, /\bsexy\b/i, /\bhorny\b/i, /\b18\+/, /\bexclusive content\b/i, /\btap to enter\b/i, /\bmust be 18\b/i] },
  { soort: 'gokken', naam: 'een gok- of casinosite',
    sterk: [/\bslot ?gacor\b/i, /\btogel\b/i, /\bjudi ?(online|bola|slot)\b/i, /\bonline casino\w*/i, /\bcasino online\b/i, /\bsportsbook\b/i, /\bfree spins\b/i],
    zwak: [/\bcasino\w*/i, /\bslots?\b/i, /\bpoker\b/i, /\bjackpot\b/i, /\broulette\b/i, /\bgokken\b/i, /\bbetting\b/i, /\bmaxwin\b/i] },
  { soort: 'spam', naam: 'een site met reclame voor medicijnen of namaak',
    sterk: [/\bviagra\b/i, /\bcialis\b/i, /\bkamagra\b/i, /\breplica (watches|bags)\b/i],
    zwak: [/\bwithout prescription\b/i, /\bno prescription\b/i, /\bzonder voorschrift\b/i] },
];
// Een label dat sites voor volwassenen zelf zetten (Restricted To Adults).
const RTA = /RTA-5042-1996-1400-1577-RTA/i;

const PARKEERDIENST = /(^|\.)(sedo\.com|sedoparking\.com|dan\.com|afternic\.com|hugedomains\.com|bodis\.com|parkingcrew\.net|above\.com|undeveloped\.com|domainmarket\.com|parklogic\.com|dsparking\.com|atom\.com|squadhelp\.com|namecheap\.com|godaddy\.com|uniregistry\.com|perfectdomain\.com)$/i;
const TE_KOOP = [/\b(this|the) domain (name )?(is|may be) for sale\b/i, /\bbuy this domain\b/i, /\bdomain (name )?for sale\b/i, /\bdomeinnaam (is )?te koop\b/i, /\bdeze domeinnaam (is|staat) te koop\b/i,
  /\bce (nom de )?domaine est à vendre\b/i, /\bthis domain is parked\b/i, /\bparked (free|domain)\b/i, /\bdomain parking\b/i, /\bdeze domeinnaam (is|werd) geregistreerd\b/i,
  /\bthis domain (has been|is) registered (at|via|by|with)\b/i, /\binquire about this domain\b/i, /\bmake an offer\b.*\bdomain\b/i];

const zoekAlle = (lijst, tekst) => [...new Set(lijst.map((re) => (tekst.match(re) || [])[0]).filter(Boolean).map((s) => s.toLowerCase()))];

// Beoordeelt één externe link. Zuivere functie, zodat ze zonder internet te testen is.
// in: { doel, eindUrl, status, titel, meta (beschrijving, trefwoorden, rating), tekst (begin van de zichtbare tekst) }
// uit: { oordeel: 'ok' | 'ongepast' | 'geparkeerd' | 'ander-domein' | 'onbereikbaar', soort?, naam?, kenmerken: [], eindHost }
function beoordeel({ doel, eindUrl, status, titel = '', meta = '', tekst = '' }) {
  if (!status || !eindUrl) return { oordeel: 'onbereikbaar', kenmerken: [] };
  const eindHost = new URL(eindUrl).hostname.toLowerCase();
  const doelHost = new URL(doel).hostname.toLowerCase();
  const kop = `${titel}\n${meta}`;
  const alles = `${kop}\n${String(tekst).slice(0, 6000)}`;
  for (const s of SOORTEN) {
    // "xxx" staat ook in voorbeeldnummers ("02 xxx xx xx"): alleen in titel of meta.
    const sterk = zoekAlle(s.sterk.filter((re) => re.source !== '\\bxxx\\b'), alles).concat(s.soort === 'volwassenen' ? zoekAlle([/\bxxx\b/i], kop) : []);
    const zwak = zoekAlle(s.zwak, alles);
    const rta = s.soort === 'volwassenen' && RTA.test(meta);
    if (rta || sterk.length || zwak.length >= 2) return { oordeel: 'ongepast', soort: s.soort, naam: s.naam, kenmerken: [...(rta ? ['RTA-label'] : []), ...sterk, ...zwak].slice(0, 5), eindHost };
  }
  const koop = zoekAlle(TE_KOOP, alles);
  if (PARKEERDIENST.test(eindHost) || koop.length) return { oordeel: 'geparkeerd', kenmerken: [...(PARKEERDIENST.test(eindHost) ? [eindHost] : []), ...koop].slice(0, 3), eindHost };
  if (status >= 400) return { oordeel: 'onbereikbaar', kenmerken: [`HTTP ${status}`], eindHost };
  if (hoofddomein(eindHost) !== hoofddomein(doelHost)) return { oordeel: 'ander-domein', kenmerken: [eindHost], eindHost };
  return { oordeel: 'ok', kenmerken: [], eindHost };
}

// Kiest per extern domein de eerste gelinkte pagina. linkRefs: Map doel -> [{from, text}]
function kiesDoelen(linkRefs, siteHost, max = 30) {
  const eigen = hoofddomein(siteHost); const perDomein = new Map();
  for (const [doel, refs] of linkRefs) {
    let u; try { u = new URL(doel); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    const h = u.hostname.toLowerCase();
    if (hoofddomein(h) === eigen || OVERSLAAN.test(h) || /^[\d.]+$/.test(h) || !h.includes('.')) continue;
    const k = hoofddomein(h);
    if (!perDomein.has(k)) perDomein.set(k, { doel, refs: [...refs], andere: 0 }); else perDomein.get(k).andere++;
  }
  const alle = [...perDomein.values()];
  return { doelen: alle.slice(0, max), overgeslagen: Math.max(0, alle.length - max) };
}

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Opent één adres in een lege browsercontext en beoordeelt wat een bezoeker te zien krijgt.
async function bezoek(browser, doel, referer, opts = {}) {
  const ctx = await browser.newContext({ userAgent: BROWSER_UA, ignoreHTTPSErrors: true, acceptDownloads: false, locale: 'nl-BE', ...(opts.proxy ? { proxy: { server: opts.proxy } } : {}) });
  const page = await ctx.newPage();
  await page.route('**/*', (r) => (['image', 'media', 'font'].includes(r.request().resourceType()) ? r.abort() : r.continue()));
  let res;
  try {
    const r = await page.goto(doel, { waitUntil: 'domcontentloaded', timeout: 20000, referer });
    await page.waitForTimeout(2500); // omleidingen via een script afwachten
    await page.waitForLoadState('domcontentloaded').catch(() => {});
    // Een foutpagina van de browser zelf (bv. een omleiding naar een onbereikbaar adres) is geen andere website.
    if (page.url().startsWith('chrome-error:')) throw new Error(`niet bereikbaar na omleiding${r ? ` (eerst HTTP ${r.status()})` : ''}`);
    const info = await page.evaluate(() => {
      const m = (sel) => [...document.querySelectorAll(sel)].map((x) => x.getAttribute('content') || '').join(' ');
      return { titel: document.title || '', meta: [m('meta[name=description]'), m('meta[name=keywords]'), m('meta[name=rating]'), m('meta[property="og:title"]'), m('meta[name="RATING"]')].join(' '),
        tekst: (document.body?.innerText || '').slice(0, 6000) };
    }).catch(() => ({ titel: '', meta: '', tekst: '' }));
    const b = beoordeel({ doel, eindUrl: page.url(), status: r ? r.status() : 200, ...info });
    res = { status: r ? r.status() : null, eindUrl: page.url(), ...b };
    if (b.oordeel === 'geparkeerd' || b.oordeel === 'ander-domein') res.titel = info.titel.slice(0, 80); // nooit bij ongepast
  } catch (e) {
    res = { oordeel: 'onbereikbaar', fout: e.message.split('\n')[0], kenmerken: [] };
  }
  await ctx.close();
  return res;
}

// Opent elke gekozen link. browser: een Playwright-browser.
async function controleer(browser, linkRefs, siteHost, opts = {}) {
  const { doelen, overgeslagen } = kiesDoelen(linkRefs, siteHost, opts.max ?? 30);
  const uit = [];
  for (const d of doelen) {
    let res = await bezoek(browser, d.doel, d.refs[0]?.from, opts);
    // Een http-link die niet antwoordt (of 405 geeft, bv. via een proxy): dezelfde site via https proberen.
    if (res.oordeel === 'onbereikbaar' && (!res.status || res.status === 405) && d.doel.startsWith('http:')) {
      const https = 'https:' + d.doel.slice(5);
      const r2 = await bezoek(browser, https, d.refs[0]?.from, opts);
      if (r2.oordeel !== 'onbereikbaar' || r2.status) res = { ...r2, viaHttps: true };
    }
    res = { doel: d.doel, refs: d.refs, andere: d.andere, ...res };
    uit.push(res);
    if (opts.onLink) opts.onLink(res);
  }
  return { links: uit, overgeslagen };
}

module.exports = { beoordeel, kiesDoelen, hoofddomein, controleer };

// Passieve API-controles (voorstel 3, niveau 1): alleen kijken naar wat de site zelf opvraagt
// en wat ze over zichzelf publiceert. Geen endpoints raden, geen ID's doorlopen, geen andere methodes,
// geen gevonden sleutels gebruiken. Uit antwoorden worden alleen veldnamen en aantallen bewaard, nooit waarden.

// API-velden die een anonieme bezoeker normaal niet hoort te zien.
const GEVOELIG_VELD = /^(e-?mail|email_?address|user_?email|author_?email|billing_?(email|phone|address_?\d?)|phone|telefoon|gsm|mobile|password|user_?pass|pass(word)?_?hash|hash|token|secret|ip|ip_?address|author_?ip|address|adres|birth_?date|geboortedatum)$/i;
// Foutmeldingen die iets over de achterkant verraden (databank, taal, mappen op de server).
const FOUT = [
  [/SQLSTATE\[|You have an error in your SQL syntax|mysqli?_\w+\(|PDOException|ORA-\d{5}|PG::\w+Error|SQLite3?::|Unclosed quotation mark/i, 'databankfout'],
  [/Traceback \(most recent call last\)|Exception in thread|\bat [\w.$]+\([\w]+\.java:\d+\)|System\.\w+Exception|Stack trace:|"(stack|stackTrace|trace)"\s*:\s*[["]/i, 'stacktrace'],
  [/Fatal error:|Uncaught \w+(Exception|Error)|Warning: \w+\(\)/i, 'PHP-fout'],
  [/(\/var\/www\/|\/home\/[\w.-]+\/(public_html|www|domains)\/|[A-Z]:\\\\(inetpub|xampp|wamp|Users)\\\\)/i, 'serverpad'],
];
// Openbaar bedoelde routes: geen bevinding zolang er geen persoonsvelden in zitten.
const PUBLIEK = /^\/(wp-json\/?$|wp-json\/(oembed|wp\/v2\/(posts|pages|media|categories|tags|types|taxonomies|search|block-types|blocks|menu-items|navigation|statuses|global-styles)|wc\/store|contact-form-7\/v1\/contact-forms\/\d+\/feedback\/schema|wp-site-health)\b)/i;
// Routes die naar een actie klinken (synchroniseren, importeren, wissen). Nooit openen, alleen melden.
const ACTIE = /(cron|sync|import|export|delete|remove|reset|purge|flush|trigger|run-?job|webhook)/i;
// Kernnamespaces van WordPress en WooCommerce: niet als plugin-koppeling tellen.
const KERN_NS = /^(wp\/v2|wp-site-health\/v1|wp-block-editor\/v1|oembed\/1\.0|wc\/(v1|v2|v3|store(\/v1)?)|wc-admin|wc-analytics|wc-telemetry|wccom-site\/v\d|wc\/private|wc\/pos|wp-abilities\/v1)$/i;
// Vaste korte lijst van plaatsen waar API-beschrijvingen vaak publiek staan. Alleen GET.
const DOC_PATHS = [
  { path: '/openapi.json', test: (t) => /"openapi"\s*:\s*"3/.test(t), naam: 'OpenAPI-beschrijving' },
  { path: '/swagger.json', test: (t) => /"swagger"\s*:\s*"2|"openapi"\s*:/.test(t), naam: 'Swagger-beschrijving' },
  { path: '/v2/api-docs', test: (t) => /"swagger"\s*:\s*"2/.test(t), naam: 'Swagger-beschrijving (Spring)' },
  { path: '/v3/api-docs', test: (t) => /"openapi"\s*:\s*"3/.test(t), naam: 'OpenAPI-beschrijving (Spring)' },
  { path: '/api-docs', test: (t) => /"(openapi|swagger)"\s*:|swagger-ui-bundle|SwaggerUIBundle/i.test(t), naam: 'API-documentatie' },
  { path: '/api/docs', test: (t) => /"(openapi|swagger)"\s*:|swagger-ui-bundle|SwaggerUIBundle|redoc(\.standalone)?\.js/i.test(t), naam: 'API-documentatie' },
  { path: '/swagger-ui.html', test: (t) => /swagger-ui-bundle|SwaggerUIBundle|id=["']swagger-ui["']/i.test(t), naam: 'Swagger-testconsole' },
  { path: '/swagger-ui/', test: (t) => /swagger-ui-bundle|SwaggerUIBundle|id=["']swagger-ui["']/i.test(t), naam: 'Swagger-testconsole' },
  { path: '/graphiql', test: (t) => /graphiql(\.min)?\.(js|css)|<title>GraphiQL/i.test(t), naam: 'GraphQL-testconsole (GraphiQL)' },
  { path: '/graphql', test: (t) => /graphiql(\.min)?\.(js|css)|<title>GraphiQL|graphql-playground/i.test(t), naam: 'GraphQL-testconsole', graphql: (t) => /"errors"\s*:|must provide (a )?query|GET query missing/i.test(t) },
];
// Sleutels van externe diensten die in de browser horen, maar beperkt moeten zijn tot het eigen domein.
const EXTERNE_SLEUTEL = [{ re: /\bAIza[0-9A-Za-z_-]{35}\b/, naam: 'Google-sleutel (bv. Maps)' }];
const SLEUTEL_PARAM = /^(key|api_?key|apikey|access_?token|token|client_?secret|secret)$/i;
const BESCHERMING = [
  [(h) => h['cf-ray'] || /cloudflare/i.test(h.server || ''), 'Cloudflare (CDN en firewall)'],
  [(h) => h['x-sucuri-id'] || /sucuri/i.test(h.server || ''), 'Sucuri (firewall)'],
  [(h) => h['x-amz-cf-id'], 'Amazon CloudFront (CDN)'],
  [(h) => /fastly/i.test(h['x-served-by'] || '') || h['fastly-debug-digest'], 'Fastly (CDN)'],
  [(h) => /akamai/i.test(h.server || '') || h['x-akamai-transformed'], 'Akamai (CDN)'],
  [(h) => h['x-litespeed-cache'] || h['x-qc-pop'], 'LiteSpeed / QUIC.cloud (cache)'],
  [(h) => Object.keys(h).some((k) => /^(x-)?ratelimit-(limit|remaining|policy)$/i.test(k)), 'rem op het aantal verzoeken (RateLimit-headers)'],
];
const VERSIE_HEADERS = ['x-powered-by', 'server', 'x-aspnet-version', 'x-aspnetmvc-version', 'x-runtime', 'x-generator'];
// Serversoftware waarvan de aangegeven versiereeks voorbij het einde van de gratis (community) ondersteuning is.
const EINDE_ONDERSTEUNING = [
  { re: /Jetty\(?9\.4\./i, naam: 'Jetty 9.4', sinds: '2022-06-01', bron: 'jetty.org/security.html' },
  { re: /Jetty\(?9\.[0-3]\./i, naam: 'Jetty 9.0-9.3', sinds: '2018-01-01', bron: 'jetty.org/security.html' },
  { re: /Jetty\(?(?:7|8)\./i, naam: 'Jetty 7-8', sinds: '2014-01-01', bron: 'jetty.org/security.html' },
];

const mask = (v) => String(v).slice(0, 4) + '…';
const pick = (h, names) => Object.fromEntries(names.filter((n) => h[n]).map((n) => [n, String(h[n]).slice(0, 120)]));

// Veldnamen, aantal records met persoonsvelden, en links in het antwoord.
function analyseJson(json, origin) {
  const fields = new Set(); const gevoelig = new Set(); const links = new Set(); let records = 0;
  const walk = (o, depth) => {
    if (depth > 6 || !o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.slice(0, 200).forEach((x) => walk(x, depth + 1)); return; }
    let hit = false;
    for (const [k, v] of Object.entries(o)) {
      if (fields.size < 60 && !/^\d+$/.test(k)) fields.add(k);
      if (GEVOELIG_VELD.test(k) && typeof v === 'string' && v.trim() && (!/mail/i.test(k) || /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v))) { gevoelig.add(k); hit = true; }
      else if (typeof v === 'string' && /^(href|url|self|next|prev|link)$/i.test(k) && links.size < 30) {
        try { const u = new URL(v, origin); if (u.origin === origin) links.add(u.pathname + u.search); } catch { /* geen link */ }
      } else if (v && typeof v === 'object') walk(v, depth + 1);
    }
    if (hit) records++;
  };
  walk(json, 0);
  return { velden: [...fields], gevoelig: [...gevoelig], records, links: [...links] };
}

// Samenvatting van één antwoord dat de browser tijdens de crawl zelf ophaalde (geen waarden).
function summarize({ url, method, status, headers, body, page, origin }) {
  const u = new URL(url); const s = { adres: u.pathname + u.search, methode: method, status, pagina: page, headers: pick(headers, [...VERSIE_HEADERS, 'access-control-allow-origin', 'access-control-allow-credentials']) };
  s.bescherming = BESCHERMING.filter(([t]) => t(headers)).map(([, n]) => n);
  const fouten = FOUT.filter(([re]) => re.test(body)).map(([, n]) => n); if (fouten.length) s.fouten = fouten;
  try { const a = analyseJson(JSON.parse(body), origin); Object.assign(s, a); } catch { s.geenJson = true; }
  if (/\/\d{1,9}(\/|$)|[?&](id|user_?id|order_?id|klant_?id)=\d{1,9}\b/i.test(s.adres)) s.opeenvolgendId = true;
  return s;
}

// Een externe API-oproep van de browser: alleen dienst, pad en de namen van sleutelparameters.
function externCall(url, siteHost) {
  const bare = (h) => h.replace(/^www\./, ''); const u = new URL(url); if (bare(u.hostname) === bare(siteHost)) return null;
  const sleutels = [...u.searchParams].filter(([k]) => SLEUTEL_PARAM.test(k)).map(([k, v]) => `${k}=${mask(v)}`);
  const bekend = EXTERNE_SLEUTEL.filter((x) => x.re.test(u.search)).map((x) => x.naam);
  return { dienst: u.hostname, pad: u.pathname.slice(0, 80), sleutels, bekend };
}

// Alle controles samen. `get` is de GET-functie van security.js (met weigerlijst en tempo).
async function apiChecks({ scan, get, origin, M, out, NEVER, homeHeaders }) {
  const crawl = scan.pages.flatMap((p) => (p.api || []));
  const inventaris = new Map(); // adres -> regel
  const add = (adres, bron, extra = {}) => {
    const base = adres.split('?')[0];
    if (!inventaris.has(adres)) inventaris.set(adres, { adres, bron, openbaarBedoeld: PUBLIEK.test(base) ? 'ja (standaard)' : 'te bevestigen', opmerkingen: [] });
    const r = inventaris.get(adres); Object.assign(r, extra);
    r.note = (t) => { if (!r.opmerkingen.includes(t)) r.opmerkingen.push(t); }; return r;
  };

  // 1. Wat de browser tijdens de crawl zelf opvroeg
  for (const c of crawl) {
    const r = add(c.adres, 'crawl', { status: c.status, velden: (c.velden || []).slice(0, 12), records: c.records });
    if (c.gevoelig?.length) r.note(`persoonsvelden: ${c.gevoelig.join(', ')} (${c.records} records)`);
    if (c.opeenvolgendId) r.note('opeenvolgend nummer in het adres');
    if (c.fouten) r.note(`foutmelding: ${c.fouten.join(', ')}`);
    for (const l of c.links || []) if (!inventaris.has(l)) add(l, 'link in antwoord (niet geopend)');
  }

  // 2. WordPress-API-index: namespaces (koppelingen van plugins) en actieroutes, niets openen
  const actieRoutes = [];
  try { const r = await get('/wp-json/');
    if (r.status === 200 && /^\s*\{/.test(r.body)) {
      const j = JSON.parse(r.body); const ns = j.namespaces || []; out.gegevens.apiNamespaces = ns;
      out.gegevens.apiPluginKoppelingen = ns.filter((n) => !KERN_NS.test(n));
      add('/wp-json/', 'API-index', { status: r.status });
      for (const route of Object.keys(j.routes || {})) {
        const nsOf = ns.find((n) => route.startsWith('/' + n)); if (!nsOf || KERN_NS.test(nsOf)) continue;
        if (ACTIE.test(route.slice(nsOf.length + 1))) actieRoutes.push(`/wp-json${route} (${(j.routes[route].methods || []).join(', ')})`);
      }
    } } catch { /* geen API-index */ }
  if (actieRoutes.length) M({ key: 'sec|api-actie', ernst: 'laag', zekerheid: 'aanwijzing', titel: 'Koppeling met actie-adressen zichtbaar in de API',
    klant: 'De koppelingsdienst van uw site toont adressen die een taak starten, zoals synchroniseren of wissen. Laat de webdeveloper nagaan of die alleen werken voor wie dat mag.',
    tech: actieRoutes.slice(0, 6).join(', ') + `${actieRoutes.length > 6 ? ` en ${actieRoutes.length - 6} meer` : ''}. Uit /wp-json/ gelezen; niet geopend en niet uitgeprobeerd (OWASP API5:2023). Nagaan of elke route een permission_callback heeft.`, wie: 'Webdeveloper' });

  // 3. Persoonsgegevens in antwoorden die een anonieme bezoeker krijgt (BOPLA, passief)
  const targets = []; if (out.gegevens.apiNamespaces) { targets.push('/wp-json/wp/v2/comments?per_page=20');
    if (out.gegevens.apiNamespaces.some((n) => /^wc\/store/.test(n))) targets.push('/wp-json/wc/store/v1/products?per_page=10'); }
  const apiFound = crawl.filter((c) => c.gevoelig?.length).map((c) => `${c.adres}: ${c.records} records met ${c.gevoelig.join(', ')}`);
  for (const t of targets) { try { const r = await get(t); if (r.status !== 200) continue; const a = analyseJson(JSON.parse(r.body), origin);
    add(t, 'vaste controle', { status: r.status, velden: a.velden.slice(0, 12), records: a.records });
    if (a.gevoelig.length) { apiFound.push(`${t}: ${a.records} records met ${a.gevoelig.join(', ')}`); inventaris.get(t).note(`persoonsvelden: ${a.gevoelig.join(', ')} (${a.records} records)`); } } catch { /* geen */ } }
  if (apiFound.length) M({ key: 'sec|api-velden', ernst: 'middel', zekerheid: 'aanwijzing', titel: 'Koppeling toont mogelijk persoonsgegevens',
    klant: 'Een koppeling achter de schermen van uw site toont mogelijk gegevens zoals e-mailadressen of telefoonnummers die op de pagina zelf niet staan. Laat de webdeveloper nagaan of dat de bedoeling is.',
    tech: [...new Set(apiFound)].slice(0, 5).join(' · ') + '. Alleen veldnamen en aantallen bewaard, geen waarden (OWASP API3:2023). Te bevestigen: openbaar bedoeld is geen bevinding. Is het een echt lek van klantgegevens, dan beslist de eigenaar of het een meldplichtig datalek is.', wie: 'Webdeveloper' });

  // 4. Publieke API-documentatie en testconsoles (vaste korte lijst, alleen GET)
  const docs = [];
  for (const d of DOC_PATHS) {
    if (NEVER.test(d.path)) continue;
    try { const r = await get(d.path); if (r.challenge || r.status >= 500) continue;
      // Sommige servers herhalen het gevraagde adres in hun antwoord; dat telt niet als inhoud.
      const body = r.body.split(d.path).join('').split(encodeURIComponent(d.path)).join('');
      if (r.status === 200 && d.test(body)) { docs.push(`${d.path} (${d.naam})`); add(d.path, 'documentatie', { status: r.status }).openbaarBedoeld = 'te bevestigen'; }
      else if (d.graphql && [200, 400, 405].includes(r.status) && d.graphql(body)) add(d.path, 'vaste controle (GraphQL)', { status: r.status }).note('GraphQL-adres actief; niet bevraagd');
    } catch { /* geen */ }
  }
  if (docs.length) M({ key: 'sec|api-docs', ernst: 'laag', zekerheid: 'vastgesteld', titel: 'Beschrijving van de API is publiek',
    klant: 'Een volledige beschrijving van de koppelingen van uw site staat publiek online. Dat is soms de bedoeling, maar het toont een buitenstaander ook precies waar hij moet zoeken.',
    tech: docs.join(', ') + '. Alleen vastgesteld dat de pagina bestaat, niets uitgeprobeerd (OWASP API9:2023). Afschermen als ze niet voor het publiek bedoeld is; een testconsole hoort niet op productie.', wie: 'Webdeveloper' });

  // 5. Foutmeldingen met technische details in API-antwoorden
  const fouten = crawl.filter((c) => c.fouten?.length).map((c) => `${c.adres} (${c.fouten.join(', ')})`);
  if (fouten.length) M({ key: 'sec|api-fout', ernst: 'middel', zekerheid: 'vastgesteld', titel: 'Koppeling geeft technische foutmeldingen prijs',
    klant: 'Een koppeling van uw site toont bij een fout technische details, zoals de databank of mappen op de server. Dat helpt een aanvaller om gericht te zoeken.',
    tech: [...new Set(fouten)].slice(0, 5).join(' · ') + '. Gezien in antwoorden die de site zelf opvroeg; geen fout uitgelokt. Fouten loggen op de server en de bezoeker een algemene melding tonen (OWASP API8:2023).', wie: 'Webdeveloper' });

  // 6. CORS: wat de API zelf terugstuurt (niet getest met een vreemd domein)
  const cors = [];
  for (const c of crawl) {
    const ao = c.headers?.['access-control-allow-origin']; const cred = /true/i.test(c.headers?.['access-control-allow-credentials'] || '');
    if (!ao) continue;
    if (ao === '*' && cred) cors.push({ ernst: 'middel', t: `${c.adres}: Allow-Origin * met Allow-Credentials true` });
    else if (ao === 'null') cors.push({ ernst: 'laag', t: `${c.adres}: Allow-Origin null` });
    else if (ao === '*' && c.gevoelig?.length) cors.push({ ernst: 'middel', t: `${c.adres}: Allow-Origin * op een antwoord met persoonsvelden` });
  }
  if (cors.length) M({ key: 'sec|api-cors', ernst: cors.some((x) => x.ernst === 'middel') ? 'middel' : 'laag', zekerheid: 'aanwijzing', titel: 'Koppeling staat open voor andere websites',
    klant: 'Een koppeling van uw site laat andere websites toe om haar antwoorden uit te lezen. Als daar gegevens van klanten in zitten, kan een andere site die meelezen.',
    tech: [...new Set(cors.map((x) => x.t))].slice(0, 5).join(' · ') + '. Alleen de headers gelezen die de site zelf stuurde; niet getest met een vreemd domein (OWASP API8:2023). Alleen eigen domeinen toelaten.', wie: 'Webdeveloper' });

  // 7. Software en versies in de headers van API-antwoorden (verschillend van de homepagina)
  const apiVersie = new Set();
  for (const c of crawl) for (const n of VERSIE_HEADERS) {
    const v = c.headers?.[n]; if (!v || !/\d/.test(v) || (homeHeaders[n] || '') === v) continue; apiVersie.add(`${n}: ${v}`);
  }
  if (apiVersie.size) M({ key: 'sec|api-versie-headers', ernst: 'laag', zekerheid: 'vastgesteld', titel: 'De koppeling toont welke software en versie ze gebruikt',
    klant: 'De koppeling achter uw site vertelt welke software en versie ze gebruikt. Dat helpt aanvallers om gericht naar bekende lekken te zoeken.',
    tech: [...apiVersie].slice(0, 5).join(' · ') + ' (op API-adressen, anders dan op de homepagina). Versie-info verbergen.', wie: 'Webdeveloper of hostingpartij' });

  // 7b. Serversoftware voorbij het einde van de gratis (community) ondersteuning: nieuwe lekken worden daar niet meer
  // standaard gedicht. Alleen op basis van het zichtbare versienummer; het lek zelf wordt niet uitgeprobeerd.
  const serverStrings = [...new Set([homeHeaders, ...crawl.map((c) => c.headers || {})].flatMap((hh) => VERSIE_HEADERS.map((n) => hh[n]).filter(Boolean)))];
  for (const e of EINDE_ONDERSTEUNING) {
    const hit = serverStrings.find((v) => e.re.test(v)); if (!hit) continue;
    M({ key: `sec|server-eol|${e.naam}`, ernst: 'middel', zekerheid: 'aanwijzing', titel: `${e.naam} krijgt geen standaard beveiligingsupdates meer`,
      klant: `De koppeling draait op ${e.naam}. Die versiereeks is sinds ${new Date(e.sinds).toLocaleDateString('nl-BE')} voorbij de gratis ondersteuning, dus nieuwe beveiligingslekken worden er niet meer standaard in gedicht.`,
      tech: `${hit} (uit een API-header). Einde community-ondersteuning ${e.sinds} (${e.bron}); sindsdien zijn er meerdere High-CVE's in latere ${e.naam}-versies hersteld. Upgraden naar een ondersteunde versie, of bevestigen dat de hosting backports toepast. Alleen het versienummer gelezen, niet uitgeprobeerd.`, wie: 'Webdeveloper of hostingpartij' });
    break; // één melding volstaat
  }

  // 8. Externe diensten die de browser aanroept, en hun sleutels (nooit gebruikt)
  const extern = new Map();
  for (const p of scan.pages) for (const e of p.externeApi || []) {
    if (!extern.has(e.dienst)) extern.set(e.dienst, { dienst: e.dienst, paden: new Set(), sleutels: new Set(), bekend: new Set() });
    const x = extern.get(e.dienst); if (x.paden.size < 3) x.paden.add(e.pad); e.sleutels.forEach((s) => x.sleutels.add(s)); e.bekend.forEach((b) => x.bekend.add(b));
  }
  out.gegevens.externeDiensten = [...extern.values()].map((x) => ({ dienst: x.dienst, paden: [...x.paden], sleutels: [...x.sleutels], bekend: [...x.bekend] }));
  const metSleutel = out.gegevens.externeDiensten.filter((x) => x.bekend.length);
  if (metSleutel.length) M({ key: 'sec|api-sleutel-extern', ernst: 'te beoordelen', zekerheid: 'aanwijzing', titel: 'Sleutel van een externe dienst zichtbaar',
    klant: 'Uw site gebruikt een externe dienst (bijvoorbeeld een kaart) met een sleutel die iedereen kan zien. Dat is normaal, maar de sleutel moet beperkt zijn tot uw eigen website, anders kunnen anderen hem op uw kosten gebruiken.',
    tech: metSleutel.map((x) => `${x.dienst}: ${x.bekend.join(', ')} (${x.sleutels.join(', ')})`).join(' · ') + '. De sleutel is niet gebruikt of uitgeprobeerd. In het beheerpaneel van de dienst nagaan of hij beperkt is tot het eigen domein (OWASP API10:2023).', wie: 'Webdeveloper' });

  // 9. Beschermingslagen (alleen ter info)
  out.gegevens.apiBescherming = [...new Set([...BESCHERMING.filter(([t]) => t(homeHeaders)).map(([, n]) => n), ...crawl.flatMap((c) => c.bescherming || [])])];

  out.gegevens.apiInventaris = [...inventaris.values()].slice(0, 80).map(({ note, ...r }) => r);
}

module.exports = { summarize, externCall, apiChecks, analyseJson };

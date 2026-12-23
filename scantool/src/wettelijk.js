// Privacy en wettelijke vermeldingen: wat een zaakvoerder wettelijk op zijn site moet hebben,
// en of de site bezoekers volgt voordat ze daar toestemming voor gaven.
// Volledig passief: alleen wat de crawl al opvroeg. Er wordt niet op een cookiebanner geklikt,
// er wordt niets ingevuld en er worden geen extra adressen geprobeerd.

// ---------- Diensten van derden ----------
// soort: statistiek | advertentie | gedrag | inhoud | technisch | zonder-cookies
// laad = het script of de inhoud wordt opgehaald; meet = er worden gegevens doorgestuurd.
const DIENSTEN = [
  { id: 'ga', naam: 'Google Analytics', soort: 'statistiek', laad: /googletagmanager\.com\/gtag\/js|google-analytics\.com\/(analytics|ga)\.js/i, meet: /(google-analytics\.com|analytics\.google\.com)\/(g\/|j\/)?collect/i, cookie: /^(_ga|_gid|_gat)/ },
  { id: 'gtm', naam: 'Google Tag Manager', soort: 'technisch', laad: /googletagmanager\.com\/gtm\.js/i },
  { id: 'gads', naam: 'Google Ads / DoubleClick', soort: 'advertentie', laad: /googleadservices\.com|googlesyndication\.com|doubleclick\.net/i, meet: /doubleclick\.net\/|googleadservices\.com\/pagead\/conversion|google\.com\/pagead/i, cookie: /^(_gcl_|IDE$|test_cookie$)/ },
  { id: 'meta', naam: 'Meta-pixel (Facebook/Instagram)', soort: 'advertentie', laad: /connect\.facebook\.net\/.*fbevents/i, meet: /facebook\.com\/tr[/?]/i, cookie: /^_fbp$/ },
  { id: 'linkedin', naam: 'LinkedIn Insight', soort: 'advertentie', laad: /snap\.licdn\.com/i, meet: /px\.ads\.linkedin\.com|linkedin\.com\/px/i, cookie: /^(li_|lidc$|bcookie$)/ },
  { id: 'tiktok', naam: 'TikTok-pixel', soort: 'advertentie', laad: /analytics\.tiktok\.com\/i18n\/pixel/i, meet: /analytics\.tiktok\.com\/api/i, cookie: /^_ttp$/ },
  { id: 'pinterest', naam: 'Pinterest-tag', soort: 'advertentie', laad: /s\.pinimg\.com\/ct/i, meet: /ct\.pinterest\.com/i, cookie: /^_pin_unauth$/ },
  { id: 'x', naam: 'X (Twitter)-pixel', soort: 'advertentie', laad: /static\.ads-twitter\.com/i, meet: /analytics\.twitter\.com|t\.co\/i\/adsct/i },
  { id: 'hotjar', naam: 'Hotjar', soort: 'gedrag', laad: /static\.hotjar\.com/i, meet: /(in|vc|content)\.hotjar\.(com|io)/i, cookie: /^_hj/ },
  { id: 'clarity', naam: 'Microsoft Clarity', soort: 'gedrag', laad: /clarity\.ms\/tag/i, meet: /\.clarity\.ms\/collect/i, cookie: /^(_clck|_clsk|CLID)$/ },
  { id: 'hubspot', naam: 'HubSpot', soort: 'gedrag', laad: /js\.hs-scripts\.com|js\.hs-analytics\.net/i, meet: /track\.hubspot\.com/i, cookie: /^(__hs|hubspotutk)/ },
  { id: 'jetpack', naam: 'Jetpack- of WooCommerce-statistieken (Automattic)', soort: 'statistiek', laad: /stats\.wp\.com\/(e-\d+|w)\.js/i, meet: /pixel\.wp\.com\/g\.gif/i, cookie: /^tk_(ai|qs|tc)$/ },
  { id: 'sourcebuster', naam: 'WooCommerce-herkomstmeting', soort: 'statistiek', laad: /sourcebuster/i, cookie: /^sbjs_/ },
  { id: 'matomo', naam: 'Matomo', soort: 'statistiek', laad: /matomo\.js|piwik\.js|matomo\.cloud/i, meet: /matomo\.php|piwik\.php/i, cookie: /^_pk_/ },
  { id: 'plausible', naam: 'Plausible', soort: 'zonder-cookies', laad: /plausible\.io\/js/i },
  { id: 'youtube', naam: 'YouTube-video', soort: 'inhoud', laad: /youtube\.com\/(embed|iframe_api)|ytimg\.com/i, cookie: /^(YSC|VISITOR_INFO1_LIVE|VISITOR_PRIVACY_METADATA)$/ },
  { id: 'vimeo', naam: 'Vimeo-video', soort: 'inhoud', laad: /player\.vimeo\.com/i, cookie: /^vuid$/ },
  { id: 'maps', naam: 'Google Maps', soort: 'inhoud', laad: /google\.[a-z.]+\/maps\/(embed|api)|maps\.googleapis\.com|maps\.gstatic\.com/i },
  { id: 'recaptcha', naam: 'Google reCAPTCHA', soort: 'technisch', laad: /google\.com\/recaptcha|gstatic\.com\/recaptcha|recaptcha\.net/i },
];
// Hulpmiddelen om toestemming te vragen (cookiebanners), herkend aan hun script of hun element op de pagina.
const TOESTEMMING = [
  ['Cookiebot', /consent\.cookiebot\.com|CybotCookiebot/i], ['CookieYes', /cookieyes\.com|cky-consent/i], ['Complianz', /complianz|cmplz/i],
  ['CookieLaw / GDPR Cookie Consent', /cookie-law-info|cookie-law/i], ['Borlabs Cookie', /borlabs/i], ['OneTrust', /onetrust|optanon|cookielaw\.org/i],
  ['Didomi', /didomi/i], ['iubenda', /iubenda/i], ['Usercentrics', /usercentrics/i], ['Axeptio', /axeptio/i], ['Termly', /termly/i],
  ['Klaro', /klaro/i], ['Cookie Notice', /cookie-notice|cn-notice/i], ['Moove GDPR', /moove_gdpr|gdpr-cookie-compliance/i],
  ['Real Cookie Banner', /real-cookie-banner|rcb-banner/i], ['CookieFirst', /cookiefirst/i], ['Shopify-cookiebanner', /shopify-privacy-banner|privacy-banner/i],
  ['Wix-cookiebanner', /consent-policy|ccpa-consent/i],
];
const SOORT = { statistiek: 'bezoekersstatistieken', advertentie: 'advertenties en remarketing', gedrag: 'klik- en scrolgedrag', inhoud: 'ingebedde inhoud', technisch: 'technische dienst', 'zonder-cookies': 'statistieken zonder cookies' };
const VOLGT = new Set(['statistiek', 'advertentie', 'gedrag']);

function herkenDienst(url) {
  for (const d of DIENSTEN) {
    if (d.meet && d.meet.test(url)) return { id: d.id, meet: true, consentMode: consentMode(url) };
    if (d.laad.test(url)) return { id: d.id, meet: false };
  }
  return null;
}
// Google Consent Mode: gcs=G1xy, met x = advertentiecookies en y = statistiekcookies (1 toegestaan, 0 geweigerd).
function consentMode(url) {
  const m = /[?&]gcs=G1([01-])([01-])/.exec(url); if (!m) return null;
  return { advertentie: m[1] === '1', statistiek: m[2] === '1' };
}
function herkenToestemmingTool(tekst) { const t = TOESTEMMING.find(([, re]) => re.test(tekst)); return t ? t[0] : null; }

// ---------- Ondernemingsnummer ----------
// Belgisch ondernemingsnummer: 10 cijfers, begint met 0 of 1; de laatste twee = 97 - (eerste acht mod 97).
function geldigOndernemingsnummer(s) {
  const d = String(s).replace(/\D/g, ''); const nr = d.length === 9 ? '0' + d : d;
  if (!/^[01]\d{9}$/.test(nr)) return false;
  return 97 - (Number(nr.slice(0, 8)) % 97) === Number(nr.slice(8));
}
const opmaakNummer = (s) => { const d = String(s).replace(/\D/g, '').padStart(10, '0'); return `${d.slice(0, 4)}.${d.slice(4, 7)}.${d.slice(7)}`; };
// Context die zegt dat een nummer een ondernemings- of btw-nummer is (en geen telefoonnummer).
const KBO_CONTEXT = /(\bondernemings?|\bond\.|\bkbo|\bbtw|\bvat|\btva|\bbce|\brpr|\brpm|\bon|entreprise|enterprise)[\s.-]*(nummer|nr|number|no|n°|numéro)?[\s.:#°-]*$/i;

// ---------- Wat elke pagina in de browser meegeeft (draait in page.evaluate) ----------
// Wordt als functie in de browser uitgevoerd: alleen lezen, niets aanklikken.
function paginaSignalen() {
  const body = document.body; const tekst = body ? body.innerText : '';
  const juridisch = [...document.querySelectorAll('a[href]')].map((a) => ({ text: (a.innerText || a.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 80), href: a.href }))
    .filter((l) => /privacy|privé|prive|gegevensbescherming|persoonsgegevens|gdpr|\bavg\b|cookie|voorwaarden|conditions|terms|cgv|retour|herroep|ruilen|terugsturen|disclaimer|juridisch|wettelijk|legal|colofon|impressum|mentions/i.test(l.text + ' ' + l.href))
    .slice(0, 25);
  const nummers = [];
  for (const m of tekst.matchAll(/(?:\bBE[\s.-]?|(?<![\w.]))([01]\d{3}[\s.]?\d{3}[\s.]?\d{3}|\d{3}[\s.]\d{3}[\s.]\d{3})(?![\d])/g)) {
    if (nummers.length >= 10) break;
    nummers.push({ nr: m[0], voor: tekst.slice(Math.max(0, m.index - 40), m.index) });
  }
  const adres = /\b[1-9]\d{3}\s+[A-ZÀ-Ý][a-zà-ÿ'-]+/.test(tekst) && /[A-Za-zÀ-ÿ'-]+(straat|laan|weg|plein|steenweg|dreef|lei|baan|kaai|markt|hof|dijk|vest|veld|berg|singel|pad|rue|avenue|chaussée|place)\s*\d+/i.test(tekst);
  const vp = document.querySelector('meta[name=viewport]')?.getAttribute('content') || null;
  const velden = [...document.querySelectorAll('input, textarea, select')].filter((e) => !['hidden', 'submit', 'button', 'image', 'reset'].includes(e.type) && e.offsetParent !== null);
  // Velden en afbeeldingen als korte kenmerken, zodat een veld dat op elke pagina terugkomt (bv. zoeken) maar één keer telt.
  const kenmerk = (e) => `${e.closest('form')?.getAttribute('action') || ''}|${e.type}|${e.name || e.id || e.placeholder || ''}`;
  const zonderLabel = velden.filter((e) => !(e.labels && e.labels.length) && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.getAttribute('title')).map(kenmerk).slice(0, 50);
  const beelden = [...document.querySelectorAll('img')].filter((i) => i.offsetParent !== null && (i.naturalWidth || i.width) > 40);
  // Een zichtbaar blok over cookies met een knop: een eigen of onbekende cookiebanner.
  const bannerKandidaat = [...document.querySelectorAll('div, section, aside, dialog')].find((el) => {
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') return false;
    const t = (el.innerText || '').slice(0, 800); if (t.length > 800 || !/cookie/i.test(t)) return false;
    return !!el.querySelector('button, a[role=button], [class*=accept], [id*=accept]') && /accepte|akkoord|toestaan|aanvaard|accept|allow|ok\b|weiger|instellingen|voorkeuren/i.test(t);
  });
  const bron = [...document.querySelectorAll('script[src]')].map((s) => s.src).join(' ') + ' ' + [...document.querySelectorAll('[id],[class]')].slice(0, 3000).map((e) => `${e.id} ${typeof e.className === 'string' ? e.className : ''}`).join(' ');
  return {
    juridisch, nummers, adres, viewport: vp, lang: document.documentElement.getAttribute('lang') || '',
    velden: velden.map(kenmerk).slice(0, 80), veldenZonderLabel: zonderLabel,
    afbeeldingen: beelden.map((i) => (i.currentSrc || i.src).split('?')[0]).slice(0, 80),
    afbeeldingenZonderAlt: beelden.filter((i) => i.getAttribute('alt') === null).map((i) => (i.currentSrc || i.src).split('?')[0]).slice(0, 80),
    herroeping: /herroep|bedenktijd|veertien dagen|14 dagen|14 kalenderdagen|retourneren|retourbeleid|droit de rétractation/i.test(tekst),
    // Een link of knop om een aankoop online te herroepen. Alleen uitleg ("Herroepingsrecht") of een modelformulier telt niet.
    herroepKnop: [...document.querySelectorAll('a[href], button, input[type=submit], [role=button]')].map((e) => (e.innerText || e.value || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' '))
      .find((t) => t.length <= 80 && /(overeenkomst|contract|aankoop|bestelling)( hier| online| nu)? (herroepen|ontbinden|annuleren)|(hier|online|nu) (de |het |uw |je |mijn )?((overeenkomst|contract|aankoop|bestelling) )?herroepen|herroep (hier|nu|online|uw|je|mijn|de|deze)\b|herroepings(knop|functie)|withdraw from (the |this |your )?(contract|purchase)|(me |se )?rétracter (du contrat |de la commande )?ici|renoncer au contrat/i.test(t)) || null,
    toestemmingBron: bron.slice(0, 20000), cookieBlok: !!bannerKandidaat,
    // Tekst van de privacy- of cookiepagina, om na te gaan of de gebruikte diensten erin genoemd worden.
    privacyTekst: /privacy|privé|prive|gegevensbescherming|cookie/i.test(location.pathname + ' ' + document.title) ? tekst.slice(0, 40000).toLowerCase() : null,
  };
}

// ---------- Analyse na de crawl ----------
const JURIDISCH = /privacy|gegevensbescherming|persoonsgegevens|voorwaarden|conditions|terms|retour|herroep|terugsturen|cookiebeleid|cookie-policy/i;
// Alleen het laatste deel van het adres telt: /privacy-policy/ wel, een link die toevallig onder /privacy-policy/ hangt niet.
const laatsteDeel = (url) => { try { return decodeURIComponent(new URL(url).pathname).split('/').filter(Boolean).pop() || ''; } catch { return ''; } };
const isJuridischeLink = (tekst, url) => JURIDISCH.test(`${tekst || ''} ${laatsteDeel(url)}`);
const rel = (u, origin) => (u && u.startsWith(origin) ? u.slice(origin.length) || '/' : u);
const RE = {
  privacy: /privacy|privé|prive|gegevensbescherming|persoonsgegevens|gdpr|\bavg\b|vie-privee|datenschutz/i,
  cookies: /cookie/i,
  voorwaarden: /voorwaarden|conditions|terms|\bcgv\b|verkoopsvoorwaarden/i,
  herroeping: /retour|herroep|ruilen|terugsturen|rétractation|returns?\b/i,
};

function analyseer(scan) {
  const o = scan.origin; const ok = scan.pages.filter((p) => p.status && p.status < 400 && p.wet);
  const home = scan.pages[0]?.wet ? scan.pages[0] : ok[0];
  const statusVan = new Map([...scan.pages.map((p) => [p.url, p.status]), ...scan.linkChecks.map((l) => [l.target, l.status])]);
  // Juridische links, ontdubbeld per doel.
  const links = new Map();
  for (const p of ok) for (const l of p.wet.juridisch) { if (!links.has(l.href)) links.set(l.href, { ...l, van: rel(p.url, o), status: statusVan.get(l.href.split('#')[0]) }); }
  const vind = (re) => [...links.values()].filter((l) => re.test(l.text + ' ' + l.href));
  const eerste = (lijst) => lijst.find((l) => !l.status || l.status < 400) || lijst[0] || null;
  const privacyLinks = vind(RE.privacy); const cookieLinks = vind(RE.cookies).filter((l) => !RE.privacy.test(l.text + ' ' + l.href));
  const voorwaardenLinks = vind(RE.voorwaarden); const herroepLinks = vind(RE.herroeping);
  const privacyTekst = ok.map((p) => p.wet.privacyTekst).filter(Boolean).join('\n');

  // Ondernemingsnummer: geldig nummer met passende context, op om het even welke pagina.
  let nummer = null; let ongeldig = null;
  for (const p of ok) for (const n of p.wet.nummers) {
    const ctx = /^BE/i.test(n.nr) || KBO_CONTEXT.test(n.voor);
    if (!ctx) continue;
    if (geldigOndernemingsnummer(n.nr)) { if (!nummer) nummer = { nr: opmaakNummer(n.nr), pagina: rel(p.url, o) }; } else if (!ongeldig) ongeldig = { nr: n.nr.trim(), pagina: rel(p.url, o) };
  }

  // Diensten van derden en cookies, allemaal zonder dat er op een banner geklikt werd.
  const diensten = new Map();
  for (const p of scan.pages) for (const h of p.derden || []) {
    const def = DIENSTEN.find((d) => d.id === h.id); if (!def) continue;
    if (!diensten.has(h.id)) diensten.set(h.id, { id: h.id, naam: def.naam, soort: def.soort, geladen: false, meet: false, consentMode: null, cookies: [], paginas: new Set(), laadFout: false });
    const d = diensten.get(h.id); d.geladen = true; d.paginas.add(rel(p.url, o));
    if (h.meet) { d.meet = true; if (h.consentMode) d.consentMode = h.consentMode; }
  }
  for (const p of scan.pages) for (const id of p.derdenFout || []) if (diensten.has(id)) diensten.get(id).laadFout = true;
  for (const c of scan.cookies || []) for (const def of DIENSTEN) if (def.cookie && def.cookie.test(c.name)) {
    if (!diensten.has(def.id)) diensten.set(def.id, { id: def.id, naam: def.naam, soort: def.soort, geladen: true, meet: false, consentMode: null, cookies: [], paginas: new Set() });
    diensten.get(def.id).cookies.push(c.name);
  }
  const lijst = [...diensten.values()].map((d) => {
    // Vóór toestemming gemeten = gegevens doorgestuurd of een volgcookie gezet. Google Consent Mode met "geweigerd"
    // en zonder cookie is geen volgen: Google krijgt dan enkel een anoniem signaal.
    const anoniem = d.consentMode && !d.consentMode.statistiek && !d.consentMode.advertentie && !d.cookies.length;
    const volgtVooraf = VOLGT.has(d.soort) && (d.cookies.length > 0 || (d.meet && !anoniem));
    // Script niet geladen op de meetlocatie en niets gemeten: dan weten we niet of het vóór toestemming zou meten.
    const onzeker = VOLGT.has(d.soort) && !volgtVooraf && !!d.laadFout && !d.meet;
    return { ...d, paginas: [...d.paginas].slice(0, 5), cookies: [...new Set(d.cookies)], anoniem: !!anoniem, volgtVooraf, onzeker };
  }).sort((a, b) => Number(b.volgtVooraf) - Number(a.volgtVooraf) || a.naam.localeCompare(b.naam));

  const bronAlles = ok.map((p) => p.wet.toestemmingBron).join(' ');
  const tool = herkenToestemmingTool(bronAlles);
  const banner = tool || ok.some((p) => p.wet.cookieBlok) ? (tool || 'eigen of onbekende cookiebanner') : null;
  const nietGenoemd = privacyTekst ? lijst.filter((d) => VOLGT.has(d.soort) && !noemt(privacyTekst, d.id)).map((d) => d.naam) : [];

  // Toegankelijkheid (basis): alleen wat zonder hulpmiddelen vast te stellen is.
  const vp = home?.wet.viewport || '';
  const maxScale = Number((/maximum-scale\s*=\s*([\d.]+)/i.exec(vp) || [])[1]);
  const zoomGeblokkeerd = /user-scalable\s*=\s*(no|0)\b/i.test(vp) || (!Number.isNaN(maxScale) && maxScale < 2);
  const som = (k) => new Set(ok.flatMap((p) => (Array.isArray(p.wet[k]) ? p.wet[k] : []))).size; // uniek over alle pagina's

  return {
    privacy: eerste(privacyLinks), cookiebeleid: eerste(cookieLinks), voorwaarden: eerste(voorwaardenLinks), herroepLink: eerste(herroepLinks),
    herroepTekst: ok.some((p) => p.wet.herroeping), herroepKnop: ok.map((p) => p.wet.herroepKnop).find(Boolean) || null,
    ondernemingsnummer: nummer, ongeldigNummer: nummer ? null : ongeldig,
    adres: ok.some((p) => p.wet.adres), email: scan.pages.some((p) => p.hasMail), telefoon: scan.pages.some((p) => p.hasTel),
    contactOpHome: !!(home && (home.hasTel || home.hasMail)), contactInMenu: !!(home?.navLinks || []).some((l) => /contact/i.test(l.text + ' ' + l.href)),
    formulieren: ok.some((p) => (p.forms || []).some((f) => f.fields.some((x) => /mail|naam|name|tel|phone/i.test(x.type + ' ' + x.name)))),
    diensten: lijst, toestemming: banner, privacyGelezen: !!privacyTekst, nietGenoemd,
    toegankelijkheid: { viewport: vp || null, zoomGeblokkeerd, lang: home?.wet.lang || '', velden: som('velden'), veldenZonderLabel: som('veldenZonderLabel'),
      afbeeldingen: som('afbeeldingen'), afbeeldingenZonderAlt: som('afbeeldingenZonderAlt') },
  };
}
const NOEM = { ga: /google analytics|analytics|_ga\b/, gads: /google ads|adwords|doubleclick|remarketing/, meta: /facebook|meta|pixel|_fbp/, linkedin: /linkedin/, tiktok: /tiktok/,
  pinterest: /pinterest/, x: /twitter|\bx\b/, hotjar: /hotjar/, clarity: /clarity|microsoft/, hubspot: /hubspot/, matomo: /matomo|piwik/, jetpack: /jetpack|wordpress\.com|automattic/, sourcebuster: /sourcebuster|herkomst|order attribution|sbjs/ };
const noemt = (tekst, id) => (NOEM[id] || /$^/).test(tekst);

// ---------- Bevindingen ----------
const isWebshop = (st) => !!st && (st.type === 'webshop' || (st.ook || []).includes('webshop'));
// Verkoopvoorwaarden en herroepingsrecht (boek VI WER) beschermen consumenten: ze gelden alleen voor een webshop
// die aan particulieren verkoopt, niet voor een webshop alleen voor bedrijven of een gewone bedrijfssite.
const { verkooptAanConsumenten } = require('./sitetype');
// Sleutels beginnen met "wet|" zodat een herkeuring ze kan volgen.
function bevindingen(scan) {
  const w = scan.wettelijk; if (!w) return [];
  const F = []; const add = (f) => F.push({ categorie: 'Privacy en wettelijk', pagina: '/', ...f });
  const webshop = isWebshop(scan.sitetype); const consument = verkooptAanConsumenten(scan.sitetype);
  const volgers = w.diensten.filter((d) => d.volgtVooraf);

  if (volgers.length) add({ key: 'wet|volgen-zonder-toestemming', prioriteit: 'middel', aantal: volgers.length,
    titel: 'Bezoekers worden gevolgd vóór ze toestemming gaven',
    klant: `Zodra iemand uw site opent, ${volgers.length === 1 ? `begint ${volgers[0].naam}` : `beginnen ${volgers.map((d) => d.naam).join(' en ')}`} al te meten, nog vóór de bezoeker toestemming gaf.${w.toestemming ? ' Er is wel een cookiebanner, maar die houdt dit niet tegen.' : ' Er is ook geen cookiebanner die om toestemming vraagt.'} In België mag dat pas na toestemming.`,
    webbouwer: `Zonder interactie met een banner: ${volgers.map((d) => `${d.naam}${d.cookies.length ? ` (cookies ${d.cookies.join(', ')})` : ''}${d.meet ? ' (meetverzoek verstuurd)' : ''}${d.consentMode ? ` [Consent Mode: statistiek ${d.consentMode.statistiek ? 'toegestaan' : 'geweigerd'}]` : ''}`).join('; ')}. Toestemmingstool: ${w.toestemming || 'geen gevonden'}. Scripts pas laden na toestemming (blokkering via de CMP of Google Consent Mode v2 met standaard "denied"). Kader: art. 10/2 wet elektronische communicatie, AVG.` });
  else if (!w.toestemming && w.diensten.some((d) => VOLGT.has(d.soort))) { /* geladen maar niets verstuurd: geen bevinding */ }

  const nodigPrivacy = w.formulieren || w.diensten.some((d) => VOLGT.has(d.soort)) || webshop;
  if (!w.privacy) add({ key: 'wet|privacyverklaring', prioriteit: nodigPrivacy ? 'middel' : 'laag', titel: 'Geen privacyverklaring gevonden',
    klant: nodigPrivacy ? `Uw site verzamelt persoonsgegevens (${[w.formulieren && 'via formulieren', w.diensten.some((d) => VOLGT.has(d.soort)) && 'via statistieken of advertentiediensten', webshop && 'via bestellingen'].filter(Boolean).join(', ')}), maar er is geen link naar een privacyverklaring. Wie gegevens verzamelt, moet uitleggen wat ermee gebeurt.`
      : 'Er is geen link naar een privacyverklaring. Zodra u gegevens van bezoekers verzamelt, bijvoorbeeld via een contactformulier, is die verplicht.',
    webbouwer: 'Geen link met privacy, gegevensbescherming of AVG/GDPR gevonden op de gescande pagina\'s. Informatieplicht: art. 13 AVG. Bij voorkeur in de voettekst van elke pagina.' });
  else if (w.privacy.status >= 400) add({ key: 'wet|privacyverklaring', prioriteit: 'middel', titel: 'De link naar de privacyverklaring werkt niet',
    klant: 'Er is een link naar een privacyverklaring, maar die geeft een foutpagina.', webbouwer: `${w.privacy.href} geeft HTTP ${w.privacy.status} (link "${w.privacy.text}" op ${w.privacy.van}).` });
  if (w.privacy && w.nietGenoemd.length) add({ key: 'wet|privacy-onvolledig', prioriteit: 'laag', titel: 'Privacyverklaring noemt niet alle gebruikte diensten',
    klant: `De site gebruikt ${w.nietGenoemd.join(' en ')}, maar dat staat niet in de privacyverklaring of het cookiebeleid. Bezoekers horen te weten wie hun gegevens krijgt.`,
    webbouwer: `Niet teruggevonden in de tekst van de privacy- of cookiepagina: ${w.nietGenoemd.join(', ')}. Controle op naam, geen juridische beoordeling van de tekst.` });

  if (!w.ondernemingsnummer) add({ key: 'wet|ondernemingsnummer', prioriteit: 'middel', titel: w.ongeldigNummer ? 'Ondernemingsnummer lijkt niet te kloppen' : 'Ondernemingsnummer niet gevonden',
    klant: w.ongeldigNummer ? `Het ondernemingsnummer op de site (${w.ongeldigNummer.nr}) klopt niet: het controlegetal past niet. Wellicht een tikfout.`
      : 'Het ondernemingsnummer staat niet op de site. Elke onderneming met een website moet dat nummer vermelden, bijvoorbeeld in de voettekst.',
    webbouwer: w.ongeldigNummer ? `${w.ongeldigNummer.nr} op ${w.ongeldigNummer.pagina} faalt op de modulo-97-controle.` : 'Geen geldig Belgisch ondernemingsnummer (modulo 97) bij "ondernemingsnummer", "BTW", "KBO" of "BE". Verplicht: art. III.25 en XII.6 WER.' });
  const ontbreekt = [!w.email && 'e-mailadres', !w.adres && 'adres'].filter(Boolean);
  if (ontbreekt.length) add({ key: 'wet|identiteit', prioriteit: 'laag', titel: 'Niet alle verplichte contactgegevens staan op de site',
    klant: `Op de site staat geen ${ontbreekt.join(' en geen ')} van de onderneming. Wie online diensten of producten aanbiedt, moet duidelijk maken wie erachter zit en hoe men u bereikt.`,
    webbouwer: `Niet gevonden op de gescande pagina's: ${ontbreekt.join(', ')} (adres = postcode en straat met huisnummer). Verplicht: art. XII.6 WER.` });

  if (consument && !w.voorwaarden) add({ key: 'wet|verkoopvoorwaarden', prioriteit: 'middel', titel: 'Webshop zonder verkoopvoorwaarden',
    klant: 'De webshop heeft geen link naar algemene voorwaarden of verkoopvoorwaarden. Klanten weten zo niet wat er geldt bij levering, betaling of een geschil.',
    webbouwer: 'Geen link met voorwaarden, terms of conditions gevonden. Precontractuele informatie: art. VI.45 WER.' });
  if (consument && !w.herroepLink && !w.herroepTekst) add({ key: 'wet|herroeping', prioriteit: 'middel', titel: 'Geen uitleg over het herroepingsrecht',
    klant: 'Nergens staat dat klanten een online aankoop binnen 14 dagen mogen terugsturen, en hoe ze dat doen. Ontbreekt die uitleg, dan kan de bedenktermijn voor de klant tot een jaar langer worden.',
    webbouwer: 'Geen tekst of link over herroeping, retour of bedenktijd gevonden. Art. VI.45 en VI.47 WER (modelformulier voor herroeping).' });

  // Online herroepingsfunctie: verplicht voor online verkoop aan consumenten sinds 14 augustus 2026 (wet van 19 juli 2026).
  // Een aanwijzing, geen vaststelling: de knop kan in de klantaccount staan, en verse of op maat gemaakte producten vallen erbuiten.
  // Een oude scan (herroepKnop undefined) keek hier niet naar.
  if (consument && w.herroepKnop === null) add({ key: 'wet|herroepingsknop', prioriteit: 'middel', zekerheid: 'aanwijzing', titel: 'Geen knop gevonden om een aankoop online te herroepen',
    klant: 'Sinds 14 augustus 2026 moeten webshops voor particulieren een knop hebben waarmee een klant zijn aankoop online kan herroepen. Op de bekeken pagina\'s staat die niet. Verkoopt u alleen producten zonder herroepingsrecht, zoals verse voeding of maatwerk, dan is de knop niet nodig.',
    webbouwer: 'Geen link of knop gevonden zoals "Hier de overeenkomst herroepen" op de gescande pagina\'s. Kijk na of ze in de klantaccount staat. Art. VI.61/2 WER (richtlijn 2023/2673): goed zichtbaar tijdens de hele herroepingstermijn, daarna een tweede knop "Herroeping bevestigen" en meteen een ontvangstbevestiging. Uitzonderingen: art. VI.53 WER.' });

  const t = w.toegankelijkheid; const tg = [];
  if (t.zoomGeblokkeerd) tg.push(['zoom', 'inzoomen op een gsm is uitgeschakeld', `viewport "${t.viewport}"`]);
  if (!t.lang) tg.push(['taal', 'de taal van de pagina is niet ingesteld, waardoor voorleessoftware de tekst verkeerd uitspreekt', '<html> zonder lang-attribuut']);
  if (t.afbeeldingen >= 3 && t.afbeeldingenZonderAlt / t.afbeeldingen > 0.2) tg.push(['alt', `${t.afbeeldingenZonderAlt} van de ${t.afbeeldingen} afbeeldingen hebben geen beschrijving voor blinde bezoekers`, `${t.afbeeldingenZonderAlt}/${t.afbeeldingen} zichtbare img zonder alt`]);
  if (t.veldenZonderLabel) tg.push(['label', `${t.veldenZonderLabel === 1 ? '1 formulierveld heeft' : `${t.veldenZonderLabel} formuliervelden hebben`} geen benoeming die voorleessoftware kan lezen`, `${t.veldenZonderLabel}/${t.velden} velden zonder label, aria-label of title`]);
  if (tg.length) add({ key: 'wet|toegankelijkheid', prioriteit: 'laag', aantal: tg.length, titel: 'Basis-toegankelijkheid kan beter',
    klant: `Niet iedereen kan uw site vlot gebruiken: ${tg.map((x) => x[1]).join('; ')}.`,
    webbouwer: tg.map((x) => x[2]).join(' | ') + '. Basiscontrole, geen volledige WCAG-audit. Voor webshops geldt sinds 28 juni 2025 de Europese toegankelijkheidsrichtlijn (micro-ondernemingen vrijgesteld).' });
  return F;
}

// ---------- Advies voor de samenvatting ----------
const ADVIES = {
  'volgen-zonder-toestemming': ['Statistiek- en advertentiediensten pas laten starten nadat de bezoeker toestemming gaf, via een cookiebanner die dat echt tegenhoudt.', 'Webdeveloper'],
  privacyverklaring: ['Een privacyverklaring opstellen (welke gegevens, waarom, hoe lang, wie ze krijgt) en in de voettekst linken.', 'Zaakvoerder, met hulp van de webdeveloper'],
  'privacy-onvolledig': ['De ontbrekende diensten toevoegen aan de privacyverklaring of het cookiebeleid.', 'Zaakvoerder of wie de teksten beheert'],
  ondernemingsnummer: ['Het ondernemingsnummer in de voettekst zetten, samen met naam en adres.', 'Wie de teksten van de site beheert'],
  identiteit: ['Naam, adres en e-mailadres van de onderneming in de voettekst of op de contactpagina zetten.', 'Wie de teksten van de site beheert'],
  verkoopvoorwaarden: ['Verkoopvoorwaarden opstellen en vanuit de voettekst en de kassa linken.', 'Zaakvoerder, eventueel met juridisch advies'],
  herroeping: ['Een pagina over terugsturen en het herroepingsrecht (14 dagen) toevoegen, met het modelformulier.', 'Zaakvoerder en webdeveloper'],
  herroepingsknop: ['Een duidelijke link "Hier de overeenkomst herroepen" in de voettekst en bij elke bestelling zetten, als uw producten onder het herroepingsrecht vallen.', 'Webdeveloper of het webshopplatform'],
  toegankelijkheid: ['De vermelde punten laten aanpassen; meestal kleine ingrepen in het thema.', 'Webdeveloper'],
};
const PROBLEEM = {
  'volgen-zonder-toestemming': 'Bezoekers worden gevolgd nog vóór ze toestemming gaven.', privacyverklaring: 'Er is geen (werkende) privacyverklaring.',
  'privacy-onvolledig': 'De privacyverklaring noemt niet alle gebruikte diensten.', ondernemingsnummer: 'Het ondernemingsnummer ontbreekt of klopt niet.',
  identiteit: 'Niet alle verplichte contactgegevens staan op de site.', verkoopvoorwaarden: 'De webshop heeft geen verkoopvoorwaarden.',
  herroeping: 'De webshop legt het herroepingsrecht niet uit.', herroepingsknop: 'Er is geen knop gevonden om een aankoop online te herroepen.', toegankelijkheid: 'Enkele eenvoudige punten maken de site moeilijker voor wie slecht ziet.',
};
function regel(f) {
  const sub = f.key.split('|')[1];
  const [advies, wie] = ADVIES[sub] || ['Laten nakijken.', 'Webdeveloper'];
  return { cat: 'privacy', groep: f.key, probleem: PROBLEEM[sub] || f.titel || f.klant, advies, wie };
}

// ---------- Overzicht voor rapport en samenvatting ----------
// Vier onderdelen, elk met een toestand: in orde, aandacht, niet van toepassing.
const ONDERDELEN = [
  { id: 'toestemming', naam: 'Toestemming en volgen', sleutels: ['volgen-zonder-toestemming'] },
  { id: 'privacy', naam: 'Privacyverklaring', sleutels: ['privacyverklaring', 'privacy-onvolledig'] },
  { id: 'identiteit', naam: 'Wie zit erachter', sleutels: ['ondernemingsnummer', 'identiteit'] },
  { id: 'verkoop', naam: 'Verkoopregels webshop', sleutels: ['verkoopvoorwaarden', 'herroeping', 'herroepingsknop'] },
  { id: 'toegankelijk', naam: 'Basis-toegankelijkheid', sleutels: ['toegankelijkheid'] },
];
function overzicht(scan, findings) {
  const w = scan.wettelijk; if (!w) return null;
  const webshop = isWebshop(scan.sitetype); const consument = verkooptAanConsumenten(scan.sitetype);
  const b2b = webshop && !consument;
  const heeft = (k) => findings.some((f) => f.key === `wet|${k}`);
  const volg = w.diensten.filter((d) => VOLGT.has(d.soort));
  const rijen = [
    { onderdeel: 'toestemming', vraag: 'Start de site met volgen vóór de bezoeker toestemming gaf?', ok: !heeft('volgen-zonder-toestemming'), nvt: !heeft('volgen-zonder-toestemming') && volg.length > 0 && volg.every((d) => d.onzeker),
      uitleg: heeft('volgen-zonder-toestemming') ? `Ja: ${w.diensten.filter((d) => d.volgtVooraf).map((d) => d.naam).join(', ')}.`
        : volg.length && volg.every((d) => d.onzeker) ? `Niet te beoordelen: ${volg.map((d) => d.naam).join(', ')} kon vanaf de meetlocatie niet laden.`
        : volg.length ? `Nee. ${volg.filter((d) => !d.onzeker).map((d) => d.naam).join(', ')} ${volg.filter((d) => !d.onzeker).length === 1 ? 'wacht' : 'wachten'} op toestemming${volg.some((d) => d.anoniem) ? ' (Google Consent Mode stuurt enkel anonieme signalen)' : ''}.` : 'Nee. Er werden geen statistiek- of advertentiediensten gevonden.' },
    { onderdeel: 'toestemming', vraag: 'Is er een cookiebanner?', ok: !!w.toestemming || !volg.length, nvt: !w.toestemming && !volg.length,
      uitleg: w.toestemming ? `Ja (${w.toestemming}).` : volg.length ? 'Nee, terwijl de site wel volgdiensten gebruikt.' : 'Niet gevonden, en ook niet nodig: er zijn geen volgdiensten.' },
    { onderdeel: 'privacy', vraag: 'Is er een werkende privacyverklaring?', ok: !heeft('privacyverklaring'),
      uitleg: w.privacy && !heeft('privacyverklaring') ? `Ja: "${w.privacy.text || rel(w.privacy.href, scan.origin)}" (gelinkt vanaf ${w.privacy.van}).` : w.privacy ? 'Er is een link, maar die werkt niet.' : 'Niet gevonden.' },
    { onderdeel: 'privacy', vraag: 'Noemt ze de diensten die de site gebruikt?', ok: !heeft('privacy-onvolledig'), nvt: !w.privacyGelezen || !volg.length,
      uitleg: !w.privacyGelezen ? 'Niet beoordeeld: de privacypagina zat niet in de gescande pagina\'s.' : !volg.length ? 'Niet van toepassing: geen volgdiensten.' : heeft('privacy-onvolledig') ? `Niet genoemd: ${w.nietGenoemd.join(', ')}.` : 'Ja, alle gevonden diensten worden genoemd.' },
    { onderdeel: 'identiteit', vraag: 'Staat het ondernemingsnummer op de site, en klopt het?', ok: !!w.ondernemingsnummer,
      uitleg: w.ondernemingsnummer ? `Ja: ${w.ondernemingsnummer.nr} (controlegetal klopt).` : w.ongeldigNummer ? `Er staat ${w.ongeldigNummer.nr}, maar het controlegetal klopt niet.` : 'Niet gevonden.' },
    { onderdeel: 'identiteit', vraag: 'Staan adres en e-mailadres op de site?', ok: w.adres && w.email,
      uitleg: `Adres: ${w.adres ? 'ja' : 'niet gevonden'}. E-mail: ${w.email ? 'ja' : 'niet gevonden'}. Telefoon: ${w.telefoon ? 'ja' : 'niet gevonden'}.` },
    { onderdeel: 'identiteit', vraag: 'Vindt een bezoeker die gegevens vanaf de startpagina?', ok: w.contactOpHome || w.contactInMenu,
      uitleg: w.contactOpHome ? 'Ja, ze staan op de startpagina.' : w.contactInMenu ? 'Ja, via het menu-item Contact.' : 'Niet zonder zoeken.' },
    { onderdeel: 'verkoop', vraag: 'Heeft de webshop verkoopvoorwaarden?', ok: !!w.voorwaarden, nvt: !consument,
      uitleg: b2b ? (w.voorwaarden ? 'Webshop voor bedrijven; er zijn voorwaarden.' : 'Webshop alleen voor bedrijven: de regels voor consumenten gelden niet. Voorwaarden blijven wel nuttig.')
        : !webshop ? (w.voorwaarden ? 'Geen webshop; er zijn wel voorwaarden.' : 'Geen webshop: niet verplicht, wel nuttig bij offertes.') : w.voorwaarden ? `Ja: "${w.voorwaarden.text}".` : 'Niet gevonden.' },
    { onderdeel: 'verkoop', vraag: 'Legt de webshop uit hoe klanten iets terugsturen (14 dagen)?', ok: !heeft('herroeping'), nvt: !consument,
      uitleg: b2b ? 'Niet van toepassing: het herroepingsrecht geldt alleen voor consumenten.' : !webshop ? 'Geen webshop.' : heeft('herroeping') ? 'Niet gevonden.' : 'Ja.' },
    { onderdeel: 'verkoop', vraag: 'Is er een knop om een aankoop online te herroepen?', ok: !!w.herroepKnop, nvt: !consument || w.herroepKnop === undefined,
      uitleg: b2b ? 'Niet van toepassing: geldt alleen voor verkoop aan consumenten.' : !webshop ? 'Geen webshop.' : w.herroepKnop ? `Ja: "${w.herroepKnop}".` : w.herroepKnop === undefined ? 'Niet nagekeken in deze keuring.' : 'Niet gevonden op de bekeken pagina\'s. Niet nodig voor producten zonder herroepingsrecht (bv. verse voeding, maatwerk).' },
    { onderdeel: 'toegankelijk', vraag: 'Kan een bezoeker op de gsm inzoomen?', ok: !w.toegankelijkheid.zoomGeblokkeerd,
      uitleg: w.toegankelijkheid.zoomGeblokkeerd ? `Nee, inzoomen is uitgeschakeld.` : 'Ja.' },
    { onderdeel: 'toegankelijk', vraag: 'Hebben afbeeldingen en formuliervelden een beschrijving?', ok: !(w.toegankelijkheid.afbeeldingen >= 3 && w.toegankelijkheid.afbeeldingenZonderAlt / w.toegankelijkheid.afbeeldingen > 0.2) && !w.toegankelijkheid.veldenZonderLabel,
      uitleg: `Afbeeldingen zonder beschrijving: ${w.toegankelijkheid.afbeeldingenZonderAlt} van ${w.toegankelijkheid.afbeeldingen}. Velden zonder benoeming: ${w.toegankelijkheid.veldenZonderLabel} van ${w.toegankelijkheid.velden}. Taal ingesteld: ${w.toegankelijkheid.lang || 'nee'}.` },
  ];
  const onderdelen = ONDERDELEN.map((x) => {
    const r = rijen.filter((y) => y.onderdeel === x.id); const nvt = r.every((y) => y.nvt);
    const fout = findings.filter((f) => x.sleutels.some((s) => f.key === `wet|${s}`));
    return { ...x, nvt, toestand: nvt ? 'n.v.t.' : !fout.length ? 'in orde' : fout.some((f) => f.prioriteit === 'middel' || f.prioriteit === 'hoog') ? 'actie nodig' : 'kan beter' };
  });
  return { rijen, onderdelen, diensten: w.diensten.map((d) => ({ naam: d.naam, soort: SOORT[d.soort], volgtVooraf: d.volgtVooraf, anoniem: d.anoniem, onzeker: d.onzeker, cookies: d.cookies, paginas: d.paginas })) };
}

module.exports = { isJuridischeLink, DIENSTEN, herkenDienst, consentMode, herkenToestemmingTool, geldigOndernemingsnummer, opmaakNummer, paginaSignalen, analyseer, bevindingen, regel, overzicht, ONDERDELEN };

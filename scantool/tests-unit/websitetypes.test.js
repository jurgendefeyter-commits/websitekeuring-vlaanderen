// Zelftest van de websitetypes: herkenning, hoofdtype plus extra types, klantreizen en de herroepingsknop.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
// Antwoorden van de keurder, in volgorde. Moet klaarstaan vóór goedkeuren.js geladen wordt.
const V = require('../src/vraag'); const antwoorden = []; const vragen = [];
V.vraag = async (t, std) => { vragen.push(t); const a = antwoorden.shift(); return a === undefined || a === '' ? std ?? '' : a; };
const { sitetype, TYPES, ookNamen, verkooptAanConsumenten } = require('../src/sitetype');
const { goedkeuren, KEUZES, voorstelOok } = require('../src/goedkeuren');
const { identify } = require('../src/identify'); const w = require('../src/wettelijk');

const O = 'https://x.be';
const pg = (pad, x = {}) => ({ status: 200, url: O + pad, title: '', h1: [], forms: [], ctas: [], kernwoorden: [], diensten: [], navLinks: [], links: [], buttons: [], menuItems: 5, artikel: { isArtikel: false, lijst: 0, rss: [] }, ...x });
const scan = (...pages) => ({ origin: O, pages });
const knop = (text, pad) => ({ ctas: [{ text, href: O + pad }] });
const artikel = (n) => pg(`/a/${n}`, { h1: [`Winterwandeling ${n}`], artikel: { isArtikel: true, lijst: 0, rss: [] } });
const lead = { index: 0, id: 'gids', cls: '', fields: [{ tag: 'input', type: 'text', name: 'naam' }, { tag: 'input', type: 'email', name: 'email' }] };
const login = { index: 0, id: null, cls: '', fields: [{ tag: 'input', type: 'text', name: 'user' }, { tag: 'input', type: 'password', name: 'pw' }] };
const reizen = (s, st) => identify(s, st, { veilig: true }).filter((c) => c.klantreis).map((c) => c.reis);

test('"Boeken" of "tickets" alleen maakt geen booking website', () => {
  for (const [t, p] of [['Boeken', '/boeken/'], ['Tickets derby uitverkocht', '/sport/tickets-derby'], ['Tickets beheren', '/functies/tickets'], ['Natuurreservaat', '/natuur'], ['All rights reserved', '/legal']]) {
    const st = sitetype(scan(pg('/', { ...knop(t, p), kernwoorden: ['tickets'] }))); assert.strictEqual(st.type, 'vitrine', t);
  }
  const st = sitetype(scan(pg('/', knop('Tickets', '/tickets'))));
  assert.strictEqual(st.type, 'vitrine'); assert.strictEqual(st.mogelijk[0].type, 'reservatie', 'een knop "Tickets" is wel een hint');
});

test('duidelijke reservatieknoppen blijven herkend', () => {
  for (const [t, p] of [['Reserveer een tafel', '/x'], ['Boek nu', '/x'], ['Afspraak maken', '/x'], ['Koop tickets', '/x'], ['Tickets bestellen', '/x'], ['Book now', '/x'], ['Hier', '/reserveren/'], ['Hier', '/afspraak']])
    assert.strictEqual(sitetype(scan(pg('/', knop(t, p)))).type, 'reservatie', `${t} ${p}`);
});

test('een veld met "date" in een ander woord of een geboortedatum is geen reservatie', () => {
  const f = (name, type = 'text') => sitetype(scan(pg('/', { forms: [{ cls: '', fields: [{ name, type }] }] }))).type;
  assert.strictEqual(f('update_profile'), 'vitrine'); assert.strictEqual(f('geboortedatum', 'date'), 'vitrine'); assert.strictEqual(f('candidate'), 'vitrine');
  assert.strictEqual(f('bookingDate'), 'reservatie'); assert.strictEqual(f('datum', 'date'), 'reservatie');
});

test('content website: startpagina is een lijst artikels; een bedrijf met een blog krijgt het als extra type', () => {
  const st = sitetype(scan(pg('/', { artikel: { isArtikel: false, lijst: 6, rss: [O + '/feed/'] } }), artikel(1), artikel(2), artikel(3)));
  assert.strictEqual(st.type, 'inhoud'); assert.strictEqual(st.zekerheid, 'zeker');
  const bedrijf = sitetype(scan(pg('/'), pg('/diensten'), pg('/over'), pg('/contact'), artikel(1), artikel(2), artikel(3)));
  assert.strictEqual(bedrijf.type, 'vitrine'); assert.deepStrictEqual(bedrijf.ook, ['inhoud']);
  assert.strictEqual(sitetype(scan(pg('/', { artikel: { isArtikel: false, lijst: 0, rss: [O + '/feed/'] } }))).type, 'vitrine', 'RSS alleen zegt niets');
});

test('landing page: één pagina, geen menu, een formulier; een onepager met menu niet', () => {
  assert.strictEqual(sitetype(scan(pg('/', { menuItems: 0, forms: [lead] }), pg('/privacy'))).type, 'landing');
  assert.strictEqual(sitetype(scan(pg('/', { menuItems: 4, forms: [lead] }))).type, 'vitrine');
  assert.strictEqual(sitetype(scan(pg('/', { menuItems: 0 }))).type, 'vitrine');
});

test('portfolio: Adobe Portfolio of "Work" met cv; een aannemer met projecten of cv-ketels niet', () => {
  const nav = (...l) => pg('/', { navLinks: l.map(([text, p]) => ({ text, href: O + p })) });
  assert.strictEqual(sitetype({ ...scan(pg('/')), platform: { naam: 'Adobe Portfolio' } }).type, 'portfolio');
  assert.strictEqual(sitetype(scan(nav(['Work', '/work'], ['CV', '/cv']))).type, 'portfolio');
  assert.strictEqual(sitetype(scan(nav(['Projecten', '/projecten'], ['CV-ketels', '/cv-ketels']))).type, 'vitrine');
});

test('verkopen gaat voor: een webshop met een blog blijft een webshop', () => {
  const st = sitetype(scan(pg('/', { ...knop('Winkelmandje', '/cart/'), diensten: ['WooCommerce'], artikel: { isArtikel: false, lijst: 5, rss: [] } }), artikel(1), artikel(2), artikel(3)));
  assert.strictEqual(st.type, 'webshop'); assert.deepStrictEqual(st.ook, ['inhoud']);
});

test('aanmeldscherm: hint naar de portalkeuring, niet bij een gewone site met een login', () => {
  assert.strictEqual(sitetype(scan(pg('/', { menuItems: 0, forms: [login] }))).aanmeldscherm, true);
  assert.strictEqual(sitetype(scan(pg('/', { forms: [login] }), pg('/a'), pg('/b'), pg('/c'))).aanmeldscherm, false);
  assert.strictEqual(sitetype(scan(pg('/'))).aanmeldscherm, false);
});

test('klantreizen per nieuw type', () => {
  const zoek = { index: 0, id: 'z', cls: '', role: 'search', fields: [{ tag: 'input', type: 'search', name: 'q' }] };
  const blog = scan(pg('/', { forms: [zoek], links: [O + '/a/1'], artikel: { isArtikel: false, lijst: 6, rss: [O + '/feed/'] } }), artikel(1), artikel(2), artikel(3));
  assert.deepStrictEqual(reizen(blog, sitetype(blog)), ['inhoud-artikel', 'inhoud-datum', 'inhoud-zoeken', 'inhoud-rss']);
  const l = scan(pg('/', { menuItems: 0, forms: [lead] })); assert.deepStrictEqual(reizen(l, sitetype(l)), ['landing-knop', 'landing-formulier', 'landing-campagne']);
  const nav = [{ text: 'Work', href: O + '/work' }, { text: 'CV', href: O + '/cv' }];
  const p = scan(pg('/', { navLinks: nav }), pg('/work', { navLinks: nav, links: [O + '/cv', O + '/work/a'] }), pg('/cv'), pg('/work/a'));
  const c = identify(p, sitetype(p)).find((x) => x.reis === 'portfolio-project'); assert.strictEqual(c.data.project, O + '/work/a'); assert.strictEqual(c.geautomatiseerd, true);
  // Een type zonder eigen klantreizen valt terug op de algemene cases.
  assert.deepStrictEqual(reizen(l, { type: 'forum', naam: TYPES.forum.naam, ook: [] }), []);
});

const kies = async (stAuto, ...a) => {
  antwoorden.length = 0; antwoorden.push(...a); vragen.length = 0;
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wk-')), 'testcases-keuze.json'); const log = console.log; console.log = () => {};
  try { const r = await goedkeuren({ origin: O, stAuto, maak: () => [], keuzeFile: file, interactief: true }); return { ...r, file, bewaard: JSON.parse(fs.readFileSync(file, 'utf8')) }; } finally { console.log = log; }
};
const auto = (type, zekerheid, ook = []) => ({ type, naam: TYPES[type].naam, uitleg: '', zekerheid, ook, signalen: [], mogelijk: [] });
const nr = (type, doelgroep = null) => String(KEUZES.findIndex((k) => k.type === type && (!doelgroep || k.doelgroep === doelgroep)) + 1);

test('ander hoofdtype gekozen: een zeker herkende webshop blijft als extra type, met de consumentenregels', async () => {
  const r = await kies(auto('webshop', 'zeker'), nr('offerte'), '', 'ok');
  assert.strictEqual(r.st.type, 'offerte'); assert.deepStrictEqual(r.st.ook, ['webshop']); assert.strictEqual(r.st.doelgroep, 'consumenten');
  assert.strictEqual(verkooptAanConsumenten(r.st), true); assert.deepStrictEqual(ookNamen(r.st), ['Webshop (B2C)']); assert.deepStrictEqual(r.bewaard.ook, ['webshop']);
});

test('foute herkenning verbeterd: een onzeker herkend type blijft niet hangen', async () => {
  assert.deepStrictEqual(voorstelOok(auto('reservatie', 'waarschijnlijk'), 'vitrine'), []);
  const r = await kies(auto('reservatie', 'waarschijnlijk'), nr('vitrine'), '', 'ok'); assert.deepStrictEqual(r.st.ook, []);
});

test('extra types zelf kiezen, weghalen en een foute invoer', async () => {
  let r = await kies(auto('vitrine', 'zeker'), '', `${nr('webshop', 'bedrijven')} ${nr('inhoud')}`, 'ok');
  assert.strictEqual(r.st.type, 'vitrine'); assert.deepStrictEqual(r.st.ook, ['webshop', 'inhoud']); assert.strictEqual(r.st.doelgroep, 'bedrijven'); assert.strictEqual(verkooptAanConsumenten(r.st), false);
  r = await kies(auto('vitrine', 'zeker', ['inhoud']), '', '0', 'ok'); assert.deepStrictEqual(r.st.ook, []); assert.deepStrictEqual(r.bewaard.ook, []);
  r = await kies(auto('vitrine', 'zeker'), '99', '', 'xx', nr('webapp'), nr('landing'), 'ok'); assert.deepStrictEqual(r.st.ook, ['landing']);
});

test('Other vraagt welk soort, en de keuze blijft bewaard voor een herkeuring', async () => {
  const r = await kies(auto('vitrine', 'zeker'), nr('andere'), '2', '', 'ok'); assert.strictEqual(r.st.type, 'forum'); assert.match(TYPES[r.st.type].beperkt, /alleen de algemene controles/);
  const nog = await goedkeuren({ origin: O, stAuto: auto('vitrine', 'zeker', ['inhoud']), maak: () => [], keuzeFile: r.file, interactief: false });
  assert.strictEqual(nog.st.type, 'forum'); assert.deepStrictEqual(nog.st.ook, [], 'niets extra gekozen blijft niets');
});

test('oude keuzebestanden zonder extra types werken zoals vroeger', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wk-')), 'k.json'); fs.writeFileSync(file, JSON.stringify({ sitetype: 'vitrine', sitetypeBevestigd: true }));
  const r = await goedkeuren({ origin: O, stAuto: auto('webshop', 'zeker', ['offerte']), maak: () => [], keuzeFile: file, interactief: false });
  assert.strictEqual(r.st.type, 'vitrine'); assert.deepStrictEqual(r.st.ook, ['offerte']);
});

test('herroepingsknop: alleen bij verkoop aan consumenten, en niet uit een oude scan', () => {
  const wet = { juridisch: [], nummers: [], adres: false, viewport: '', lang: 'nl', velden: [], veldenZonderLabel: [], afbeeldingen: [], afbeeldingenZonderAlt: [], herroeping: false, toestemmingBron: '', cookieBlok: false, privacyTekst: null };
  const maak = (st, herroepKnop) => { const s = { origin: O, pages: [pg('/', { wet: { ...wet, herroepKnop } })], linkChecks: [], cookies: [], sitetype: st }; s.wettelijk = w.analyseer(s); return s; };
  const heeft = (s) => w.bevindingen(s).find((f) => f.key === 'wet|herroepingsknop'); const b2c = { type: 'webshop', ook: [], doelgroep: 'consumenten' };
  assert.strictEqual(heeft(maak(b2c, null)).zekerheid, 'aanwijzing'); assert.ok(heeft(maak({ type: 'vitrine', ook: ['webshop'], doelgroep: 'consumenten' }, null)));
  assert.ok(!heeft(maak(b2c, 'Hier de overeenkomst herroepen'))); assert.ok(!heeft(maak({ ...b2c, doelgroep: 'bedrijven' }, null))); assert.ok(!heeft(maak({ type: 'vitrine', ook: [] }, null)));
  const oud = maak(b2c, null); delete oud.wettelijk.herroepKnop; assert.ok(!heeft(oud));
});

test('melding bij een hoofdtype zonder eigen klantreizen klopt ook met extra types', () => {
  const { beperktTekst } = require('../src/sitetype');
  assert.match(beperktTekst({ type: 'forum', ook: [] }), /alleen de algemene controles\.$/);
  assert.match(beperktTekst({ type: 'forum', ook: ['webshop'] }), /klantreizen van de extra types/);
  assert.match(beperktTekst({ type: 'webapp', ook: [] }), /portalkeuring/); assert.strictEqual(beperktTekst({ type: 'vitrine', ook: [] }), ''); assert.strictEqual(beperktTekst(undefined), '');
});

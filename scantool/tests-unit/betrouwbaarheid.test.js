// Zelftest: bevindingen die alleen kloppen als het sitetype klopt, en geen 100 voor wat niet gemeten werd.
// Aanleiding: de keuring van epic.blue (B2B-site met "Request a demo") werd een "Webshop / Magento". `npm run zelftest`
const test = require('node:test'); const assert = require('node:assert');
const { sitetype, herkenDiensten, typeNaam, verkooptAanConsumenten } = require('../src/sitetype');
const w = require('../src/wettelijk');
const { scoreSite } = require('../src/summary');
const { goedkeuren } = require('../src/goedkeuren');
const fs = require('fs'); const os = require('os'); const path = require('path');

const pg = (x) => ({ status: 200, url: 'https://x.be/', title: '', h1: [], forms: [], ctas: [], kernwoorden: [], diensten: [], ...x });

test('Magento: "image/" is geen spoor van Magento', () => {
  assert.deepStrictEqual(herkenDiensten('https://epic.blue/favicon.png image/png https://epic.blue/assets/image/logo.svg'), []);
  assert.deepStrictEqual(herkenDiensten('https://shop.be/static/version1712/frontend/Magento/luma/nl_BE/mage/cookies.js'), ['Magento']);
  assert.deepStrictEqual(herkenDiensten('https://shop.be/static/frontend/Porto/porto/en_US/Magento_Theme/favicon.ico'), ['Magento']);
  assert.deepStrictEqual(herkenDiensten('https://shop.be/js/mage/cookies.js https://shop.be/skin/frontend/default/x.css'), ['Magento']);
});

test('epic.blue: B2B-site met "Request a demo" is een company website', () => {
  const html = 'https://epic.blue/favicon.ico image/png https://epic.blue/assets/image/hero.jpg https://js-agent.newrelic.com/nr.js';
  const st = sitetype({ pages: [pg({ diensten: herkenDiensten(html), ctas: [{ text: 'Request a demo', href: 'https://epic.blue/#demo' }] }), pg({ url: 'https://epic.blue/contact' })] });
  assert.strictEqual(st.type, 'vitrine'); assert.deepStrictEqual(st.mogelijk, []);
});

test('alleen een winkelscript in de broncode: mogelijk webshop, geen webshop', () => {
  const st = sitetype({ pages: [pg({ diensten: ['WooCommerce'] })] });
  assert.strictEqual(st.type, 'vitrine');
  assert.strictEqual(st.mogelijk.length, 1); assert.strictEqual(st.mogelijk[0].type, 'webshop');
  // Met een mandje is het wel een webshop.
  const st2 = sitetype({ pages: [pg({ diensten: ['WooCommerce'], ctas: [{ text: 'Winkelmandje', href: 'https://x.be/cart/' }] })] });
  assert.strictEqual(st2.type, 'webshop'); assert.deepStrictEqual(st2.mogelijk, []);
});

test('betaaldienst alleen maakt geen webshop', () => {
  const st = sitetype({ pages: [pg({ diensten: ['Mollie'], ctas: [{ text: 'Vraag een offerte', href: 'https://x.be/offerte' }] })] });
  assert.strictEqual(st.type, 'offerte');
});

// Wettelijke regels per sitetype en doelgroep.
const pagina = (url, wet = {}) => ({ url, status: 200, hasTel: false, hasMail: false, forms: [], navLinks: [], derden: [], wet: { juridisch: [], nummers: [], adres: false, viewport: 'width=device-width,initial-scale=1', lang: 'nl', velden: [], veldenZonderLabel: [], afbeeldingen: [], afbeeldingenZonderAlt: [], herroeping: false, toestemmingBron: '', cookieBlok: false, privacyTekst: null, ...wet } });
const scanVan = (st) => { const s = { origin: 'https://zaak.be', pages: [pagina('https://zaak.be/')], linkChecks: [], cookies: [], sitetype: st }; s.wettelijk = w.analyseer(s); return s; };
const verkoop = (s) => w.bevindingen(s).map((f) => f.key).filter((k) => /verkoopvoorwaarden|herroeping/.test(k)).sort();

test('webshopregels alleen voor een webshop die aan consumenten verkoopt', () => {
  assert.deepStrictEqual(verkoop(scanVan({ type: 'webshop', ook: [] })), ['wet|herroeping', 'wet|herroepingsknop', 'wet|verkoopvoorwaarden']);
  assert.deepStrictEqual(verkoop(scanVan({ type: 'webshop', ook: [], doelgroep: 'consumenten' })), ['wet|herroeping', 'wet|herroepingsknop', 'wet|verkoopvoorwaarden']);
  assert.deepStrictEqual(verkoop(scanVan({ type: 'webshop', ook: [], doelgroep: 'bedrijven' })), []);
  assert.deepStrictEqual(verkoop(scanVan({ type: 'vitrine', ook: [] })), []);
  assert.strictEqual(verkooptAanConsumenten({ type: 'offerte', ook: ['webshop'] }), true);
  assert.strictEqual(typeNaam({ type: 'webshop', naam: 'Webshop', doelgroep: 'bedrijven' }), 'Webshop (B2B)');
  // In het overzicht staan de verkoopregels bij een B2B-webshop als "niet van toepassing".
  const s = scanVan({ type: 'webshop', ook: [], doelgroep: 'bedrijven' });
  const o = w.overzicht(s, w.bevindingen(s));
  assert.strictEqual(o.onderdelen.find((x) => x.id === 'verkoop').toestand, 'n.v.t.');
});

test('privacymelding noemt geen bestellingen als er geen webshop is', () => {
  const f = w.bevindingen(scanVan({ type: 'vitrine', ook: [] })).find((x) => x.key === 'wet|privacyverklaring');
  assert.ok(f); assert.doesNotMatch(f.klant, /bestelling/);
});

// Veiligheid: geen 100 voor wat niet of maar deels gecontroleerd werd.
const header = (k) => ({ key: `header|${k}`, prioriteit: 'te beoordelen', categorie: 'Beveiliging' });
test('veilige versie: onderdelen zonder meldingen zijn "beperkt gecontroleerd", zonder score', () => {
  const dekking = { software: 'beperkt', lekken: 'beperkt', inloggen: 'beperkt', email: 'volledig', browser: 'volledig' };
  const sc = scoreSite([header('x-frame-options'), header('referrer-policy')], [], [], null, dekking);
  const subs = sc.per.veiligheid.subs;
  for (const id of ['software', 'lekken', 'inloggen']) { assert.strictEqual(subs[id].score, null); assert.strictEqual(subs[id].licht.t, 'beperkt gecontroleerd'); }
  assert.strictEqual(subs.email.score, 100); assert.strictEqual(subs.email.licht.t, 'geen aanwijzingen');
  assert.ok(subs.browser.score < 100);
  assert.strictEqual(sc.per.veiligheid.score, subs.browser.score);
});

test('een melding in een beperkt gecontroleerd onderdeel telt wel mee', () => {
  const dekking = { software: 'beperkt', lekken: 'beperkt', inloggen: 'beperkt', email: 'volledig', browser: 'volledig' };
  const sc = scoreSite([{ key: 'sec|jquery-oud', prioriteit: 'hoog', categorie: 'Beveiliging' }], [], [], null, dekking);
  assert.ok(sc.per.veiligheid.subs.software.score < 100); assert.strictEqual(sc.per.veiligheid.score, sc.per.veiligheid.subs.software.score);
});

test('niets gemeten: Veiligheid "niet gemeten" en telt niet mee in het totaal', () => {
  const dekking = { software: 'niet', lekken: 'niet', inloggen: 'niet', email: 'niet', browser: 'niet' };
  const sc = scoreSite([], [], [], null, dekking);
  assert.strictEqual(sc.per.veiligheid.score, null); assert.strictEqual(sc.total, 100);
});

test('oude scan zonder dekking: alles telt zoals vroeger', () => {
  const sc = scoreSite([], [], [], null);
  assert.strictEqual(sc.per.veiligheid.score, 100); assert.strictEqual(sc.per.veiligheid.subs.software.licht.t, 'geen aanwijzingen');
});

test('goedkeuren: een bewaarde keuze (B2B-webshop, bevestigd) wordt opnieuw gebruikt', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wk-')); const file = path.join(dir, 'testcases-keuze.json');
  fs.writeFileSync(file, JSON.stringify({ sitetype: 'webshop', doelgroep: 'bedrijven', sitetypeBevestigd: true, aan: [], uit: [], eigen: [] }));
  const stAuto = sitetype({ pages: [pg({})] });
  const r = await goedkeuren({ origin: 'https://x.be', stAuto, maak: () => [], keuzeFile: file, interactief: false });
  assert.strictEqual(r.st.type, 'webshop'); assert.strictEqual(r.st.doelgroep, 'bedrijven'); assert.strictEqual(r.st.bevestigd, true);
  assert.strictEqual(verkooptAanConsumenten(r.st), false);
  const bewaard = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.strictEqual(bewaard.doelgroep, 'bedrijven'); assert.strictEqual(bewaard.sitetypeBevestigd, true);
});

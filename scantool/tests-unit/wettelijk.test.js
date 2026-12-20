// Zelftest van het blok Privacy en wettelijk. `npm run zelftest`
const test = require('node:test'); const assert = require('node:assert');
const w = require('../src/wettelijk');

test('ondernemingsnummer: controlegetal modulo 97', () => {
  assert.strictEqual(w.geldigOndernemingsnummer('BE 0123.456.749'), true);
  assert.strictEqual(w.geldigOndernemingsnummer('0123456749'), true);
  assert.strictEqual(w.geldigOndernemingsnummer('0123.456.748'), false);
  assert.strictEqual(w.geldigOndernemingsnummer('0475 30 41 69'), false); // gsm-nummer
  assert.strictEqual(w.opmaakNummer('BE0123456749'), '0123.456.749');
});

test('diensten van derden herkennen, met Google Consent Mode', () => {
  assert.deepStrictEqual(w.herkenDienst('https://www.googletagmanager.com/gtag/js?id=G-1'), { id: 'ga', meet: false });
  const m = w.herkenDienst('https://region1.google-analytics.com/g/collect?v=2&tid=G-1&gcs=G100');
  assert.strictEqual(m.id, 'ga'); assert.strictEqual(m.meet, true); assert.deepStrictEqual(m.consentMode, { advertentie: false, statistiek: false });
  assert.strictEqual(w.herkenDienst('https://www.facebook.com/tr?id=1&ev=PageView').id, 'meta');
  assert.strictEqual(w.herkenDienst('https://www.youtube.com/embed/abc').id, 'youtube');
  assert.strictEqual(w.herkenDienst('https://www.youtube-nocookie.com/embed/abc'), null);
  assert.strictEqual(w.herkenDienst('https://cdn.example.com/app.js'), null);
});

const pagina = (url, wet, extra = {}) => ({ url, status: 200, hasTel: false, hasMail: false, forms: [], navLinks: [], derden: [], wet: { juridisch: [], nummers: [], adres: false, viewport: 'width=device-width,initial-scale=1', lang: 'nl', velden: [], veldenZonderLabel: [], afbeeldingen: [], afbeeldingenZonderAlt: [], herroeping: false, toestemmingBron: '', cookieBlok: false, privacyTekst: null, ...wet }, ...extra });
const scanVan = (pages, cookies = [], sitetype = null) => { const s = { origin: 'https://zaak.be', pages, linkChecks: [], cookies, sitetype }; s.wettelijk = w.analyseer(s); return s; };
const sleutels = (s) => w.bevindingen(s).map((f) => f.key).sort();

test('site die volgt zonder toestemming en verplichte info mist', () => {
  const s = scanVan([pagina('https://zaak.be/', { viewport: 'width=device-width, maximum-scale=1, user-scalable=no' },
    { derden: [{ id: 'ga', meet: true, consentMode: null }], forms: [{ fields: [{ type: 'email', name: 'email' }] }] })], [{ name: '_ga', domain: '.zaak.be' }]);
  assert.deepStrictEqual(sleutels(s), ['wet|identiteit', 'wet|ondernemingsnummer', 'wet|privacyverklaring', 'wet|toegankelijkheid', 'wet|volgen-zonder-toestemming']);
  assert.strictEqual(w.bevindingen(s).find((f) => f.key === 'wet|privacyverklaring').prioriteit, 'middel');
});

test('site in orde: banner houdt statistieken tegen, nummer en privacy aanwezig', () => {
  const s = scanVan([pagina('https://zaak.be/', { adres: true, nummers: [{ nr: '0123.456.749', voor: 'Ondernemingsnummer: ' }], toestemmingBron: 'https://consent.cookiebot.com/uc.js',
    juridisch: [{ text: 'Privacybeleid', href: 'https://zaak.be/privacy' }] }, { hasMail: true, derden: [{ id: 'ga', meet: false }] }),
  pagina('https://zaak.be/privacy', { privacyTekst: 'wij gebruiken google analytics na toestemming' })]);
  assert.deepStrictEqual(sleutels(s), []);
  assert.strictEqual(s.wettelijk.toestemming, 'Cookiebot');
  assert.strictEqual(s.wettelijk.ondernemingsnummer.nr, '0123.456.749');
});

test('Consent Mode met alles geweigerd en zonder cookie telt niet als volgen', () => {
  const s = scanVan([pagina('https://zaak.be/', {}, { derden: [{ id: 'ga', meet: true, consentMode: { advertentie: false, statistiek: false } }] })]);
  assert.ok(!sleutels(s).includes('wet|volgen-zonder-toestemming'));
});

test('telefoonnummer zonder context is geen ondernemingsnummer; fout nummer wordt gemeld', () => {
  const s = scanVan([pagina('https://zaak.be/', { nummers: [{ nr: '0123456749', voor: 'Bel ons: ' }] })]);
  assert.strictEqual(s.wettelijk.ondernemingsnummer, null);
  const s2 = scanVan([pagina('https://zaak.be/', { nummers: [{ nr: 'BE 0123.456.748', voor: '' }] })]);
  assert.match(w.bevindingen(s2).find((f) => f.key === 'wet|ondernemingsnummer').klant, /klopt niet/);
});

test('webshop: verkoopvoorwaarden en herroepingsrecht, alleen voor webshops', () => {
  const p = () => [pagina('https://zaak.be/', {})];
  assert.ok(sleutels(scanVan(p(), [], { type: 'webshop' })).includes('wet|herroeping'));
  assert.ok(sleutels(scanVan(p(), [], { type: 'webshop' })).includes('wet|verkoopvoorwaarden'));
  assert.ok(!sleutels(scanVan(p(), [], { type: 'offerte', ook: [] })).includes('wet|verkoopvoorwaarden'));
});

test('overzicht voor het rapport', () => {
  const s = scanVan([pagina('https://zaak.be/', {})]);
  const ov = w.overzicht(s, w.bevindingen(s));
  assert.strictEqual(ov.onderdelen.find((x) => x.id === 'verkoop').toestand, 'n.v.t.');
  assert.strictEqual(ov.onderdelen.find((x) => x.id === 'identiteit').toestand, 'actie nodig');
});

test('script dat niet laadde: niet te beoordelen, geen bevinding', () => {
  const s = scanVan([pagina('https://zaak.be/', {}, { derden: [{ id: 'ga', meet: false }], derdenFout: ['ga'] })]);
  assert.strictEqual(s.wettelijk.diensten[0].onzeker, true);
  assert.ok(!sleutels(s).includes('wet|volgen-zonder-toestemming'));
  assert.strictEqual(w.overzicht(s, w.bevindingen(s)).rijen[0].nvt, true);
});

test('cookies van herkomstmeting en Jetpack vóór toestemming tellen als volgen', () => {
  const s = scanVan([pagina('https://zaak.be/', {})], [{ name: 'sbjs_first' }, { name: 'tk_ai' }]);
  const f = w.bevindingen(s).find((x) => x.key === 'wet|volgen-zonder-toestemming');
  assert.match(f.klant, /WooCommerce-herkomstmeting/); assert.match(f.klant, /Automattic/);
});

test('juridische links worden herkend voor de crawlvolgorde', () => {
  assert.ok(w.isJuridischeLink('Verkoopsvoorwaarden', 'https://zaak.be/algemene-verkoopsvoorwaarden/'));
  assert.ok(w.isJuridischeLink('', 'https://zaak.be/privacy-policy/'));
  assert.ok(!w.isJuridischeLink('Over ons', 'https://zaak.be/over-ons/'));
  assert.ok(!w.isJuridischeLink('www.partner.be', 'https://zaak.be/privacy-policy/www.partner.be'));
});

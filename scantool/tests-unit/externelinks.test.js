// Zelftest: links naar andere websites die niet meer naar de bedoelde site leiden.
// Aanleiding: op drvaneynde.be leidde de link naar de website van de diëtist naar een pornosite (overgenomen domein). `npm run zelftest`
const test = require('node:test'); const assert = require('node:assert');
const { beoordeel, kiesDoelen, hoofddomein } = require('../src/externelinks');

const b = (x) => beoordeel({ doel: 'http://www.dietist-voorbeeld.be/', eindUrl: 'https://www.dietist-voorbeeld.be/', status: 200, ...x });

test('gewone site van de diëtist is in orde', () => {
  assert.strictEqual(b({ titel: 'Diëtist Jan | Voedingsadvies in Humbeek', tekst: 'Gezonde voeding en advies bij seksuele gezondheid en zwangerschap. Bel 02 xxx xx xx.' }).oordeel, 'ok');
});

test('overgenomen domein met porno wordt herkend', () => {
  const r = b({ titel: 'Free Porn Videos - HD', tekst: 'Watch now' });
  assert.strictEqual(r.oordeel, 'ongepast'); assert.strictEqual(r.soort, 'volwassenen');
});

test('drvaneynde.be (20 Dec): leeftijdspoort van een overgenomen domein', () => {
  const r = b({ titel: '18+ Access', tekst: '18+ VERIFIED ACCESS\nExclusive Content Access\nTap below to continue.\nCONTINUE\nTAP TO ENTER\nAGE-RESTRICTED CONTENT\nLoading' });
  assert.strictEqual(r.oordeel, 'ongepast'); assert.strictEqual(r.soort, 'volwassenen');
});

test('wijnhandel met leeftijdsvraag is geen pornosite', () => {
  assert.strictEqual(b({ titel: 'Wijnhandel De Kelder', tekst: 'Alcohol verkopen we alleen aan 18+. Bent u 18 jaar of ouder? Ja / Nee' }).oordeel, 'ok');
});

test('RTA-label alleen volstaat', () => {
  assert.strictEqual(b({ meta: 'RTA-5042-1996-1400-1577-RTA' }).oordeel, 'ongepast');
});

test('één zwak woord is niet genoeg, twee wel', () => {
  assert.strictEqual(b({ tekst: 'Onze escort-service voor senioren bij uitstappen' }).oordeel, 'ok');
  assert.strictEqual(b({ tekst: 'Hot escorts and nude pics' }).oordeel, 'ongepast');
});

test('"xxx" in de tekst telt niet, in de titel wel', () => {
  assert.strictEqual(b({ tekst: 'Rekeningnummer BE68 xxx' }).oordeel, 'ok');
  assert.strictEqual(b({ titel: 'XXX movies' }).oordeel, 'ongepast');
});

test('Indonesische gokspam (vaak op overgenomen domeinen)', () => {
  const r = b({ titel: 'SLOT GACOR Hari Ini Gampang Maxwin', eindUrl: 'https://www.dietist-voorbeeld.be/' });
  assert.strictEqual(r.oordeel, 'ongepast'); assert.strictEqual(r.soort, 'gokken');
});

test('geparkeerd of te koop', () => {
  assert.strictEqual(b({ tekst: 'This domain may be for sale. Inquire now.' }).oordeel, 'geparkeerd');
  assert.strictEqual(b({ eindUrl: 'https://www.sedo.com/search/details/?domain=dietist-voorbeeld.be' }).oordeel, 'geparkeerd');
  assert.strictEqual(b({ tekst: 'Deze domeinnaam is te koop' }).oordeel, 'geparkeerd');
});

test('omleiding naar een ander domein is een aanwijzing, www en https niet', () => {
  assert.strictEqual(b({ eindUrl: 'https://dietist-voorbeeld.be/home' }).oordeel, 'ok');
  assert.strictEqual(b({ eindUrl: 'https://www.voedingspraktijk.be/' }).oordeel, 'ander-domein');
});

test('onbereikbaar en foutcodes', () => {
  assert.strictEqual(b({ status: 0 }).oordeel, 'onbereikbaar');
  assert.strictEqual(b({ status: 404 }).oordeel, 'onbereikbaar');
});

test('hoofddomein', () => {
  assert.strictEqual(hoofddomein('www.drvaneynde.be'), 'drvaneynde.be');
  assert.strictEqual(hoofddomein('shop.voorbeeld.co.uk'), 'voorbeeld.co.uk');
});

test('kiesDoelen: per domein één link, eigen site en grote platformen overgeslagen', () => {
  const refs = new Map([
    ['https://www.drvaneynde.be/nl/contact/', [{ from: 'https://www.drvaneynde.be/', text: 'Contact' }]],
    ['http://www.jamesdoeringdietist.be/', [{ from: 'https://www.drvaneynde.be/nl/dietist/', text: 'www.jamesdoeringdietist.be' }]],
    ['http://jamesdoeringdietist.be/over', [{ from: 'https://www.drvaneynde.be/nl/dietist/', text: 'over' }]],
    ['https://www.facebook.com/praktijk', [{ from: 'https://www.drvaneynde.be/', text: 'Facebook' }]],
    ['mailto:info@x.be', [{ from: 'https://www.drvaneynde.be/', text: 'mail' }]],
  ]);
  const { doelen } = kiesDoelen(refs, 'www.drvaneynde.be');
  assert.deepStrictEqual(doelen.map((d) => d.doel), ['http://www.jamesdoeringdietist.be/']);
  assert.strictEqual(doelen[0].andere, 1);
});

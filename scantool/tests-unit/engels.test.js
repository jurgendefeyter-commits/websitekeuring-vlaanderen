// Zelftest van de Engelse rapporten: elke rapporttekst in de code heeft een vertaling, en de vertaalfuncties doen wat ze moeten.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const acorn = require('acorn');
const taal = require('../src/taal'); const E = require('../src/engels');
const SRC = path.join(__dirname, '../src');

// Alle teksten met L`...` (of T`...` in summary.js) in de broncode, als sleutel: de vaste stukken met {} ertussen.
function sleutels() {
  const uit = [];
  const loop = (n, bestand) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'TaggedTemplateExpression' && n.tag.type === 'Identifier' && ['L', 'T'].includes(n.tag.name)) uit.push({ bestand, sleutel: n.quasi.quasis.map((q) => q.value.cooked).join('{}'), waarden: n.quasi.expressions.length });
    for (const k of Object.keys(n)) { const v = n[k]; if (Array.isArray(v)) v.forEach((x) => loop(x, bestand)); else if (v && typeof v.type === 'string') loop(v, bestand); }
  };
  for (const f of fs.readdirSync(SRC).filter((x) => x.endsWith('.js'))) loop(acorn.parse(fs.readFileSync(path.join(SRC, f), 'utf8'), { ecmaVersion: 'latest' }), f);
  return uit;
}

test('Engels: elke rapporttekst in de code heeft een vertaling', () => {
  const alle = sleutels(); assert.ok(alle.length > 500, `${alle.length} teksten gevonden`);
  const zonder = alle.filter((x) => !Object.prototype.hasOwnProperty.call(E.S, x.sleutel)).map((x) => `${x.bestand}: ${x.sleutel}`);
  assert.deepStrictEqual(zonder, [], 'teksten zonder vertaling in src/engels.js');
  // Een vertaling verwijst niet naar een waarde die er niet is.
  for (const x of alle) for (const m of E.S[x.sleutel].matchAll(/\{(\d+)/g)) assert.ok(Number(m[1]) < x.waarden, `${x.bestand}: "${x.sleutel}" → "${E.S[x.sleutel]}"`);
});

test('Engels: zinnen, meervoud, woorden uit de scan en bewaarde meldingen', async () => {
  const n = 3; const scherm = 'Alarmen';
  assert.strictEqual(taal.L`${n} schermen`, '3 schermen', 'zonder taalkeuze blijft de tekst Nederlands');
  await taal.inTaal('en', async () => {
    assert.strictEqual(taal.huidig(), 'en');
    assert.strictEqual(taal.L`${n} schermen`, '3 screens'); assert.strictEqual(taal.L`${1} schermen`, '1 screen');
    assert.strictEqual(taal.L`Het netwerk van de browser viel weg op het scherm ${scherm}.`, "The browser's network dropped on the screen Alarmen.", 'een naam uit de portal blijft zoals hij is');
    assert.strictEqual(taal.W('niet bereikbaar'), 'not reachable'); assert.strictEqual(taal.W('Alarmen'), 'Alarmen');
    assert.strictEqual(taal.W('Gebruikers › tabblad Geblokkeerd'), 'Gebruikers › tab Geblokkeerd');
    assert.strictEqual(taal.L`Niet volledig: ${'geen antwoord'}.`, 'Not complete: no answer.', 'een woord uit de scan wordt in de zin mee vertaald');
    assert.strictEqual(taal.G('0,5'), '0.5');
    assert.strictEqual(taal.V('Jetty 9.4 krijgt geen standaard beveiligingsupdates meer'), 'Jetty 9.4 no longer gets standard security updates');
    assert.strictEqual(taal.V('server: Jetty(9.4.52) (op API-adressen, anders dan op de homepagina). Versie-info verbergen.'), 'server: Jetty(9.4.52) (on API addresses, different from the home page). Hide version information.');
    assert.strictEqual(taal.L`Een tekst die nog niet vertaald is: ${n}`, 'Een tekst die nog niet vertaald is: 3', 'zonder vertaling blijft de Nederlandse tekst staan');
    assert.ok(taal.gemist().includes('Een tekst die nog niet vertaald is: {}'), 'en de keurder krijgt het te horen');
  });
  assert.strictEqual(taal.huidig(), 'nl', 'na het Engelse rapport staat de taal weer op Nederlands');
  assert.strictEqual(taal.W('niet bereikbaar'), 'niet bereikbaar'); assert.strictEqual(taal.G('0,5'), '0,5');
});

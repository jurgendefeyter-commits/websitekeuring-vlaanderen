// Zelftest: de scan loopt even zacht vanaf de opdrachtregel als vanuit het menu, tenzij de keurder zelf iets opgeeft.
const test = require('node:test'); const assert = require('node:assert');
const { cliOpties, scanOpties } = require('../src/keuring');

const url = 'https://www.voorbeeld.be';
const scan = (...args) => { const { maxPages, delayMs, sectionCap, external, maxLinkChecks } = scanOpties(cliOpties([url, ...args])); return [maxPages, delayMs, sectionCap, external, maxLinkChecks]; };

test('opdrachtregel zonder opties: de veilige versie is traag en klein, zoals in LEESMIJ en het menu', () => {
  assert.deepStrictEqual(scan(), [50, 1000, 10, false, 100]);
  assert.deepStrictEqual(scan('--geen-vragen'), [50, 1000, 10, false, 100]);
  assert.deepStrictEqual(scanOpties({}), scanOpties({ veilig: true }), 'het menu met standaardinstellingen geeft niets mee');
});

test('uitgebreide versie: de ruimere instellingen', () => {
  assert.deepStrictEqual(scan('--uitgebreid', '--extern'), [100, 300, 25, true, null]);
});

test('zelf opgegeven waarden gelden; iets anders dan een getal valt terug op de standaard', () => {
  assert.deepStrictEqual(scan('--max-paginas', '20', '--vertraging', '1500', '--per-sectie', '5').slice(0, 3), [20, 1500, 5]);
  assert.strictEqual(scan('--vertraging', '0')[1], 0, 'nul is een keuze, bv. voor de testsite');
  assert.deepStrictEqual(scan('--vertraging', 'traag', '--max-paginas').slice(0, 3), [50, 1000, 10]);
});

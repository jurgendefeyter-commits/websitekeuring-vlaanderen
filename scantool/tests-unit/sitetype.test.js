const test = require('node:test'); const assert = require('node:assert');
const { sitetype, herkenDiensten } = require('../src/sitetype');

const pg = (x) => ({ status: 200, url: 'https://x.be/', title: '', h1: [], forms: [], ctas: [], kernwoorden: [], diensten: [], ...x });
test('webshop: WooCommerce met productformulier', () => {
  const st = sitetype({ pages: [pg({ diensten: ['WooCommerce'], bodyClass: 'woocommerce', kernwoorden: ['afhalen'] }), pg({ url: 'https://x.be/product/a/', forms: [{ cls: 'cart', fields: [{ name: 'quantity', type: 'number' }] }] })] });
  assert.strictEqual(st.type, 'webshop'); assert.strictEqual(st.afhaling, true); assert.strictEqual(st.zekerheid, 'zeker');
});
test('reservatie: knop en datumveld', () => {
  const st = sitetype({ pages: [pg({ ctas: [{ text: 'Reserveer een tafel', href: 'https://x.be/reserveren/' }] }), pg({ forms: [{ fields: [{ name: 'datum', type: 'date' }, { name: 'naam', type: 'text' }] }] })] });
  assert.strictEqual(st.type, 'reservatie');
});
test('offerte: offertepagina met formulier', () => {
  const st = sitetype({ pages: [pg({ url: 'https://x.be/offerte/', title: 'Offerte aanvragen', forms: [{ fields: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] }] })] });
  assert.strictEqual(st.type, 'offerte');
});
test('vitrine als niets anders', () => { assert.strictEqual(sitetype({ pages: [pg({})] }).type, 'vitrine'); });
test('diensten herkennen', () => { assert.deepStrictEqual(herkenDiensten('https://widget.zenchef.com/x /wp-content/plugins/woocommerce/'), ['WooCommerce', 'Zenchef']); });

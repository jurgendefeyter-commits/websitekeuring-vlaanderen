// Zelftest van de harde grens: nooit bestellen, betalen of versturen. `npm run zelftest`
const test = require('node:test'); const assert = require('node:assert');
const { magVerzoek, magKlikken } = require('../src/veiligheid');

const ok = (r, o) => assert.strictEqual(magVerzoek(r, o).ok, true, JSON.stringify(r));
const nee = (r, o) => assert.strictEqual(magVerzoek(r, o).ok, false, JSON.stringify(r));

test('gewone pagina\'s lezen mag', () => { ok({ method: 'GET', url: 'https://shop.be/product/x/' }); ok({ method: 'GET', url: 'https://shop.be/afrekenen/' }); });
test('zonder mandje-toelating: elke POST geblokkeerd', () => {
  nee({ method: 'POST', url: 'https://shop.be/product/x/', postData: 'add-to-cart=12' });
  nee({ method: 'POST', url: 'https://site.be/contact', postData: 'naam=a' });
  nee({ method: 'GET', url: 'https://shop.be/?add-to-cart=12' });
});
test('met mandje-toelating: alleen in het mandje leggen', () => {
  const m = { mandje: true };
  ok({ method: 'POST', url: 'https://shop.be/product/x/', postData: 'quantity=1&add-to-cart=12' }, m);
  ok({ method: 'POST', url: 'https://shop.be/?wc-ajax=add_to_cart', postData: 'product_id=12' }, m);
  ok({ method: 'POST', url: 'https://shop.be/wp-json/wc/store/v1/cart/add-item', postData: '{"id":12}' }, m);
  ok({ method: 'POST', url: 'https://x.myshopify.com/cart/add.js', postData: 'id=1' }, m);
  nee({ method: 'POST', url: 'https://shop.be/afrekenen/', postData: 'billing_first_name=a&payment_method=bacs' }, m);
  nee({ method: 'POST', url: 'https://shop.be/?wc-ajax=checkout', postData: '' }, m);
  nee({ method: 'POST', url: 'https://shop.be/wp-json/wc/store/v1/checkout', postData: '{}' }, m);
  nee({ method: 'POST', url: 'https://site.be/contact', postData: 'naam=a' }, m);
  nee({ method: 'POST', url: 'https://shop.be/?wc-ajax=add_to_cart', postData: 'payment_method=x' }, m);
});
test('conceptbestellingen en betaaldiensten altijd geblokkeerd, ook als GET', () => {
  nee({ method: 'GET', url: 'https://shop.be/wp-json/wc/store/v1/checkout' }, { mandje: true });
  nee({ method: 'GET', url: 'https://www.mollie.com/checkout/abc' }, { mandje: true });
  nee({ method: 'GET', url: 'https://js.stripe.com/v3/' });
});
test('knoppen die bestellen, betalen of versturen worden nooit aangeklikt', () => {
  for (const t of ['Bestelling plaatsen', 'Nu betalen', 'Verzenden', 'Verstuur', 'Offerte aanvragen versturen', 'Reservering bevestigen', 'Place order', 'Submit']) assert.strictEqual(magKlikken(t, { mandje: true }), false, t);
  assert.strictEqual(magKlikken('In winkelmandje', { mandje: true }), true);
  assert.strictEqual(magKlikken('Add to cart', { mandje: true }), true);
  assert.strictEqual(magKlikken('In winkelmandje'), true); // gewone knop zonder verbod; het verzoek zelf blijft geblokkeerd
});

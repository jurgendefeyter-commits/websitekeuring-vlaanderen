// Harde grens voor alle tests in de browser: nooit iets echt bestellen, betalen of versturen.
// - Gewone verzoeken (GET/HEAD) mogen, behalve verzoeken die een bestelling of conceptbestelling aanmaken.
// - Alle andere verzoeken (POST, PUT ...) worden geblokkeerd. Enige uitzondering: een klantreis die een
//   product in het winkelmandje mag leggen (mandje: true) mag dat ene verzoek doen. Een mandje is geen
//   bestelling: er wordt niets betaald, niets verzonden en de eigenaar krijgt niets binnen.
// - Knoppen die een bestelling plaatsen, betalen of een formulier versturen worden nooit aangeklikt.

// Verzoeken die altijd geblokkeerd worden, ook als GET.
const NOOIT = [
  /\/wc\/store(\/v\d)?\/checkout/i, // WooCommerce-blokken: maakt een (concept)bestelling aan
  /[?&]wc-ajax=(checkout|complete_order|ppc-|wc_stripe|wc_mollie)/i,
  /[?&](place_order|pay_for_order)=/i,
  /\/checkout\/(order-pay|order-received)\//i,
  /\/(cart|checkouts?)\/(submit|complete|process)/i,
];
// Betaaldiensten: de test gaat daar nooit naartoe.
const BETAALDIENST = /(^|\.)(mollie\.com|stripe\.com|paypal\.com|adyen\.com|buckaroo\.nl|multisafepay\.com|payconiq\.(be|com)|bancontact\.(be|com)|worldline\.com|ogone\.com|sumup\.com|klarna\.com|ingenico\.com)$/i;

// Wat een klantreis met mandje: true wel mag versturen.
const MANDJE = [
  /[?&]wc-ajax=(add_to_cart|get_refreshed_fragments|get_cart_totals|remove_from_cart)\b/i,
  /\/wc\/store(\/v\d)?\/cart(\/(add-item|update-item|remove-item|items))?\b/i,
  /\/cart\/(add|change|update)(\.js)?\b/i, // Shopify
  /[?&]add-to-cart=\d+/i,
];
const MANDJE_BODY = /(^|&)add-to-cart=\d+|"add-item"|\/cart\/add-item/i;
const VERDACHTE_BODY = /checkout|place_order|payment_method|billing_|betaal/i;

function magVerzoek({ method, url, postData = '' }, { mandje = false } = {}) {
  let host = '';
  try { host = new URL(url).hostname; } catch { return { ok: false, reden: 'ongeldig adres' }; }
  if (BETAALDIENST.test(host)) return { ok: false, reden: 'betaaldienst' };
  if (NOOIT.some((re) => re.test(url))) return { ok: false, reden: 'maakt een bestelling aan' };
  const m = String(method || 'GET').toUpperCase();
  if (m === 'GET' || m === 'HEAD') {
    if (/[?&]add-to-cart=/i.test(url) && !mandje) return { ok: false, reden: 'legt iets in het mandje' };
    return { ok: true };
  }
  if (!mandje) return { ok: false, reden: `${m} geblokkeerd (er wordt nooit iets verstuurd)` };
  const body = String(postData || '');
  if (VERDACHTE_BODY.test(body)) return { ok: false, reden: 'lijkt op afrekenen' };
  if (MANDJE.some((re) => re.test(url)) || MANDJE_BODY.test(body)) return { ok: true, mandje: true };
  return { ok: false, reden: `${m} geblokkeerd (alleen in het mandje leggen is toegestaan)` };
}

// Knoppen die de test nooit aanklikt.
const VERBODEN_KNOP = /bestelling plaatsen|plaats (uw |je )?bestelling|place order|bestellen en betalen|nu betalen|betalen|betaal|pay now|\bpay\b|bevestig|confirm|verzend|verstuur|versturen|indienen|\bsubmit\b|send|aanvraag (versturen|indienen)|reservering bevestigen|reserveer nu|boek nu|inschrijven|abonneren|subscribe/i;
const MANDJE_KNOP = /winkelmand|winkelwagen|mandje|add to cart|in (de |het |mijn )?(winkel)?mand|toevoegen/i;

function magKlikken(tekst, { mandje = false } = {}) {
  const t = String(tekst || '').trim();
  if (mandje && MANDJE_KNOP.test(t) && !/afrekenen|betal|bestelling plaatsen/i.test(t)) return true;
  return !VERBODEN_KNOP.test(t);
}

module.exports = { magVerzoek, magKlikken, BETAALDIENST };

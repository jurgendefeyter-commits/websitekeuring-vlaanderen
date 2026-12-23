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

// Portalkeuring (na aanmelding): alleen lezen. Een webapp leest soms ook met POST (zoeken, sessie verlengen, live verbinding
// opzetten); alleen die herkenbare leesverzoeken mogen. PUT, PATCH en DELETE nooit, en afmelden ook niet.
const PORTAAL_LEES = /\/(search|query|find|filter|list|count|token|refresh|refresh-?token|keep-?alive|heartbeat|ping|negotiate|xhr|xhr_streaming|xhr_send)\/?$/i;
const PORTAAL_NOOIT = /(log-?out|sign-?out|log-?off|afmelden|uitloggen|password|wachtwoord|api-?keys?|emergenc|broadcast|notif|alert\/send|revoke|delete|remove|create)/i;
function magVerzoekPortaal({ method, url, postData = '' }) {
  let u; try { u = new URL(url); } catch { return { ok: false, reden: 'ongeldig adres' }; }
  if (BETAALDIENST.test(u.hostname)) return { ok: false, reden: 'betaaldienst' };
  const m = String(method || 'GET').toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(m)) return /\/(log-?out|sign-?out|log-?off|afmelden|uitloggen)(\/|$)/i.test(u.pathname) ? { ok: false, reden: 'afmelden' } : { ok: true };
  if (m !== 'POST') return { ok: false, reden: `${m} wijzigt gegevens` };
  if (/\/graphql\/?$/i.test(u.pathname)) { // GraphQL: alleen vragen, geen wijzigingen of onbekende opgeslagen opdrachten
    try { const l = [].concat(JSON.parse(postData)); return l.length && l.every((q) => typeof q.query === 'string' && !/\b(mutation|subscription)\b/i.test(q.query)) ? { ok: true } : { ok: false, reden: 'GraphQL-wijziging of onbekend' }; } catch { return { ok: false, reden: 'GraphQL onleesbaar' }; }
  }
  if (PORTAAL_LEES.test(u.pathname) && !PORTAAL_NOOIT.test(u.pathname)) return { ok: true };
  return { ok: false, reden: 'POST kan iets wijzigen' };
}
// Afmelden op het einde van een portalkeuring (alleen als de keurder de actieve controles aanzette): naast lezen mag dan ook
// het verzoek dat de eigen sessie beëindigt. Al de rest blijft geblokkeerd.
const AFMELD_PAD = /((log-?out|sign-?out|log-?off|afmelden|uitloggen|end-?session)(\/|$)|(oauth2?|openid-connect|token)\/(revoke|revocation)\/?$)/i;
function magVerzoekAfmelden(v) {
  const gewoon = magVerzoekPortaal(v); if (gewoon.ok) return gewoon;
  let u; try { u = new URL(v.url); } catch { return gewoon; }
  const m = String(v.method || 'GET').toUpperCase();
  if (['GET', 'POST', 'DELETE'].includes(m) && AFMELD_PAD.test(u.pathname)) return { ok: true, afmelden: true };
  if (m === 'DELETE' && /\/(sessions?|sessions?\/(current|me)|token)\/?$/i.test(u.pathname)) return { ok: true, afmelden: true };
  return gewoon;
}
// Menu-item dat de tool zelf mag openen: niets dat afmeldt, iets aanmaakt of wist, belt, meeluistert of een noodmelding opent.
const PORTAAL_KLIK_NOOIT = /log.?out|sign.?out|log.?off|afmeld|uitlog|d[ée]connexion|abmelden|\bnew\b|nieuw|\badd\b|toevoeg|create|aanmaken|delete|verwijder|remove|wissen|\breset|import|export|download|\bsos\b|emergenc|noodmeld|broadcast|\bsend\b|verzend|verstuur|\bcall\b|bellen|listen|luister|audio|\bstart\b|\bstop\b|\bsave\b|opslaan|\bapply\b|enable|disable/i;
const magMenuKlik = (t) => !PORTAAL_KLIK_NOOIT.test(String(t || ''));

module.exports = { magVerzoek, magKlikken, magVerzoekPortaal, magVerzoekAfmelden, magMenuKlik, BETAALDIENST };

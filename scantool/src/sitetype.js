// Sitetype herkennen: webshop, booking website (reservaties), quote request website (offertes) of company website.
// De namen van de types zijn Engels (op vraag van Jurgen); de uitleg blijft Nederlands.
// Werkt alleen met wat de scan al las (knoppen, formulieren, ingebedde diensten, kernwoorden).
// Een site kan meer dan één type hebben (bv. een slager met webshop en afhaling): het sterkste type
// is het hoofdtype, de andere staan in `ook`.

// Bekende diensten die in de broncode of in een iframe te zien zijn. Elk patroon moet een duidelijk spoor van die
// dienst zijn: een los woorddeel is niet genoeg (het oude Magento-patroon "mage/" vond ook elk "image/").
const DIENSTEN = [
  ['WooCommerce', 'webshop', /woocommerce|wc-ajax|wc-blocks|\/wc\/store\//i],
  ['Shopify', 'webshop', /cdn\.shopify|shopify\.com|myshopify/i],
  ['Lightspeed eCom', 'webshop', /webshopapp\.com|lightspeed(hq)?\.com/i],
  ['Wix Stores', 'webshop', /wixstores|ecom\.wix/i],
  ['PrestaShop', 'webshop', /prestashop/i],
  ['Magento', 'webshop', /\/static\/(version\d+\/)?frontend\/[\w-]+\/[\w-]+\/|\/skin\/frontend\/|\/js\/mage\/|\/Magento_[A-Z]\w*\/|(^|[^a-z])magento([^a-z]|$)/i],
  ['Mollie', 'webshop', /mollie\.com/i],
  ['Zenchef', 'reservatie', /zenchef/i],
  ['Resengo', 'reservatie', /resengo/i],
  ['Formitable', 'reservatie', /formitable/i],
  ['TheFork', 'reservatie', /thefork|lafourchette/i],
  ['Calendly', 'reservatie', /calendly\.com/i],
  ['SimplyBook', 'reservatie', /simplybook/i],
  ['Salonized', 'reservatie', /salonized/i],
  ['Timify', 'reservatie', /timify/i],
  ['Planyo', 'reservatie', /planyo/i],
  ['Booking-plugin', 'reservatie', /bookly|amelia|wpbooking|booking-calendar|wp-booking|bookingpress|ameliabooking/i],
  ['Ticketing', 'reservatie', /eventbrite|ticketmatic|weezevent|ticketgang|yesplan|tickettailor/i],
];

function herkenDiensten(tekst) {
  return DIENSTEN.filter(([, , re]) => re.test(tekst || '')).map(([naam]) => naam);
}

const TYPES = {
  webshop: { naam: 'Webshop', uitleg: 'Bezoekers kopen of bestellen producten online.' },
  reservatie: { naam: 'Booking website', uitleg: 'Bezoekers reserveren een tafel, afspraak of ticket.' },
  offerte: { naam: 'Quote request website', uitleg: 'Bezoekers vragen een prijs of offerte aan.' },
  vitrine: { naam: 'Company website', uitleg: 'De site stelt het bedrijf voor; klanten nemen contact op.' },
};

const RE = {
  mandje: /winkelmand|winkelwagen|in (mijn |het |de )?mandje|add to cart|in winkelwagen|toevoegen aan (winkel)?mand/i,
  kassa: /afrekenen|checkout|naar de kassa|kassa|bestelling plaatsen/i,
  reserveer: /reserv|boek (nu|een|uw)|online boeken|booking|afspraak (maken|boeken|inplannen)|maak een afspraak|tickets?\b/i,
  offerte: /offerte|prijsaanvraag|prijsopgave|prijsofferte|bestek|vrijblijvend/i,
};

function sitetype(scan) {
  const pages = (scan.pages || []).filter((p) => p.status && p.status < 400);
  const punten = { webshop: 0, reservatie: 0, offerte: 0 }; const signalen = { webshop: [], reservatie: [], offerte: [] };
  const plus = (t, n, s) => { punten[t] += n; if (!signalen[t].includes(s)) signalen[t].push(s); };

  const diensten = [...new Set(pages.flatMap((p) => p.diensten || []))];
  for (const d of diensten) { const t = DIENSTEN.find((x) => x[0] === d)[1]; plus(t, t === 'webshop' && d === 'Mollie' ? 2 : 4, `${d} gevonden in de broncode`); }
  if (scan.platform?.naam === 'Shopify') plus('webshop', 4, 'gemaakt met Shopify');

  const productPaginas = pages.filter((p) => (p.forms || []).some((f) => /\bcart\b/.test(f.cls || '') || f.fields.some((x) => /quantity|add-to-cart/i.test(x.name))) || /single-product|product-template/.test(p.bodyClass || ''));
  if (productPaginas.length) plus('webshop', 5, `${productPaginas.length} productpagina${productPaginas.length > 1 ? "'s" : ''} met een knop om te bestellen`);
  if (pages.some((p) => /woocommerce/.test(p.bodyClass || ''))) plus('webshop', 3, 'WooCommerce-opmaak op de pagina\'s');
  if (pages.some((p) => (p.ctas || []).some((c) => RE.mandje.test(c.text) || /\/(cart|winkelmand|winkelwagen)\b/i.test(c.href || '')))) plus('webshop', 2, 'knop of link naar het winkelmandje');
  if (pages.some((p) => (p.ctas || []).some((c) => /\/(checkout|afrekenen|kassa)\b/i.test(c.href || '')))) plus('webshop', 1, 'link naar afrekenen');

  const reserveerKnoppen = pages.flatMap((p) => (p.ctas || []).filter((c) => RE.reserveer.test(c.text) || /\/(reserv|boek|booking|afspraak|tickets?)/i.test(c.href || '')));
  if (reserveerKnoppen.length) plus('reservatie', 3, `knop "${reserveerKnoppen[0].text || reserveerKnoppen[0].href}"`);
  const datumForm = pages.find((p) => (p.forms || []).some((f) => f.fields.some((x) => ['date', 'datetime-local', 'time'].includes(x.type) || /datum|date|tijd|time|personen|aantal_?pers|guests/i.test(x.name))));
  if (datumForm) plus('reservatie', 3, 'formulier met datum, uur of aantal personen');
  if (pages.some((p) => (p.kernwoorden || []).some((w) => /reserv|beschikbaarheid|afspraak maken|tickets/.test(w)))) plus('reservatie', 1, 'woorden als "reserveren" of "afspraak maken" in de tekst');

  const offerteKnoppen = pages.flatMap((p) => (p.ctas || []).filter((c) => RE.offerte.test(c.text) || /\/(offerte|prijsaanvraag|bestek)/i.test(c.href || '')));
  if (offerteKnoppen.length) plus('offerte', 3, `knop "${offerteKnoppen[0].text || offerteKnoppen[0].href}"`);
  const offerteForm = pages.find((p) => /offerte|prijsaanvraag|bestek/i.test(p.url + ' ' + p.title + ' ' + (p.h1 || []).join(' ')) && (p.forms || []).some((f) => f.fields.length >= 3));
  if (offerteForm) plus('offerte', 4, 'aanvraagformulier op een offertepagina');
  if (pages.some((p) => (p.kernwoorden || []).some((w) => /offerte|prijsaanvraag|vrijblijvend|bestek/.test(w)))) plus('offerte', 1, 'woorden als "offerte" of "vrijblijvend" in de tekst');

  const afhaling = pages.some((p) => (p.kernwoorden || []).some((w) => /afhal|collect/.test(w)));
  // Webshop alleen met echt winkelbewijs: een productpagina met bestelknop, een mandje, een link naar de kassa, de
  // opmaak van een winkelsysteem of een Shopify-winkel. Alleen een spoor in de broncode (een script van een
  // winkelsysteem of een betaaldienst) maakt het hoogstens "mogelijk een webshop"; de keurder beslist.
  const winkelbewijs = signalen.webshop.some((s) => !/gevonden in de broncode/.test(s));
  const mogelijk = [];
  if (punten.webshop > 0 && !winkelbewijs) { mogelijk.push({ type: 'webshop', signalen: signalen.webshop.slice() }); punten.webshop = 0; }
  const lijst = Object.entries(punten).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]);
  const type = lijst[0]?.[0] || 'vitrine';
  const zekerheid = type === 'vitrine' ? (Object.values(punten).some((n) => n > 0) ? 'waarschijnlijk' : 'zeker') : punten[type] >= 6 ? 'zeker' : 'waarschijnlijk';
  return {
    type, naam: TYPES[type].naam, uitleg: TYPES[type].uitleg, zekerheid,
    ook: lijst.slice(1).map(([t]) => t),
    signalen: type === 'vitrine' ? ['geen webshop, reservatie of offerteaanvraag gevonden'] : signalen[type],
    punten, diensten, afhaling, mogelijk, bevestigd: false, doelgroep: null,
  };
}

// Naam van het sitetype zoals het in de rapporten staat, met de doelgroep als die gekend is.
function typeNaam(st) {
  if (!st) return '';
  if (st.type === 'webshop' && st.doelgroep === 'bedrijven') return 'Webshop (B2B)';
  if (st.type === 'webshop' && st.doelgroep === 'consumenten') return 'Webshop (B2C)';
  return st.naam;
}
// Hoe zeker het sitetype is: bevestigd door de keurder, of alleen door de tool herkend.
function typeZekerheid(st) {
  if (!st) return '';
  if (st.bevestigd) return 'bevestigd door de keurder';
  return st.zekerheid === 'zeker' ? 'herkend door de tool, niet nagekeken' : 'waarschijnlijk, niet nagekeken';
}
// Gelden de consumentenregels voor een webshop (verkoopvoorwaarden, herroepingsrecht)?
// Niet bij een webshop die alleen aan bedrijven verkoopt.
const verkooptAanConsumenten = (st) => !!st && (st.type === 'webshop' || (st.ook || []).includes('webshop')) && st.doelgroep !== 'bedrijven';

module.exports = { sitetype, herkenDiensten, TYPES, typeNaam, typeZekerheid, verkooptAanConsumenten };

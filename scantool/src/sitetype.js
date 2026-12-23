// Sitetype herkennen: webshop, booking website (reservaties), quote request website (offertes), content website (blog of
// nieuws), landing page, portfolio of company website. Web application, marktplaats, forum en documentatie kiest de keurder zelf.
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
  inhoud: { naam: 'Content website', uitleg: 'Een blog of nieuwssite: bezoekers lezen artikels.' },
  landing: { naam: 'Landing page', uitleg: 'Eén pagina voor één actie, bijvoorbeeld inschrijven of downloaden.' },
  portfolio: { naam: 'Portfolio', uitleg: 'Iemand toont eigen werk of projecten.' },
  webapp: { naam: 'Web application', uitleg: 'Software in de browser; hier alleen het publieke deel.', beperkt: 'Alleen het publieke deel werd gekeurd. Wat achter de login zit, vraagt een portalkeuring.' },
  // Types zonder eigen klantreizen: alleen de algemene controles lopen, en dat staat zo in het rapport.
  marktplaats: { naam: 'Marketplace', uitleg: 'Vraag en aanbod tussen derden.', algemeen: true },
  forum: { naam: 'Community / forum', uitleg: 'Gebruikers praten met elkaar.', algemeen: true },
  documentatie: { naam: 'Documentation / wiki', uitleg: 'Handleidingen of een kennisbank.', algemeen: true },
  andere: { naam: 'Other website', uitleg: 'Iets anders.', algemeen: true },
};
for (const t of Object.values(TYPES)) if (t.algemeen) t.beperkt = 'Voor dit type site bestaan nog geen eigen klantreizen: alleen de algemene controles.';

// Datum, uur of aantal personen als naam van een veld; niet een geboortedatum, en niet elk woord met "date" erin (update).
const RESERVATIEVELD = /(^|[^a-z])(datum|date|tijd|uur|time|personen|guests|gasten)([^a-z]|$)|aantal_?pers/;
const isReservatieveld = (x) => { const n = String(x.name || '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
  return !/geboorte|birth/.test(n) && (['date', 'datetime-local', 'time'].includes(x.type) || RESERVATIEVELD.test(n)); };

const RE = {
  mandje: /winkelmand|winkelwagen|in (mijn |het |de )?mandje|add to cart|in winkelwagen|toevoegen aan (winkel)?mand/i,
  kassa: /afrekenen|checkout|naar de kassa|kassa|bestelling plaatsen/i,
  // Een duidelijke actie om te reserveren. "Boeken" (lezen) of "tickets" (een helpdesk, een nieuwstitel) alleen telt niet.
  reserveer: /\breserv(eer|eren|atie|ering|ation)|\bboek (nu|een|uw|je|online|hier)\b|online boeken|\bbooking|\bbook (now|a|an|your)\b|afspraak (maken|boeken|inplannen)|maak (een|uw|je) afspraak|\b(koop|bestel|reserveer|boek|buy|get) (nu |hier |je |uw |your )?tickets?\b|\btickets? (kopen|bestellen|reserveren|boeken)\b/i,
  reserveerPad: /\/(reserv(eer|eren|atie|ering|ation)[\w-]*|online-boeken|boek-(nu|een|online)[\w-]*|boeking(en)?|booking|book-(now|online)|afspraak[\w-]*|tickets?-(kopen|bestellen|reserveren))(?=[/?#.]|$)/i,
  ticketknop: /^(naar de )?tickets?$/i,
  offerte: /offerte|prijsaanvraag|prijsopgave|prijsofferte|bestek|vrijblijvend/i,
};

const JURIDISCH = /privacy|cookie|voorwaarden|conditions|terms|disclaimer|legal/i;
const PROJECTEN = /portfolio|projecten|projects|\bcases?\b|case-stud|\bwork\b|\bwerk\b|realisaties/i;
const heeftWachtwoord = (p) => (p.forms || []).some((f) => f.fields.some((x) => x.type === 'password'));
// Een formulier waarmee een bezoeker gegevens achterlaat (inschrijven, downloaden, contact).
const isLeadform = (f) => f.role !== 'search' && !f.fields.some((x) => x.type === 'password') && f.fields.some((x) => x.type === 'email' || /mail/i.test(x.name));

const pad = (href) => { try { return new URL(href).pathname; } catch { return ''; } };

function sitetype(scan) {
  const pages = (scan.pages || []).filter((p) => p.status && p.status < 400);
  const punten = { webshop: 0, reservatie: 0, offerte: 0, inhoud: 0, landing: 0, portfolio: 0 }; const signalen = Object.fromEntries(Object.keys(punten).map((k) => [k, []]));
  const plus = (t, n, s) => { punten[t] += n; if (!signalen[t].includes(s)) signalen[t].push(s); };

  const diensten = [...new Set(pages.flatMap((p) => p.diensten || []))];
  for (const d of diensten) { const t = DIENSTEN.find((x) => x[0] === d)[1]; plus(t, t === 'webshop' && d === 'Mollie' ? 2 : 4, `${d} gevonden in de broncode`); }
  if (scan.platform?.naam === 'Shopify') plus('webshop', 4, 'gemaakt met Shopify');

  const productPaginas = pages.filter((p) => (p.forms || []).some((f) => /\bcart\b/.test(f.cls || '') || f.fields.some((x) => /quantity|add-to-cart/i.test(x.name))) || /single-product|product-template/.test(p.bodyClass || ''));
  if (productPaginas.length) plus('webshop', 5, `${productPaginas.length} productpagina${productPaginas.length > 1 ? "'s" : ''} met een knop om te bestellen`);
  if (pages.some((p) => /woocommerce/.test(p.bodyClass || ''))) plus('webshop', 3, 'WooCommerce-opmaak op de pagina\'s');
  if (pages.some((p) => (p.ctas || []).some((c) => RE.mandje.test(c.text) || /\/(cart|winkelmand|winkelwagen)\b/i.test(c.href || '')))) plus('webshop', 2, 'knop of link naar het winkelmandje');
  if (pages.some((p) => (p.ctas || []).some((c) => /\/(checkout|afrekenen|kassa)\b/i.test(c.href || '')))) plus('webshop', 1, 'link naar afrekenen');

  const reserveerKnoppen = pages.flatMap((p) => (p.ctas || []).filter((c) => RE.reserveer.test(c.text) || RE.reserveerPad.test(pad(c.href))));
  const ticketKnop = pages.flatMap((p) => p.ctas || []).find((c) => RE.ticketknop.test(c.text));
  if (!reserveerKnoppen.length && ticketKnop) plus('reservatie', 2, `knop "${ticketKnop.text}"`);
  if (reserveerKnoppen.length) plus('reservatie', 3, `knop "${reserveerKnoppen[0].text || reserveerKnoppen[0].href}"`);
  const datumForm = pages.find((p) => (p.forms || []).some((f) => f.fields.some(isReservatieveld)));
  if (datumForm) plus('reservatie', 3, 'formulier met datum, uur of aantal personen');
  if (pages.some((p) => (p.kernwoorden || []).some((w) => /reserv|afspraak maken/.test(w)))) plus('reservatie', 1, 'woorden als "reserveren" of "afspraak maken" in de tekst');

  const offerteKnoppen = pages.flatMap((p) => (p.ctas || []).filter((c) => RE.offerte.test(c.text) || /\/(offerte|prijsaanvraag|bestek)/i.test(c.href || '')));
  if (offerteKnoppen.length) plus('offerte', 3, `knop "${offerteKnoppen[0].text || offerteKnoppen[0].href}"`);
  const offerteForm = pages.find((p) => /offerte|prijsaanvraag|bestek/i.test(p.url + ' ' + p.title + ' ' + (p.h1 || []).join(' ')) && (p.forms || []).some((f) => f.fields.length >= 3));
  if (offerteForm) plus('offerte', 4, 'aanvraagformulier op een offertepagina');
  if (pages.some((p) => (p.kernwoorden || []).some((w) => /offerte|prijsaanvraag|vrijblijvend|bestek/.test(w)))) plus('offerte', 1, 'woorden als "offerte" of "vrijblijvend" in de tekst');

  // Content website: de startpagina is zelf een lijst van artikels met een datum. Heeft een andere site ook artikels
  // (een bedrijf met een blog), dan is het een extra type. RSS alleen zegt niets: WordPress zet dat op elke site.
  const home = pages[0]; const artikels = pages.filter((p) => p.artikel?.isArtikel);
  const startIsLijst = (home?.artikel?.lijst || 0) >= 4;
  if (startIsLijst) plus('inhoud', 3, `startpagina met ${home.artikel.lijst} artikels met een datum`);
  if (artikels.length >= 3 && (startIsLijst || (artikels.length >= 5 && artikels.length / pages.length >= 0.6))) plus('inhoud', 3, `${artikels.length} artikelpagina's`);
  if (punten.inhoud >= 3 && (home.artikel?.rss || []).length) signalen.inhoud.push('RSS-feed');
  const ookInhoud = artikels.length >= 3;

  // Landing page: een site van één of twee pagina's, bijna geen menu, en een formulier of knop om iets te doen.
  const gewoon = pages.filter((p) => !JURIDISCH.test(p.url) && !heeftWachtwoord(p));
  if (home && !scan.truncated && gewoon.length > 0 && gewoon.length <= 2 && home.menuItems !== undefined && home.menuItems <= 2 && !heeftWachtwoord(home) && (home.forms || []).some(isLeadform))
    plus('landing', 4, `${gewoon.length === 1 ? 'één pagina' : "twee pagina's"} met een formulier en ${home.menuItems ? 'bijna ' : ''}geen menu`);

  // Portfolio: een aannemer met "Projecten" in het menu is geen portfolio; daarvoor is meer nodig (cv, "work", Adobe Portfolio).
  const nav = (home?.navLinks || []).map((l) => `${l.text} ${pad(l.href)}`);
  if (scan.platform?.naam === 'Adobe Portfolio') plus('portfolio', 4, 'gemaakt met Adobe Portfolio');
  const werk = nav.find((t) => /portfolio|\bwork\b|\bcases?\b/i.test(t)); if (werk) plus('portfolio', 2, `menu-item "${werk.split(' /')[0]}"`);
  const cv = nav.find((t) => /(^|\s)(cv|resume|résumé|curriculum)(\s|$)/i.test(t)); if (cv) plus('portfolio', 2, 'cv in het menu');

  // Bijna alleen een aanmeldscherm: dan is een portalkeuring de juiste keuring.
  const aanmeldscherm = !!home && heeftWachtwoord(home) && pages.filter((p) => !JURIDISCH.test(p.url)).length <= 3;

  const afhaling = pages.some((p) => (p.kernwoorden || []).some((w) => /afhal|collect/.test(w)));
  // Webshop alleen met echt winkelbewijs: een productpagina met bestelknop, een mandje, een link naar de kassa, de
  // opmaak van een winkelsysteem of een Shopify-winkel. Alleen een spoor in de broncode (een script van een
  // winkelsysteem of een betaaldienst) maakt het hoogstens "mogelijk een webshop"; de keurder beslist.
  const winkelbewijs = signalen.webshop.some((s) => !/gevonden in de broncode/.test(s));
  const mogelijk = [];
  if (punten.reservatie > 0 && punten.reservatie < 3 && ticketKnop) mogelijk.push({ type: 'reservatie', signalen: signalen.reservatie.slice() });
  if (punten.webshop > 0 && !winkelbewijs) { mogelijk.push({ type: 'webshop', signalen: signalen.webshop.slice() }); punten.webshop = 0; }
  const lijst = Object.entries(punten).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]);
  // Verkopen, reserveren en offertes aanvragen gaan voor: artikels, projecten of een kleine site zijn dan bijzaak.
  const DOEL = ['webshop', 'reservatie', 'offerte'];
  const type = (lijst.find(([t]) => DOEL.includes(t)) || lijst[0])?.[0] || 'vitrine';
  const ook = lijst.map(([t]) => t).filter((t) => t !== type && t !== 'landing' && t !== 'inhoud');
  if (ookInhoud && type !== 'inhoud') ook.push('inhoud');
  const zekerheid = type === 'vitrine' ? (Object.values(punten).some((n) => n > 0) ? 'waarschijnlijk' : 'zeker') : punten[type] >= 6 ? 'zeker' : 'waarschijnlijk';
  return {
    type, naam: TYPES[type].naam, uitleg: TYPES[type].uitleg, zekerheid,
    ook,
    signalen: type === 'vitrine' ? ['geen webshop, reservatie, offerteaanvraag of ander type gevonden'] : signalen[type],
    punten, diensten, afhaling, mogelijk, aanmeldscherm, bevestigd: false, doelgroep: null,
  };
}

// Naam van het sitetype zoals het in de rapporten staat, met de doelgroep als die gekend is.
function typeNaam(st) {
  if (!st) return '';
  if (st.type === 'webshop' && st.doelgroep === 'bedrijven') return 'Webshop (B2B)';
  if (st.type === 'webshop' && st.doelgroep === 'consumenten') return 'Webshop (B2C)';
  return st.naam;
}
// Namen van de extra types, met de doelgroep als de webshop er één van is.
const ookNamen = (st) => (st?.ook || []).map((t) => (t === 'webshop' ? typeNaam({ ...st, type: t, naam: TYPES[t].naam }) : TYPES[t]?.naam || t));
// Hoe zeker het sitetype is: bevestigd door de keurder, of alleen door de tool herkend.
function typeZekerheid(st) {
  if (!st) return '';
  if (st.bevestigd) return 'bevestigd door de keurder';
  return st.zekerheid === 'zeker' ? 'herkend door de tool, niet nagekeken' : 'waarschijnlijk, niet nagekeken';
}
// Gelden de consumentenregels voor een webshop (verkoopvoorwaarden, herroepingsrecht)?
// Niet bij een webshop die alleen aan bedrijven verkoopt.
const verkooptAanConsumenten = (st) => !!st && (st.type === 'webshop' || (st.ook || []).includes('webshop')) && st.doelgroep !== 'bedrijven';

// Eerlijke melding bij een hoofdtype zonder eigen klantreizen; met extra types liepen die van de extra types wel.
const beperktTekst = (st) => { const t = TYPES[st?.type]; return !t?.beperkt ? '' : t.algemeen && st.ook?.length ? 'Voor het hoofdtype bestaan nog geen eigen klantreizen: alleen de algemene controles en de klantreizen van de extra types.' : t.beperkt; };

module.exports = { beperktTekst, sitetype, herkenDiensten, TYPES, typeNaam, ookNamen, typeZekerheid, isLeadform, isReservatieveld, RE, PROJECTEN, JURIDISCH, verkooptAanConsumenten };

// Vaste klantreizen per sitetype, als voorstel voor testcases.
// Elke klantreis stopt vlak vóór de laatste klik: er wordt nooit iets besteld, betaald of verstuurd.
const { TYPES, RE, PROJECTEN, JURIDISCH, isLeadform, isReservatieveld } = require('./sitetype');

const STOP = new Set('de het een en van in op te voor met dat die is zijn aan bij als ook over meer onze ons uw wij welkom home contact pagina product producten winkel shop kopen prijs'.split(' '));

function productTerm(p) {
  const words = String((p.h1 || [])[0] || p.title || '').toLowerCase().split(/[^a-zà-ÿ0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w));
  return words[0] || null;
}

const firstLink = (pages, re, origin) => {
  for (const p of pages) for (const c of p.ctas || []) if (c.href && c.href.startsWith(origin) && re.test(c.text + ' ' + c.href)) return c;
  return null;
};

function isProductForm(f) { return /\bcart\b/.test(f.cls || '') || f.fields.some((x) => /quantity|add-to-cart/i.test(x.name)); }

// Geeft de klantreizen voor de gekozen sitetypes. `zoekForm` komt uit identify (eerste zoekformulier).
function klantreizen(scan, st, { zoekForm, veilig = false } = {}) {
  const origin = scan.origin; const out = [];
  const pages = scan.pages.filter((p) => p.status && p.status < 400);
  const home = pages[0] || scan.pages[0];
  const types = [st.type, ...(st.ook || [])];
  const add = (reis, c) => out.push({ type: 'klantreis', reis, klantreis: true, prioriteit: 'hoog', ...c, sleutel: `klantreis|${reis}|${c.sleutelExtra || ''}` });

  if (types.includes('webshop')) {
    const product = pages.find((p) => (p.forms || []).some(isProductForm));
    const cart = firstLink(pages, /\/(cart|winkelmand(je)?|winkelwagen|mandje)\b/i, origin);
    const checkout = firstLink(pages, /\/(checkout|afrekenen|kassa)\b/i, origin);
    if (zoekForm && product && productTerm(product)) {
      add('webshop-zoeken', { pagina: zoekForm.pagina, titel: 'Klantreis webshop: klant zoekt een product en vindt het', goed: 'Producten zijn te vinden met de zoekfunctie',
        waarom: `Een klant die een product zoekt, moet het vinden. De test zoekt "${productTerm(product)}" (uit de productpagina) en verwacht dat product in de resultaten.`,
        data: { selector: zoekForm.selector, term: productTerm(product), productUrl: product.url } });
    }
    if (product && veilig) {
      // Veilige versie: niets in het mandje. Alleen kijken of de bestelknop er staat en of mandje en kassa bereikbaar zijn.
      add('webshop-bestellen-veilig', { pagina: product.url, titel: 'Klantreis webshop: productpagina met werkende bestelknop, mandje en kassa bereikbaar',
        goed: 'De bestelknop en het winkelmandje werken',
        waarom: 'Veilige versie: de test legt niets in het mandje. Ze kijkt of de productpagina een bruikbare bestelknop toont en of het mandje en de kassa openen.',
        data: { productUrl: product.url, cartUrl: cart?.href || null, checkoutUrl: checkout?.href || null } });
    } else if (product) {
      add('webshop-bestellen', { pagina: product.url, mandje: true,
        titel: `Klantreis webshop: product in het mandje en door tot vlak vóór betalen${st.afhaling ? ' (met afhaling)' : ''}`, goed: 'Bestellen werkt tot aan de kassa',
        waarom: 'Dit is de belangrijkste weg naar omzet. De test legt één product in het mandje, opent het mandje en de kassa, en stopt vóór "Bestelling plaatsen". Er wordt niets besteld of betaald.',
        let_op: 'Legt één product in een winkelmandje (geen bestelling).',
        data: { productUrl: product.url, cartUrl: cart?.href || null, checkoutUrl: checkout?.href || null, afhaling: !!st.afhaling, mandje: true } });
    } else {
      add('webshop-bestellen', { pagina: home?.url, automatiseerbaar: false, titel: 'Klantreis webshop: bestellen tot vlak vóór betalen',
        waarom: 'De scan vond geen productpagina met een bestelknop (bv. buiten de bekeken pagina\'s). Voeg een productpagina toe als eigen testcase of test met de hand.', data: {} });
    }
  }

  if (types.includes('reservatie')) {
    // Eerst een knop die duidelijk over reserveren gaat; pas daarna een ruimere zoektocht (de keurder koos dit type zelf).
    const cta = firstLink(pages, RE.reserveer, origin) || firstLink(pages, /reserv|boek|booking|afspraak|tickets?/i, origin);
    const formPage = pages.find((p) => (p.forms || []).some((f) => f.fields.some(isReservatieveld)));
    const widgetPage = pages.find((p) => (p.iframes || []).some((s) => /zenchef|resengo|formitable|thefork|calendly|simplybook|salonized|timify|planyo|eventbrite|ticket/i.test(s)));
    const target = formPage?.url || widgetPage?.url || cta?.href;
    if (target) add('reservatie', { pagina: home?.url, sleutelExtra: target.replace(origin, ''),
      titel: 'Klantreis reservatie: klant vindt de reservatie en vult ze in tot vlak vóór bevestigen', goed: 'Reserveren werkt tot aan het bevestigen',
      waarom: 'Wie wil reserveren, moet vanaf de startpagina snel het reservatieformulier vinden en een datum kunnen kiezen. De test vult testgegevens in en klikt niet op bevestigen.',
      data: { start: home?.url, doel: target, viaKnop: cta?.text || null } });
  }

  if (types.includes('offerte')) {
    const formPage = pages.find((p) => /offerte|prijsaanvraag|bestek/i.test(p.url + ' ' + p.title + ' ' + (p.h1 || []).join(' ')) && (p.forms || []).some((f) => f.fields.length >= 3));
    const cta = firstLink(pages, /offerte|prijsaanvraag|prijsopgave|bestek/i, origin);
    const target = formPage?.url || cta?.href;
    if (target) {
      const f = formPage ? formPage.forms.filter((x) => x.fields.length >= 3).sort((a, b) => b.fields.length - a.fields.length)[0] : null;
      add('offerte', { pagina: target, sleutelExtra: target.replace(origin, ''),
        titel: 'Klantreis offerte: klant vult de offerteaanvraag in tot vlak vóór verzenden', goed: 'Een offerte aanvragen werkt tot aan het verzenden',
        waarom: 'Een offerteaanvraag is vaak de enige weg naar een nieuwe klant. De test vult elk veld met testgegevens, kijkt of het formulier dat aanvaardt en klikt niet op verzenden.',
        data: { start: home?.url, doel: target, viaKnop: cta?.text || null, selector: f ? (f.id ? `form#${f.id}` : `form >> nth=${f.index}`) : null } });
    }
  }

  if (types.includes('inhoud')) {
    const artikels = pages.filter((p) => p.artikel?.isArtikel && p.url !== home?.url);
    const urls = new Set(artikels.map((p) => p.url));
    const linkt = (p) => (p?.links || []).some((l) => urls.has(l));
    const lijst = linkt(home) ? home : pages.find((p) => !urls.has(p.url) && linkt(p));
    const artikel = lijst ? artikels.find((p) => lijst.links.includes(p.url)) : artikels[0];
    if (artikel) {
      add('inhoud-artikel', { pagina: (lijst || artikel).url, titel: 'Klantreis content: bezoeker opent een artikel en kan het lezen', goed: 'Artikels openen en zijn leesbaar',
        waarom: 'Lezen is het doel van een blog of nieuwssite. De test opent een artikel vanuit de lijst en kijkt of er een titel en tekst staan.',
        data: { lijst: lijst?.url || null, artikel: artikel.url } });
      add('inhoud-datum', { pagina: artikel.url, prioriteit: 'middel', titel: 'Content: bij een artikel staat wanneer het verscheen', goed: 'Bij artikels staat een datum',
        waarom: 'Zonder datum weet een lezer niet of de informatie nog klopt. De test noteert ook of er een auteur staat.', data: { artikel: artikel.url } });
      if (zoekForm && productTerm(artikel)) add('inhoud-zoeken', { pagina: zoekForm.pagina, prioriteit: 'middel', titel: 'Klantreis content: lezer zoekt een artikel en vindt het', goed: 'Artikels zijn te vinden met de zoekfunctie',
        waarom: `De test zoekt "${productTerm(artikel)}" (uit de titel van een artikel) en verwacht dat artikel in de resultaten.`,
        data: { selector: zoekForm.selector, term: productTerm(artikel), productUrl: artikel.url, wat: 'artikel' } });
    } else add('inhoud-artikel', { pagina: home?.url, automatiseerbaar: false, titel: 'Klantreis content: bezoeker opent een artikel en kan het lezen',
      waarom: 'De scan herkende geen artikelpagina (bv. buiten de bekeken pagina\'s). Voeg een artikel toe als eigen testcase of test met de hand.', data: {} });
    const rss = pages.flatMap((p) => p.artikel?.rss || []).find((u) => u.startsWith(origin));
    if (rss) add('inhoud-rss', { pagina: home.url, prioriteit: 'middel', titel: 'Content: de RSS-feed werkt', goed: 'De RSS-feed werkt',
      waarom: 'De site kondigt een RSS-feed aan. Lezers en andere diensten volgen nieuwe artikels langs die weg.', data: { rss } });
  }

  if (types.includes('landing') && home) {
    const f = (home.forms || []).find(isLeadform);
    add('landing-knop', { pagina: home.url, prioriteit: 'middel', titel: 'Landing page: op een gsm is meteen te zien wat de bezoeker kan doen', goed: 'Op een gsm staat de actie meteen in beeld',
      waarom: 'Wie via een advertentie komt, beslist in enkele seconden. De test kijkt of de knop of het formulier op gsm-formaat zichtbaar is zonder scrollen.', data: { start: home.url } });
    if (f) add('landing-formulier', { pagina: home.url, titel: 'Klantreis landing page: bezoeker vult het formulier in tot vlak vóór verzenden', goed: 'Het formulier werkt tot aan het verzenden',
      waarom: 'Het formulier is het doel van de pagina. De test vult testgegevens in, kijkt of het formulier die aanvaardt en klikt niet op verzenden.',
      data: { start: home.url, selector: f.id ? `form#${f.id}` : `form >> nth=${f.index}` } });
    add('landing-campagne', { pagina: home.url, prioriteit: 'middel', titel: 'Landing page: een campagnelink met UTM-codes werkt', goed: 'Campagnelinks komen goed aan',
      waarom: 'Links in advertenties en nieuwsbrieven krijgen codes mee (utm_source ...). De pagina moet dan gewoon openen en de codes mogen niet verloren gaan bij een doorverwijzing.', data: { start: home.url } });
  }

  if (types.includes('portfolio') && home) {
    const nav = (home.navLinks || []).filter((l) => l.href.startsWith(origin)); const inMenu = new Set(nav.map((l) => l.href));
    const overzicht = pages.find((p) => p.url === nav.find((l) => PROJECTEN.test(`${l.text} ${new URL(l.href).pathname}`))?.href) || home;
    const kan = (u) => u !== overzicht.url && u !== home.url && !inMenu.has(u) && !JURIDISCH.test(u) && !/contact|over-|about/i.test(new URL(u).pathname) && pages.some((p) => p.url === u);
    // Liefst een project onder het adres van het overzicht (/werk/project-1), anders een pagina die alleen vanuit het overzicht bereikbaar is.
    const kandidaten = (overzicht.links || []).filter((u) => u.startsWith(origin) && kan(u));
    const project = kandidaten.find((u) => overzicht !== home && u.startsWith(overzicht.url.replace(/\/?$/, '/'))) || kandidaten[0];
    if (project) add('portfolio-project', { pagina: overzicht.url, titel: 'Klantreis portfolio: bezoeker opent een project en ziet het werk', goed: 'Projecten openen en tonen beelden',
      waarom: 'Een portfolio overtuigt met beelden. De test opent een project vanuit het overzicht en kijkt of de beelden laden.', data: { overzicht: overzicht.url, project } });
    else add('portfolio-project', { pagina: overzicht.url, automatiseerbaar: false, titel: 'Klantreis portfolio: bezoeker opent een project en ziet het werk',
      waarom: 'De scan vond geen aparte projectpagina (bv. alles staat op één pagina). Voeg een project toe als eigen testcase of test met de hand.', data: {} });
  }

  // Voor elke site: contact vinden vanaf de startpagina en het menu op een gsm.
  const contact = (home?.navLinks || []).find((l) => /contact/i.test(l.text + ' ' + l.href));
  if (['vitrine', 'portfolio', 'webapp'].includes(st.type) && contact) add('contact', { pagina: home.url, sleutelExtra: contact.href.replace(origin, ''),
    titel: `Klantreis ${TYPES[st.type].naam.toLowerCase()}: bezoeker vindt via het menu hoe u te bereiken bent`, goed: 'Via het menu vinden bezoekers hoe ze u bereiken',
    waarom: 'Wie interesse heeft, moet contact kunnen opnemen. De test klikt in het menu op Contact en kijkt of daar een telefoonnummer, e-mailadres of formulier staat.',
    data: { start: home.url, linkTekst: contact.text, doel: contact.href } });
  if (home && (home.navLinks || []).length) add('gsm-menu', { pagina: home.url, prioriteit: 'middel',
    titel: 'Klantreis gsm: het menu werkt op een smartphone', goed: 'Het menu werkt op een gsm',
    waarom: 'Meer dan de helft van de bezoekers komt met een gsm. De test opent de site op gsm-formaat, opent het menu en kiest een menu-item.',
    data: { start: home.url } });

  return out.map((c) => ({ automatiseerbaar: true, ...c, sitetype: TYPES[st.type].naam }));
}

module.exports = { klantreizen };

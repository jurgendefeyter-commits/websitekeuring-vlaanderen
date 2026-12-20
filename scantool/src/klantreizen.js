// Vaste klantreizen per sitetype, als voorstel voor testcases.
// Elke klantreis stopt vlak vóór de laatste klik: er wordt nooit iets besteld, betaald of verstuurd.
const { TYPES } = require('./sitetype');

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
    const cta = firstLink(pages, /reserv|boek|booking|afspraak|tickets?/i, origin);
    const formPage = pages.find((p) => (p.forms || []).some((f) => f.fields.some((x) => ['date', 'datetime-local', 'time'].includes(x.type) || /datum|date|personen|guests/i.test(x.name))));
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

  // Voor elke site: contact vinden vanaf de startpagina en het menu op een gsm.
  const contact = (home?.navLinks || []).find((l) => /contact/i.test(l.text + ' ' + l.href));
  if (st.type === 'vitrine' && contact) add('contact', { pagina: home.url, sleutelExtra: contact.href.replace(origin, ''),
    titel: 'Klantreis company website: bezoeker vindt via het menu hoe u te bereiken bent', goed: 'Via het menu vinden bezoekers hoe ze u bereiken',
    waarom: 'Bij een company website is contact opnemen het doel. De test klikt in het menu op Contact en kijkt of daar een telefoonnummer, e-mailadres of formulier staat.',
    data: { start: home.url, linkTekst: contact.text, doel: contact.href } });
  if (home && (home.navLinks || []).length) add('gsm-menu', { pagina: home.url, prioriteit: 'middel',
    titel: 'Klantreis gsm: het menu werkt op een smartphone', goed: 'Het menu werkt op een gsm',
    waarom: 'Meer dan de helft van de bezoekers komt met een gsm. De test opent de site op gsm-formaat, opent het menu en kiest een menu-item.',
    data: { start: home.url } });

  return out.map((c) => ({ automatiseerbaar: true, ...c, sitetype: TYPES[st.type].naam }));
}

module.exports = { klantreizen };

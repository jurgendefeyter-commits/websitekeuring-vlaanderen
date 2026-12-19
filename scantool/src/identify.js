// Stap 2: testcases automatisch afleiden uit de scan.
// Elke case krijgt een type, prioriteit, een uitleg en een vaste sleutel (voor de herkeuring).
// Voorstel: de drie belangrijkste basiscases plus de klantreizen voor het sitetype.
// Daarna kan de keurder in de terminal aan- of uitvinken en eigen cases toevoegen (goedkeuren.js).
const { klantreizen } = require('./klantreizen');
const { sitetype } = require('./sitetype');

const AUTOMATABLE = ['menu', 'formulier-validatie', 'zoeken', 'contactgegevens', 'klantreis', 'eigen-tekst', 'eigen-pagina'];
const PRIO = { hoog: 3, middel: 2, laag: 1 };
const STOP = new Set('de het een en van in op te voor met dat die is zijn aan bij als ook over meer onze ons uw wij welkom home contact pagina'.split(' '));

function classifyForm(f) {
  const types = f.fields.map((x) => x.type);
  const names = f.fields.map((x) => x.name.toLowerCase()).join(' ');
  if (names.includes('quantity') || names.includes('add-to-cart') || /\bcart\b/.test(f.cls || '')) return 'winkelmandje';
  if (types.includes('password')) return 'login';
  if (f.role === 'search' || types.includes('search') || (/\b(q|s|search|zoek|query)\b/.test(names) && f.fields.length <= 2)) return 'zoeken';
  if (f.fields.length <= 2 && types.includes('email') && !f.fields.some((x) => x.tag === 'textarea')) return 'nieuwsbrief';
  if (f.fields.some((x) => x.tag === 'textarea') || (types.includes('email') && f.fields.length >= 2)) return 'contact';
  return 'overig';
}

function searchTerm(scan) {
  const counts = new Map();
  for (const p of scan.pages) for (const t of [p.title, ...(p.h1 || [])]) {
    for (const w of String(t || '').toLowerCase().split(/[^a-zà-ÿ0-9]+/)) if (w.length >= 5 && !STOP.has(w)) counts.set(w, (counts.get(w) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || 'info';
}

function identify(scan, st = sitetype(scan), { veilig = false } = {}) {
  const cases = []; const add = (c) => cases.push({ id: `TC${String(cases.length + 1).padStart(2, '0')}`, ...c });
  const rel = (u) => (u && u.startsWith(scan.origin) ? u.slice(scan.origin.length) || '/' : u || '');
  let zoekForm = null;
  const okPages = scan.pages.filter((p) => p.status && p.status < 400);
  const home = okPages[0] || scan.pages[0];

  // Hoofdmenu
  const navMap = new Map();
  const navPage = okPages.find((p) => (p.navLinks || []).length) || home;
  for (const l of navPage?.navLinks || []) if (l.href.startsWith(scan.origin) && !navMap.has(l.href)) navMap.set(l.href, l.text);
  if (navMap.size) add({ type: 'menu', prioriteit: 'hoog', pagina: navPage.url,
    titel: 'Alle menu-items openen een werkende pagina',
    waarom: `Het hoofdmenu bevat ${navMap.size} links. Een kapotte menulink zien alle bezoekers.`,
    data: { links: [...navMap].slice(0, 25).map(([href, text]) => ({ href, text })) } });

  // Formulieren (uniek per action + velden)
  const seenForms = new Set();
  for (const p of okPages) for (const f of p.forms || []) {
    const kind = classifyForm(f);
    if (kind === 'winkelmandje') continue; // bestelproces wordt apart voorgesteld
    const key = kind + '|' + (kind === 'contact' ? f.action : '') + '|' + f.fields.map((x) => x.name.replace(/\d+/g, '#')).join(',');
    if (seenForms.has(key)) continue; seenForms.add(key);
    const selector = f.id ? `form#${f.id}` : `form >> nth=${f.index}`;
    if (kind === 'contact' || kind === 'nieuwsbrief' || kind === 'overig') {
      add({ type: 'formulier-validatie', prioriteit: kind === 'contact' ? 'hoog' : 'middel', pagina: p.url,
        titel: `${kind === 'nieuwsbrief' ? 'Nieuwsbriefformulier' : kind === 'contact' ? 'Contactformulier' : 'Formulier'} weigert een lege inzending`,
        waarom: `Formulier met ${f.fields.length} velden (${f.fields.map((x) => x.name || x.type).join(', ')}). Zonder controle komen lege of onvolledige aanvragen binnen, of gaat de inzending fout.`,
        data: { selector, fields: f.fields, action: f.action } });
      add({ type: 'formulier-inzending', prioriteit: 'hoog', pagina: p.url, automatiseerbaar: false,
        titel: `${kind === 'contact' ? 'Contactformulier' : 'Formulier'} komt echt aan bij de eigenaar`,
        waarom: 'Vereist afspraken met de eigenaar (testadres of testmodus) omdat er echt een bericht verstuurd wordt.', data: { selector } });
    } else if (kind === 'zoeken') {
      if (!zoekForm) zoekForm = { pagina: p.url, selector };
      if (!cases.some((c) => c.type === 'zoeken')) add({ type: 'zoeken', prioriteit: 'middel', pagina: p.url,
        titel: 'Zoekfunctie geeft een resultatenpagina', waarom: 'Bezoekers die zoeken en een fout krijgen, haken af.',
        data: { selector, term: searchTerm(scan), field: f.fields[0]?.name } });
    } else if (kind === 'login') {
      add({ type: 'login', prioriteit: 'laag', pagina: p.url, automatiseerbaar: false,
        titel: 'Inlogpagina is bereikbaar', waarom: 'Inloggen testen vereist een testaccount van de eigenaar.', data: { selector } });
    }
  }

  // Winkelmandje / bestellen / reserveren
  const cartPage = okPages.find((p) => (p.forms || []).some((f) => classifyForm(f) === 'winkelmandje')) || okPages.find((p) => (p.buttons || []).some((b) => /winkelmand|in (mijn )?mandje|add to cart|bestel|koop|reserveer|tickets?/i.test(b)));
  if (cartPage) add({ type: 'bestelproces', prioriteit: 'hoog', pagina: cartPage.url, automatiseerbaar: false,
    titel: 'Product of ticket in het mandje leggen', waarom: 'De site heeft een bestel- of reserveerknop. Testen tot vóór betalen is mogelijk na afspraak.',
    data: { knoppen: (cartPage.buttons || []).filter((b) => /winkelmand|mandje|cart|bestel|koop|reserveer|ticket/i.test(b)).slice(0, 5) } });

  // Contactgegevens zichtbaar
  const homeHas = home?.hasTel || home?.hasMail; const contactPage = homeHas ? home : okPages.find((p) => p.hasTel || p.hasMail);
  add({ type: 'contactgegevens', prioriteit: contactPage ? 'middel' : 'hoog', pagina: (contactPage || home)?.url,
    titel: homeHas || !contactPage ? 'Telefoon of e-mailadres staat op de startpagina' : 'Telefoon of e-mailadres is te vinden op de site', waarom: 'Een klant die niet verder raakt, moet u kunnen bereiken.', data: {} });

  // Voorstel: de 3 belangrijkste basiscases (hoogste prioriteit, verschillende types) ...
  const pick = []; const types = new Set();
  for (const c of [...cases].filter((c) => c.automatiseerbaar !== false && AUTOMATABLE.includes(c.type)).sort((a, b) => PRIO[b.prioriteit] - PRIO[a.prioriteit])) {
    if (pick.length < 3 && !types.has(c.type)) { pick.push(c); types.add(c.type); }
  }
  // ... plus de klantreizen voor het sitetype.
  const reizen = klantreizen(scan, st, { zoekForm, veilig });
  // De algemene mandjescase vervalt als een webshop-klantreis dat al doet.
  if (reizen.some((r) => r.reis === 'webshop-bestellen' && r.automatiseerbaar !== false)) cases.splice(0, cases.length, ...cases.filter((c) => c.type !== 'bestelproces'));
  for (const r of reizen) { add(r); if (r.automatiseerbaar !== false) pick.push(cases[cases.length - 1]); }
  // Veilige versie: geen lege formulieren indienen. Die cases blijven zichtbaar, maar alleen voor de uitgebreide versie.
  if (veilig) for (const c of cases) if (c.type === 'formulier-validatie') { c.automatiseerbaar = false; c.alleenUitgebreid = true; }
  for (const c of cases) {
    c.automatiseerbaar = c.automatiseerbaar !== false && AUTOMATABLE.includes(c.type); c.geautomatiseerd = c.automatiseerbaar && pick.includes(c);
    if (!c.sleutel) c.sleutel = `${c.type}|${rel(c.pagina)}`;
  }
  return cases;
}

module.exports = { identify, AUTOMATABLE };

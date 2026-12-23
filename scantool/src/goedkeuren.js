// Stap 2b: de keurder keurt de voorgestelde testcases goed vóór de Playwright-run.
// Aan- of uitvinken, het sitetype corrigeren en eigen testcases toevoegen. De keuze wordt per domein
// bewaard in runs/<domein>/testcases-keuze.json, zodat een herkeuring dezelfde testcases gebruikt.
const fs = require('fs');
const { vraag, jaNee } = require('./vraag');
const { TYPES, typeNaam, ookNamen, beperktTekst } = require('./sitetype');
const { prio } = require('./prio');

const PRIO = { hoog: 3, middel: 2, laag: 1 };

function laadKeuze(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

// stKeuze = { type, doelgroep, ook, bevestigd }: wat de keurder over het sitetype besliste (type of ook null = wat de tool herkende).
function bewaarKeuze(file, cases, stKeuze) {
  if (!file) return;
  const keuze = { bijgewerkt: new Date().toISOString(), sitetype: stKeuze?.type || null, doelgroep: stKeuze?.doelgroep || null, ook: stKeuze?.ook || null, sitetypeBevestigd: !!stKeuze?.bevestigd,
    aan: cases.filter((c) => c.geautomatiseerd).map((c) => c.sleutel),
    uit: cases.filter((c) => c.automatiseerbaar && !c.geautomatiseerd).map((c) => c.sleutel),
    eigen: cases.filter((c) => c.bron === 'eigen').map(({ id, geautomatiseerd, ...c }) => ({ ...c, aan: !!geautomatiseerd })) };
  fs.writeFileSync(file, JSON.stringify(keuze, null, 2));
}

function nummer(cases) { cases.forEach((c, i) => { c.id = `TC${String(i + 1).padStart(2, '0')}`; }); return cases; }

// Een eerdere keuze toepassen op nieuw voorgestelde cases (zelfde sleutel = zelfde testcase).
function pasKeuzeToe(cases, keuze) {
  if (!keuze) return nummer(cases);
  const aan = new Set(keuze.aan || []); const uit = new Set(keuze.uit || []);
  for (const c of cases) { if (aan.has(c.sleutel)) c.geautomatiseerd = c.automatiseerbaar; if (uit.has(c.sleutel)) c.geautomatiseerd = false; }
  const bestaand = new Set(cases.map((c) => c.sleutel));
  for (const e of keuze.eigen || []) if (!bestaand.has(e.sleutel)) { const { aan: a, ...c } = e; cases.push({ ...c, geautomatiseerd: !!a && c.automatiseerbaar }); }
  return nummer(cases);
}

const pad = (u, origin) => (u && u.startsWith(origin) ? u.slice(origin.length) || '/' : u || '');

const mogelijkTekst = (m) => `Mogelijk ook ${TYPES[m.type].naam.toLowerCase()}: ${m.signalen.join('; ')}. ${m.type === 'webshop' ? 'Geen mandje, productpagina of bestelknop gevonden.' : 'Geen formulier of reservatiedienst gevonden.'}`;

function toon(cases, st, origin) {
  console.log(`\nSitetype: ${typeNaam(st)}${st.bevestigd ? ' · bevestigd' : st.zekerheid === 'waarschijnlijk' ? ' · waarschijnlijk, niet bevestigd' : ' · niet bevestigd'}${st.ook?.length ? `, ook ${ookNamen(st).join(', ')}` : ''}`);
  if (st.signalen?.length) console.log(`  Herkend aan: ${st.signalen.slice(0, 3).join('; ')}`);
  for (const m of st.mogelijk || []) console.log(`  ${mogelijkTekst(m)}`);
  if (beperktTekst(st)) console.log(`  ${beperktTekst(st)}`);
  console.log('\n Nr  Kies  Prio    Testcase');
  cases.forEach((c, i) => {
    const kies = !c.automatiseerbaar ? '[-]' : c.geautomatiseerd ? '[x]' : '[ ]';
    const extra = c.let_op ? `  !! ${c.let_op}` : !c.automatiseerbaar ? (c.type === 'handmatig' ? '  (met de hand)' : c.alleenUitgebreid ? '  (alleen in de uitgebreide versie)' : '  (na afspraak, niet automatisch)') : '';
    console.log(`${String(i + 1).padStart(3)}  ${kies}   ${prio(c.prioriteit).naam.padEnd(6)}  ${c.titel}${c.bron === 'eigen' ? ' (eigen)' : ''}  ${pad(c.pagina, origin)}${extra}`);
  });
  const n = cases.filter((c) => c.geautomatiseerd).length;
  console.log(`\n${n} testcase${n === 1 ? '' : 's'} gekozen. [x] wordt uitgevoerd, [ ] niet, [-] kan niet automatisch.`);
}

const HULP = `Typ:  nummers om aan of uit te zetten (bv. 2 5 of 3-6)
      a = alles aan   g = alles uit   v = voorstel terugzetten
      i 4 = uitleg bij testcase 4      + = eigen testcase toevoegen      x 9 = eigen testcase 9 verwijderen
      t = sitetype wijzigen            Enter of ok = starten             s = stoppen zonder te testen`;

// De keuzes voor het sitetype. Een webshop krijgt er de doelgroep bij: de regels voor consumenten
// (verkoopvoorwaarden, herroepingsrecht) gelden niet als de webshop alleen aan bedrijven verkoopt.
// extra: kan ook een extra type zijn (bv. een bedrijf met een webshop of een blog).
const KEUZES = [
  { type: 'vitrine', doelgroep: null, tekst: `${TYPES.vitrine.naam}: ${TYPES.vitrine.uitleg} Ook een B2B-site met "request a demo".` },
  { type: 'webshop', doelgroep: 'consumenten', extra: true, tekst: 'Webshop (B2C): particulieren kopen online' },
  { type: 'webshop', doelgroep: 'bedrijven', extra: true, tekst: 'Webshop (B2B): alleen bedrijven kopen online' },
  ...['reservatie', 'offerte', 'inhoud', 'landing', 'portfolio'].map((t) => ({ type: t, doelgroep: null, extra: true, tekst: `${TYPES[t].naam}: ${TYPES[t].uitleg}` })),
  { type: 'webapp', doelgroep: null, tekst: `${TYPES.webapp.naam}: ${TYPES.webapp.uitleg} Achter de login kijken kan met de portalkeuring.` },
  { type: 'andere', doelgroep: null, tekst: 'Other: marktplaats, forum, documentatie of iets anders (alleen de algemene controles)' },
];
const ANDERE = ['marktplaats', 'forum', 'documentatie', 'andere'];
const naamVan = (type, doelgroep) => typeNaam({ type, naam: TYPES[type].naam, doelgroep: type === 'webshop' ? doelgroep || 'consumenten' : null });

// Welke extra types de tool voorstelt bij dit hoofdtype. Koos de keurder een ander hoofdtype dan de tool herkende, dan blijft
// het herkende type alleen als extra type staan als de tool er zeker van was: anders was het wellicht een vergissing.
function voorstelOok(stAuto, type) {
  const uit = (stAuto.ook || []).filter((t) => t !== type);
  if (stAuto.type !== type && stAuto.zekerheid === 'zeker' && KEUZES.some((k) => k.type === stAuto.type && k.extra) && !uit.includes(stAuto.type)) uit.unshift(stAuto.type);
  return uit;
}

// Vraagt de keurder het hoofdtype te bevestigen of te kiezen, en daarna welke types er nog in de site zitten.
// Geeft { type, doelgroep, ook } terug. Enter houdt telkens wat er staat.
async function kiesType(stAuto, st) {
  console.log(`\nWat is het hoofdtype van deze site? De tool herkende: ${stAuto.naam}${stAuto.zekerheid === 'waarschijnlijk' ? ' (waarschijnlijk)' : ''}.`);
  if (stAuto.signalen?.length) console.log(`  Herkend aan: ${stAuto.signalen.slice(0, 3).join('; ')}`);
  for (const m of stAuto.mogelijk || []) console.log(`  ${mogelijkTekst(m)}`);
  console.log(KEUZES.map((k, i) => ` ${String(i + 1).padStart(2)}  ${k.tekst}`).join('\n'));
  const nu = KEUZES.findIndex((k) => (k.type === st.type || (k.type === 'andere' && ANDERE.includes(st.type))) && (k.type !== 'webshop' || k.doelgroep === (st.doelgroep || 'consumenten')));
  let keuze = null;
  while (!keuze) {
    const a = await vraag(`Hoofdtype (1-${KEUZES.length}, Enter = ${nu + 1}, ${naamVan(st.type, st.doelgroep)}): `);
    if (a === null || a === '') keuze = { type: st.type, doelgroep: KEUZES[nu].doelgroep };
    else if (KEUZES[Number(a) - 1]) { const k = KEUZES[Number(a) - 1]; keuze = { type: k.type, doelgroep: k.doelgroep }; if (k.type === 'andere') keuze.type = await kiesAndere(); } else console.log('Onbekende keuze.');
  }
  // Extra types: bevestigde keuze van vroeger, of anders het voorstel van de tool.
  const ook = keuze.type === st.type && st.bevestigd ? st.ook || [] : voorstelOok(stAuto, keuze.type);
  const nrs = ook.map((t) => KEUZES.findIndex((k) => k.type === t && (t !== 'webshop' || k.doelgroep === (st.doelgroep || 'consumenten'))) + 1).filter(Boolean);
  for (;;) {
    const a = await vraag(`Zit er nog iets in? Typ de nummers, bv. 2 voor ook een webshop${ook.length ? `, 0 = niets (Enter = ${nrs.join(' ')}, ${ook.map((t) => naamVan(t, st.doelgroep)).join(', ')})` : ' (Enter = niets)'}: `);
    const gekozen = a === null || a === '' ? nrs : a.trim() === '0' ? [] : a.trim().split(/[\s,;]+/).map(Number);
    const ks = gekozen.map((n) => KEUZES[n - 1]);
    if (ks.some((k) => !k?.extra)) { console.log(`Als extra type kan alleen: ${KEUZES.map((k, i) => (k.extra ? i + 1 : null)).filter(Boolean).join(', ')}.`); continue; }
    const extra = [...new Set(ks.map((k) => k.type))].filter((t) => t !== keuze.type);
    const shop = extra.includes('webshop') ? ks.find((k) => k.type === 'webshop') : null;
    return { type: keuze.type, doelgroep: keuze.type === 'webshop' ? keuze.doelgroep : shop?.doelgroep || null, ook: extra };
  }
}

async function kiesAndere() {
  console.log(ANDERE.map((t, i) => `     ${i + 1}  ${TYPES[t].naam}: ${TYPES[t].uitleg}`).join('\n'));
  for (;;) { const a = await vraag(`Welk soort? (1-${ANDERE.length}, Enter = ${ANDERE.length}): `); if (a === null || a === '') return 'andere'; if (ANDERE[Number(a) - 1]) return ANDERE[Number(a) - 1]; console.log('Onbekende keuze.'); }
}

async function eigenCase(origin) {
  console.log('\nEigen testcase toevoegen\n  1  Een pagina moet een bepaalde tekst tonen (automatisch)\n  2  Een pagina moet werken, zonder fout (automatisch)\n  3  Iets om met de hand te testen (komt als notitie in het rapport)');
  const soort = await vraag('Keuze (1-3, Enter = terug): ');
  if (!['1', '2', '3'].includes(soort)) return null;
  if (soort === '3') {
    const titel = await vraag('Wat moet getest worden? ');
    if (!titel) return null;
    const waarom = await vraag('Waarom is dit belangrijk voor de klant? (optioneel) ', 'Op vraag van de klant.');
    return { type: 'handmatig', bron: 'eigen', prioriteit: 'middel', pagina: origin + '/', titel, waarom, automatiseerbaar: false, sleutel: `eigen|handmatig|${titel.toLowerCase()}`, data: {} };
  }
  const p = await vraag('Pagina (bv. /openingsuren of het volledige adres): ');
  if (!p) return null;
  let url;
  try { url = new URL(p, origin + '/'); } catch { console.log('Dat is geen geldig adres.'); return null; }
  const bare = (h) => h.replace(/^www\./, '');
  if (bare(url.hostname) !== bare(new URL(origin).hostname)) { console.log('Alleen pagina\'s van de site die je keurt (toestemming van de eigenaar).'); return null; }
  if (soort === '1') {
    const tekst = await vraag('Welke tekst moet er staan? ');
    if (!tekst) return null;
    const titel = await vraag(`Korte titel [Pagina ${url.pathname} toont "${tekst}"]: `, `Pagina ${url.pathname} toont "${tekst}"`);
    return { type: 'eigen-tekst', bron: 'eigen', prioriteit: 'middel', pagina: url.toString(), titel, waarom: 'Op vraag van de klant.', automatiseerbaar: true, geautomatiseerd: true, sleutel: `eigen-tekst|${url.pathname}|${tekst.toLowerCase()}`, data: { tekst } };
  }
  const titel = await vraag(`Korte titel [Pagina ${url.pathname} werkt]: `, `Pagina ${url.pathname} werkt`);
  return { type: 'eigen-pagina', bron: 'eigen', prioriteit: 'middel', pagina: url.toString(), titel, waarom: 'Op vraag van de klant.', automatiseerbaar: true, geautomatiseerd: true, sleutel: `eigen-pagina|${url.pathname}`, data: {} };
}

// maak(st) geeft de voorgestelde cases voor een sitetype. Geeft { cases, st } terug, of null bij stoppen.
async function goedkeuren({ origin, stAuto, maak, keuzeFile, interactief = true, herkeuring = false, vraagHergebruik = true }) {
  const keuze = keuzeFile ? laadKeuze(keuzeFile) : null;
  // Wat de keurder eerder over het sitetype besliste (oude keuzebestanden hebben alleen `sitetype`).
  let stKeuze = { type: keuze?.sitetype || null, doelgroep: keuze?.doelgroep || null, ook: Array.isArray(keuze?.ook) ? keuze.ook.filter((t) => TYPES[t]) : null, bevestigd: !!keuze?.sitetypeBevestigd };
  const stVoor = (k) => {
    const t = k.type || stAuto.type;
    const basis = t !== stAuto.type ? { ...stAuto, type: t, naam: TYPES[t].naam, uitleg: TYPES[t].uitleg, ook: (stAuto.ook || []).filter((x) => x !== t), signalen: ['door de keurder gekozen'], mogelijk: [] } : { ...stAuto };
    if (k.ook) basis.ook = k.ook.filter((x) => x !== t);
    basis.mogelijk = (basis.mogelijk || []).filter((m) => m.type !== t && !basis.ook.includes(m.type));
    return { ...basis, doelgroep: t === 'webshop' || basis.ook.includes('webshop') ? k.doelgroep || null : null, bevestigd: !!k.bevestigd, zekerheid: k.bevestigd ? 'bevestigd door de keurder' : basis.zekerheid };
  };
  let st = stVoor(stKeuze);
  let cases = pasKeuzeToe(maak(st), keuze);
  const zetType = (k) => {
    const oudeTypes = [st.type, ...(st.ook || [])].join();
    stKeuze = { type: k.type !== stAuto.type ? k.type : null, doelgroep: k.doelgroep, ook: k.ook, bevestigd: true }; st = stVoor(stKeuze);
    if ([st.type, ...st.ook].join() === oudeTypes) return;
    const oud = new Map(cases.map((c) => [c.sleutel, c.geautomatiseerd])); const eigen = cases.filter((c) => c.bron === 'eigen');
    cases = maak(st); for (const c of cases) if (oud.has(c.sleutel)) c.geautomatiseerd = oud.get(c.sleutel) && c.automatiseerbaar;
    cases = nummer([...cases, ...eigen]);
  };

  if (!interactief) { bewaarKeuze(keuzeFile, cases, stKeuze); return { cases, st }; }
  if (keuze && herkeuring && vraagHergebruik && st.bevestigd) {
    toon(cases, st, origin);
    if (await jaNee('\nDezelfde testcases als bij de vorige keuring gebruiken?', true)) { bewaarKeuze(keuzeFile, cases, stKeuze); return { cases, st }; }
  }
  // Het sitetype bepaalt welke klantreizen en wettelijke regels gelden: de keurder bevestigt het altijd eerst.
  if (!st.bevestigd) zetType(await kiesType(stAuto, st));

  for (;;) {
    toon(cases, st, origin);
    console.log(HULP);
    const a = await vraag('> ');
    if (a === null || a === '' || /^ok$/i.test(a)) break;
    if (/^s(top)?$/i.test(a)) return null;
    if (/^a$/i.test(a)) { cases.forEach((c) => { c.geautomatiseerd = c.automatiseerbaar; }); continue; }
    if (/^g$/i.test(a)) { cases.forEach((c) => { c.geautomatiseerd = false; }); continue; }
    if (/^v$/i.test(a)) { const eigen = cases.filter((c) => c.bron === 'eigen'); cases = nummer([...maak(st), ...eigen]); continue; }
    if (/^\+$/.test(a)) { const c = await eigenCase(origin); if (c) { if (cases.some((x) => x.sleutel === c.sleutel)) console.log('Die testcase staat er al.'); else cases = nummer([...cases, c]); } continue; }
    if (/^t$/i.test(a)) { zetType(await kiesType(stAuto, st)); continue; }
    let m = a.match(/^i\s*(\d+)$/i);
    if (m) { const c = cases[Number(m[1]) - 1]; if (c) console.log(`\n${c.id} ${c.titel}\n  Pagina: ${c.pagina}\n  Waarom: ${c.waarom}${c.let_op ? `\n  Let op: ${c.let_op}` : ''}`); await vraag('(Enter om verder te gaan) '); continue; }
    m = a.match(/^x\s*(\d+)$/i);
    if (m) { const c = cases[Number(m[1]) - 1]; if (c?.bron === 'eigen') cases = nummer(cases.filter((x) => x !== c)); else console.log('Alleen eigen testcases kunnen verwijderd worden; zet de andere uit.'); continue; }
    const nrs = new Set();
    for (const part of a.split(/[\s,;]+/)) { const r = part.match(/^(\d+)(?:-(\d+))?$/); if (!r) { nrs.clear(); break; } for (let i = Number(r[1]); i <= Number(r[2] || r[1]); i++) nrs.add(i); }
    if (!nrs.size) { console.log(`Onbekende opdracht: "${a}"`); continue; }
    for (const i of nrs) { const c = cases[i - 1]; if (!c) continue; if (!c.automatiseerbaar) { console.log(`${c.id} kan niet automatisch getest worden.`); continue; } c.geautomatiseerd = !c.geautomatiseerd; }
  }
  bewaarKeuze(keuzeFile, cases, stKeuze);
  return { cases, st };
}

module.exports = { kiesType, voorstelOok, goedkeuren, pasKeuzeToe, laadKeuze, PRIO, KEUZES };

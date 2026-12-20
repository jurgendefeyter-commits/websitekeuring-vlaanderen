// Stap 2b: de keurder keurt de voorgestelde testcases goed vóór de Playwright-run.
// Aan- of uitvinken, het sitetype corrigeren en eigen testcases toevoegen. De keuze wordt per domein
// bewaard in runs/<domein>/testcases-keuze.json, zodat een herkeuring dezelfde testcases gebruikt.
const fs = require('fs');
const { vraag, jaNee } = require('./vraag');
const { TYPES, typeNaam } = require('./sitetype');
const { prio } = require('./prio');

const PRIO = { hoog: 3, middel: 2, laag: 1 };

function laadKeuze(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

// stKeuze = { type, doelgroep, bevestigd }: wat de keurder over het sitetype besliste (type null = wat de tool herkende).
function bewaarKeuze(file, cases, stKeuze) {
  if (!file) return;
  const keuze = { bijgewerkt: new Date().toISOString(), sitetype: stKeuze?.type || null, doelgroep: stKeuze?.doelgroep || null, sitetypeBevestigd: !!stKeuze?.bevestigd,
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

function toon(cases, st, origin) {
  console.log(`\nSitetype: ${typeNaam(st)}${st.bevestigd ? ' · bevestigd' : st.zekerheid === 'waarschijnlijk' ? ' · waarschijnlijk, niet bevestigd' : ' · niet bevestigd'}${st.ook?.length ? `, ook ${st.ook.map((t) => TYPES[t].naam.toLowerCase()).join(', ')}` : ''}`);
  if (st.signalen?.length) console.log(`  Herkend aan: ${st.signalen.slice(0, 3).join('; ')}`);
  for (const m of st.mogelijk || []) console.log(`  Mogelijk ook ${TYPES[m.type].naam.toLowerCase()}: ${m.signalen.join('; ')}, maar geen mandje, productpagina of bestelknop gevonden.`);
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
const KEUZES = [
  { type: 'webshop', doelgroep: 'consumenten', tekst: 'Webshop (B2C): particulieren kopen online' },
  { type: 'webshop', doelgroep: 'bedrijven', tekst: 'Webshop (B2B): alleen bedrijven kopen online' },
  { type: 'reservatie', doelgroep: null, tekst: `${TYPES.reservatie.naam}: ${TYPES.reservatie.uitleg}` },
  { type: 'offerte', doelgroep: null, tekst: `${TYPES.offerte.naam}: ${TYPES.offerte.uitleg}` },
  { type: 'vitrine', doelgroep: null, tekst: `${TYPES.vitrine.naam}: ${TYPES.vitrine.uitleg} Ook een B2B-site met "request a demo".` },
];

// Vraagt de keurder het sitetype te bevestigen of te kiezen. Geeft { type, doelgroep } terug, of null bij Enter (niets gewijzigd).
async function kiesType(stAuto, st) {
  console.log(`\nWat voor site is dit? De tool herkende: ${stAuto.naam}${stAuto.zekerheid === 'waarschijnlijk' ? ' (waarschijnlijk)' : ''}.`);
  if (stAuto.signalen?.length) console.log(`  Herkend aan: ${stAuto.signalen.slice(0, 3).join('; ')}`);
  for (const m of stAuto.mogelijk || []) console.log(`  Mogelijk ${TYPES[m.type].naam.toLowerCase()}: ${m.signalen.join('; ')}. Geen mandje, productpagina of bestelknop gevonden.`);
  console.log(KEUZES.map((k, i) => `  ${i + 1}  ${k.tekst}`).join('\n'));
  const nu = KEUZES.findIndex((k) => k.type === st.type && (k.type !== 'webshop' || k.doelgroep === (st.doelgroep || 'consumenten')));
  for (;;) {
    const a = await vraag(`Keuze (1-${KEUZES.length}, Enter = ${nu + 1}, ${typeNaam({ ...st, doelgroep: st.type === 'webshop' ? st.doelgroep || 'consumenten' : null })}): `);
    if (a === null || a === '') return { type: KEUZES[nu].type, doelgroep: KEUZES[nu].doelgroep };
    const k = KEUZES[Number(a) - 1];
    if (k) return { type: k.type, doelgroep: k.doelgroep };
    console.log('Onbekende keuze.');
  }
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
  let stKeuze = { type: keuze?.sitetype || null, doelgroep: keuze?.doelgroep || null, bevestigd: !!keuze?.sitetypeBevestigd };
  const stVoor = (k) => {
    const t = k.type || stAuto.type;
    const basis = t !== stAuto.type ? { ...stAuto, type: t, naam: TYPES[t].naam, uitleg: TYPES[t].uitleg, ook: (stAuto.ook || []).filter((x) => x !== t), signalen: ['door de keurder gekozen'], mogelijk: [] } : { ...stAuto };
    return { ...basis, doelgroep: t === 'webshop' ? k.doelgroep || null : null, bevestigd: !!k.bevestigd, zekerheid: k.bevestigd ? 'bevestigd door de keurder' : basis.zekerheid };
  };
  let st = stVoor(stKeuze);
  let cases = pasKeuzeToe(maak(st), keuze);
  const zetType = (k) => {
    const oudType = st.type;
    stKeuze = { type: k.type !== stAuto.type ? k.type : null, doelgroep: k.doelgroep, bevestigd: true }; st = stVoor(stKeuze);
    if (st.type === oudType) return;
    const oud = new Map(cases.map((c) => [c.sleutel, c.geautomatiseerd])); const eigen = cases.filter((c) => c.bron === 'eigen');
    cases = maak(st); for (const c of cases) if (oud.has(c.sleutel) && c.type !== 'klantreis') c.geautomatiseerd = oud.get(c.sleutel) && c.automatiseerbaar;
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

module.exports = { goedkeuren, pasKeuzeToe, laadKeuze, PRIO, KEUZES };

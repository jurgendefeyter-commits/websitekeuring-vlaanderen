#!/usr/bin/env node
// Menu in de terminal: `npm start` (of dubbelklik op Websitekeuring.cmd in Windows).
const fs = require('fs'); const path = require('path'); const { spawn, spawnSync } = require('child_process');
const { vraag, jaNee, pauze, stop } = require('./vraag');
const { runKeuring, hostDirVan, vorigeRun, ROOT } = require('./keuring');
const { DEFAULT_INDEX } = require('./lekken');

const RUNS = path.join(ROOT, 'runs');
const SLEUTEL = path.join(ROOT, 'data', 'wordfence-sleutel.txt');
const fmt = (d) => new Date(d.replace(/T(\d\d)-(\d\d)-(\d\d)-(\d+)Z$/, 'T$1:$2:$3.$4Z')).toLocaleString('nl-BE', { dateStyle: 'medium', timeStyle: 'short' });

function domeinen() {
  if (!fs.existsSync(RUNS)) return [];
  return fs.readdirSync(RUNS).map((d) => {
    const dir = path.join(RUNS, d); const last = vorigeRun(dir);
    if (!last) return null;
    let url = null; try { url = JSON.parse(fs.readFileSync(path.join(dir, last, 'scan.json'), 'utf8')).startUrl; } catch { /* oud */ }
    let score = null; try { score = JSON.parse(fs.readFileSync(path.join(dir, last, 'scores.json'), 'utf8')).total; } catch { /* geen */ }
    return { naam: d, dir, last, url, score, aantal: fs.readdirSync(dir).filter((x) => fs.existsSync(path.join(dir, x, 'bevindingen.json'))).length };
  }).filter(Boolean).sort((a, b) => b.last.localeCompare(a.last));
}

async function kiesDomein(titel) {
  const lijst = domeinen();
  if (!lijst.length) { console.log('\nEr zijn nog geen keuringen. Kies eerst "Nieuwe keuring".'); return null; }
  console.log(`\n${titel}`);
  lijst.forEach((d, i) => console.log(`${String(i + 1).padStart(3)}  ${d.naam.padEnd(34)} laatste keuring ${fmt(d.last)}${d.score != null ? `, score ${d.score}` : ''} (${d.aantal}x gekeurd)`));
  const k = await vraag('Nummer (Enter = terug): ');
  return lijst[Number(k) - 1] || null;
}

async function opties() {
  const o = {};
  if (!(await jaNee('Standaardinstellingen gebruiken (100 pagina\'s, 300 ms tussen pagina\'s)?', true))) {
    o.maxPages = Number(await vraag('Hoogstens hoeveel pagina\'s? [100] ', '100')) || 100;
    o.vertraging = Number(await vraag('Wachttijd tussen pagina\'s in ms (hoger = zachter voor kleine servers)? [300] ', '300')) || 300;
    o.perSectie = Number(await vraag('Hoogstens hoeveel pagina\'s per sectie (bv. per /product/)? [25] ', '25')) || 25;
    o.extern = await jaNee('Ook links naar andere websites controleren?', false);
  }
  return o;
}

async function nieuweKeuring() {
  let url = await vraag('\nAdres van de website (bv. https://www.voorbeeld.be): ');
  if (!url) return;
  if (!/^https?:\/\//.test(url)) url = 'https://' + url;
  try { new URL(url); } catch { console.log('Dat is geen geldig adres.'); return; }
  if (!(await jaNee('Gaf de eigenaar toestemming om deze site te keuren?', false))) { console.log('Keur alleen sites waarvoor de eigenaar toestemming gaf.'); return; }
  if (vorigeRun(hostDirVan(url))) console.log('Deze site werd al eerder gekeurd: dit wordt een herkeuring.');
  await runKeuring(url, { ...(await opties()), interactief: true });
  await naKeuring(url);
}

async function herkeuring() {
  const d = await kiesDomein('Herkeuring: kies de site');
  if (!d) return;
  const url = d.url || await vraag(`Adres van ${d.naam}: `);
  if (!url) return;
  await runKeuring(url, { ...(await opties()), interactief: true });
  await naKeuring(url);
}

async function naKeuring(url) {
  const dir = hostDirVan(url); const last = vorigeRun(dir);
  if (last && await jaNee('Map met het rapport openen?', true)) openen(path.join(dir, last));
}

// Testcases nakijken zonder te testen: gebruikt de laatste scan van die site.
async function testcasesKiezen() {
  const d = await kiesDomein('Testcases kiezen voor de volgende keuring: kies de site');
  if (!d) return;
  const { identify } = require('./identify'); const { sitetype } = require('./sitetype'); const { goedkeuren } = require('./goedkeuren');
  const scan = JSON.parse(fs.readFileSync(path.join(d.dir, d.last, 'scan.json'), 'utf8'));
  console.log(`\nOp basis van de scan van ${fmt(d.last)}. De keuze geldt voor de volgende keuring of herkeuring van ${d.naam}.`);
  const r = await goedkeuren({ origin: scan.origin, stAuto: sitetype(scan), maak: (st) => identify(scan, st), keuzeFile: path.join(d.dir, 'testcases-keuze.json'), interactief: true, vraagHergebruik: false });
  if (r) console.log(`Bewaard: ${r.cases.filter((c) => c.geautomatiseerd).length} testcases gekozen voor ${d.naam}.`);
}

async function lekkenBijwerken() {
  let key = process.env.WORDFENCE_API_KEY || (fs.existsSync(SLEUTEL) ? fs.readFileSync(SLEUTEL, 'utf8').trim() : '');
  if (fs.existsSync(DEFAULT_INDEX)) console.log(`\nHuidige lekkendatabank: bijgewerkt op ${fs.statSync(DEFAULT_INDEX).mtime.toLocaleString('nl-BE')}.`);
  if (!key) {
    console.log('\nVoor de lekkendatabank is een gratis Wordfence-sleutel nodig (zie LEESMIJ, stap 3).');
    key = await vraag('Plak je Wordfence-sleutel (Enter = terug): ');
    if (!key) return;
    if (await jaNee('Sleutel op deze pc onthouden (in data\\wordfence-sleutel.txt, niet doorsturen)?', false)) { fs.mkdirSync(path.dirname(SLEUTEL), { recursive: true }); fs.writeFileSync(SLEUTEL, key); }
  }
  pauze();
  spawnSync(process.execPath, [path.join(__dirname, 'lekken.js')], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, WORDFENCE_API_KEY: key } });
}

function openen(p) {
  const cmd = process.platform === 'win32' ? ['explorer', [p]] : process.platform === 'darwin' ? ['open', [p]] : ['xdg-open', [p]];
  try { spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore' }).on('error', () => console.log(`Open zelf: ${p}`)).unref(); } catch { console.log(`Open zelf: ${p}`); }
}

async function rapporten() {
  const d = await kiesDomein('Rapporten: kies de site');
  if (!d) return;
  const runs = fs.readdirSync(d.dir).filter((x) => fs.existsSync(path.join(d.dir, x, 'bevindingen.json'))).sort().reverse();
  runs.forEach((r, i) => console.log(`${String(i + 1).padStart(3)}  ${fmt(r)}`));
  const k = await vraag('Welke keuring openen? [1] ', '1');
  const r = runs[Number(k) - 1]; if (r) openen(path.join(d.dir, r));
}

async function demo() {
  console.log('\nDe testsite draait op deze pc op http://localhost:4321 en bevat bewuste fouten.');
  console.log('  1  Vereniging (vitrinesite met contactformulier)\n  2  Webshop (slager met afhaling)\n  3  Offerteaanvragen (installateur)\n  4  Reservaties (restaurant)');
  const k = await vraag('Welke testsite? [1] ', '1');
  const type = { 2: 'webshop', 3: 'offerte', 4: 'reservatie' }[k] || null;
  const hersteld = await jaNee('De herstelde versie (zonder de meeste fouten)?', false);
  const args = [path.join(ROOT, 'testsite', 'server.js'), ...(type ? ['--type', type] : []), ...(hersteld ? ['--hersteld'] : [])];
  const site = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'] });
  await new Promise((r) => setTimeout(r, 800));
  try { await runKeuring('http://localhost:4321', { interactief: true }); } finally { site.kill(); }
}

function hulp() {
  console.log(`
Zo werkt een keuring
  1. De tool doorloopt de site zoals een bezoeker (alleen lezen, niets invullen of versturen).
  2. Ze herkent het soort site (webshop, reservaties, offerteaanvragen of vitrinesite)
     en stelt testcases voor, met vaste klantreizen voor dat soort site.
  3. Jij kijkt de testcases na: aan- of uitvinken, sitetype corrigeren, eigen testcases toevoegen.
  4. Playwright voert de gekozen testcases uit. Klantreizen stoppen altijd vlak vóór de laatste klik:
     nooit bestellen, betalen, reserveren of een formulier versturen. Een webshop-klantreis legt
     hoogstens één product in een winkelmandje.
  5. Je krijgt een technisch rapport en een samenvatting van één pagina, als HTML en PDF.
  Een herkeuring vergelijkt met de vorige keuring van dezelfde site en gebruikt dezelfde testcases.
Meer uitleg: LEESMIJ.md`);
}

const KEUZES = [
  ['Nieuwe keuring', nieuweKeuring],
  ['Herkeuring van een eerder gekeurde site', herkeuring],
  ['Testcases kiezen voor een site (zonder te testen)', testcasesKiezen],
  ['Rapporten openen', rapporten],
  ['Lekkendatabank bijwerken (Wordfence)', lekkenBijwerken],
  ['Uitproberen met de testsite', demo],
  ['Uitleg', hulp],
];

async function menu() {
  console.log('\n=== Websitekeuring ===');
  for (;;) {
    const db = fs.existsSync(DEFAULT_INDEX) ? Math.floor((Date.now() - fs.statSync(DEFAULT_INDEX).mtimeMs) / 86400000) : null;
    console.log(`\n${KEUZES.map(([t], i) => `  ${i + 1}  ${t}`).join('\n')}\n  0  Stoppen`);
    if (db === null) console.log('\n  Let op: de lekkendatabank is nog niet opgehaald (keuze 5).');
    else if (db > 7) console.log(`\n  Let op: de lekkendatabank is ${db} dagen oud (keuze 5).`);
    const k = await vraag('\nKeuze: ');
    if (k === null || k === '0' || /^s(top)?$/i.test(k)) break;
    const f = KEUZES[Number(k) - 1];
    if (!f) { console.log('Onbekende keuze.'); continue; }
    try { await f[1](); } catch (e) { console.error(`\nEr ging iets mis: ${e.message}`); }
  }
  stop();
}

if (require.main === module || process.argv[1]?.endsWith('keuring.js')) menu().then(() => process.exit(0));
module.exports = { menu };

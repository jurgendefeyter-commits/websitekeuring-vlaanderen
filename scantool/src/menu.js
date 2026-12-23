#!/usr/bin/env node
// Menu in de terminal: `npm start` (of dubbelklik op Websitekeuring.cmd in Windows).
const fs = require('fs'); const path = require('path'); const { spawn, spawnSync } = require('child_process');
const { vraag, jaNee, pauze, stop } = require('./vraag');
const { STANDAARD, runKeuring, hostDirVan, vorigeRun, ROOT } = require('./keuring');
const { DEFAULT_INDEX } = require('./lekken');

const RUNS = path.join(ROOT, 'runs');
const SLEUTEL = path.join(ROOT, 'data', 'wordfence-sleutel.txt');
let veilig = true; let portaal = false; // gekozen bij opstart
const fmt = (d) => new Date(d.replace(/T(\d\d)-(\d\d)-(\d\d)-(\d+)Z$/, 'T$1:$2:$3.$4Z')).toLocaleString('nl-BE', { dateStyle: 'medium', timeStyle: 'short' });

function domeinen() {
  if (!fs.existsSync(RUNS)) return [];
  return fs.readdirSync(RUNS).map((d) => {
    const dir = path.join(RUNS, d); const last = vorigeRun(dir);
    if (!last) return null;
    let url = null; try { url = JSON.parse(fs.readFileSync(path.join(dir, last, 'scan.json'), 'utf8')).startUrl; } catch { /* oud */ }
    let score = null; try { score = JSON.parse(fs.readFileSync(path.join(dir, last, 'scores.json'), 'utf8')).total; } catch { /* geen */ }
    let modus = null; try { modus = JSON.parse(fs.readFileSync(path.join(dir, last, 'scan.json'), 'utf8')).modus; } catch { /* oud */ }
    return { naam: d, dir, last, url, score, portaal: modus === 'portaal', aantal: fs.readdirSync(dir).filter((x) => fs.existsSync(path.join(dir, x, 'bevindingen.json'))).length };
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
  const std = STANDAARD[veilig ? 'veilig' : 'uitgebreid']; const d = { p: std.maxPages, v: std.vertraging, s: std.perSectie };
  if (!(await jaNee(`Standaardinstellingen gebruiken (${d.p} pagina's, ${d.v} ms tussen pagina's)?`, true))) {
    o.maxPages = Number(await vraag(`Hoogstens hoeveel pagina's? [${d.p}] `, String(d.p))) || d.p;
    o.vertraging = Math.max(veilig ? 1000 : 0, Number(await vraag(`Wachttijd tussen pagina's in ms (hoger = zachter voor kleine servers)? [${d.v}] `, String(d.v))) || d.v);
    o.perSectie = Number(await vraag(`Hoogstens hoeveel pagina's per sectie (bv. per /product/)? [${d.s}] `, String(d.s))) || d.s;
    if (!veilig) o.extern = await jaNee('Ook links naar andere websites controleren?', false);
  }
  return { ...o, veilig };
}

async function nieuweKeuring() {
  let url = await vraag(portaal ? '\nAdres van de portal, liefst het eerste scherm na het aanmelden (bv. https://dev.voorbeeld.be/app): ' : '\nAdres van de website (bv. https://www.voorbeeld.be): ');
  if (!url) return;
  if (!/^https?:\/\//.test(url)) url = 'https://' + url;
  try { new URL(url); } catch { console.log('Dat is geen geldig adres.'); return; }
  if (!(await jaNee('Gaf de eigenaar toestemming om deze site te keuren?', false))) { console.log('Keur alleen sites waarvoor de eigenaar toestemming gaf.'); return; }
  if (portaal) return portalKeuring(url);
  if (vorigeRun(hostDirVan(url))) console.log('Deze site werd al eerder gekeurd: dit wordt een herkeuring.');
  await naKeuring(url, await runKeuring(url, { ...(await opties()), interactief: true }));
}

async function portalKeuring(url) {
  if (vorigeRun(hostDirVan(url, true))) console.log('Deze portal werd al eerder gekeurd: dit wordt een herkeuring.');
  const r = await require('./portaal').runPortaal(url, { interactief: true });
  if (r && await jaNee('Map met het rapport openen?', true)) openen(r.runDir);
}

async function herkeuring() {
  const d = await kiesDomein('Herkeuring: kies de site');
  if (!d) return;
  const url = d.url || await vraag(`Adres van ${d.naam}: `);
  if (!url) return;
  if (d.portaal) return portalKeuring(url); // een portal blijft een portalkeuring, welke versie ook gekozen is
  await naKeuring(url, await runKeuring(url, { ...(await opties()), interactief: true }));
}

async function naKeuring(url, r) {
  // Tijdens de keuring overgeschakeld naar de portalkeuring: dan staat het rapport in een andere map.
  if (r?.portaal) { if (await jaNee('Map met het rapport openen?', true)) openen(r.runDir); return; }
  const dir = hostDirVan(url); const last = vorigeRun(dir);
  if (last && await jaNee('Map met het rapport openen?', true)) openen(path.join(dir, last));
}

// Testcases nakijken zonder te testen: gebruikt de laatste scan van die site.
async function testcasesKiezen() {
  const d = await kiesDomein('Testcases kiezen voor de volgende keuring: kies de site');
  if (!d) return;
  if (d.portaal) { console.log('Bij een portalkeuring kies je de schermen tijdens de keuring zelf.'); return; }
  const { identify } = require('./identify'); const { sitetype } = require('./sitetype'); const { goedkeuren } = require('./goedkeuren');
  const scan = JSON.parse(fs.readFileSync(path.join(d.dir, d.last, 'scan.json'), 'utf8'));
  console.log(`\nOp basis van de scan van ${fmt(d.last)}. De keuze geldt voor de volgende keuring of herkeuring van ${d.naam}.`);
  const r = await goedkeuren({ origin: scan.origin, stAuto: sitetype(scan), maak: (st) => identify(scan, st, { veilig }), keuzeFile: path.join(d.dir, 'testcases-keuze.json'), interactief: true, vraagHergebruik: false });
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
  console.log('  1  Vereniging (company website met contactformulier)\n  2  Webshop (slager met afhaling)\n  3  Quote request website (installateur)\n  4  Booking website (restaurant)\n  5  Portal met login (portalkeuring)\n  6  Content website (blog)\n  7  Landing page\n  8  Portfolio');
  const k = await vraag('Welke testsite? [1] ', '1');
  const type = { 2: 'webshop', 3: 'offerte', 4: 'reservatie', 6: 'inhoud', 7: 'landing', 8: 'portfolio' }[k] || null;
  const hersteld = await jaNee('De herstelde versie (zonder de meeste fouten)?', false);
  if (k === '5') {
    console.log('\nMeld je aan met de testgegevens die op het aanmeldscherm staan.');
    const p = spawn(process.execPath, [path.join(ROOT, 'testsite', 'portaal.js'), ...(hersteld ? ['--hersteld'] : [])], { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'] });
    await new Promise((r) => setTimeout(r, 800));
    try { await portalKeuring('http://localhost:4322/app/map'); } finally { p.kill(); }
    return;
  }
  const args = [path.join(ROOT, 'testsite', 'server.js'), ...(type ? ['--type', type] : []), ...(hersteld ? ['--hersteld'] : [])];
  const site = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'] });
  await new Promise((r) => setTimeout(r, 800));
  try { await runKeuring('http://localhost:4321', { interactief: true, veilig }); } finally { site.kill(); }
}

function hulp() {
  console.log(`
Zo werkt een keuring
  1. De tool doorloopt de site zoals een bezoeker (alleen lezen, niets invullen of versturen).
  2. Ze herkent het soort site (webshop, booking website, quote request website, content website,
     landing page, portfolio of company website). Jij bevestigt het hoofdtype en de extra types.
     Ze stelt testcases voor, met vaste klantreizen voor dat soort site.
  3. Jij kijkt de testcases na: aan- of uitvinken, sitetype corrigeren, eigen testcases toevoegen.
  In de veilige versie leest de tool alleen wat een bezoeker ziet: geen gevoelige adressen,
  geen lege formulieren, niets in een mandje, en een trage crawl.
  4. Playwright voert de gekozen testcases uit. Klantreizen stoppen altijd vlak vóór de laatste klik:
     nooit bestellen, betalen, reserveren of een formulier versturen. Een webshop-klantreis legt
     hoogstens één product in een winkelmandje (alleen in de uitgebreide versie).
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
  ['Andere versie kiezen (veilig, uitgebreid of portal)', kiesVersie],
];

async function kiesVersie() {
  console.log(`
Kies de versie:
  1  Veilige versie (aanbevolen zonder beroepsverzekering)
     Leest alleen wat een gewone bezoeker ziet. Trage crawl (1 pagina per seconde, hoogstens 50).
     Geen gevoelige adressen (/.env, /wp-login.php ...), geen lege formulieren, niets in een mandje.
  2  Uitgebreide versie
     Alles uit de veilige versie, plus: gevoelige adressen en inlogpagina's opvragen, lege formulieren
     indienen om te zien of ze geweigerd worden, en in een webshop één product in het mandje leggen.
     Alleen met schriftelijke toestemming van de eigenaar.
  3  Portalkeuring (webapp achter een login)
     Je meldt je zelf aan in een browservenster. Daarna opent de tool de schermen uit het menu en
     kijkt alleen: opslaan, verwijderen of iets versturen is geblokkeerd.`);
  const k = await vraag('Keuze [1]: ', '1');
  if (k === null) return;
  portaal = k === '3';
  if (k === '2') veilig = !(await jaNee('Gaf de eigenaar schriftelijk toestemming voor de uitgebreide versie?', false));
  else veilig = true;
  console.log(`\nGekozen: ${portaal ? 'PORTALKEURING' : `${veilig ? 'VEILIGE' : 'UITGEBREIDE'} versie`}.`);
}

async function menu() {
  console.log('\n=== Websitekeuring ===');
  await kiesVersie();
  for (;;) {
    console.log(`\n--- ${portaal ? 'Portalkeuring' : veilig ? 'Veilige versie' : 'UITGEBREIDE versie'} ---`);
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

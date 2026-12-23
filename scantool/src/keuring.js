#!/usr/bin/env node
// Gebruik: node src/keuring.js <url> [--uitgebreid] [--max-paginas 100] [--extern] [--vertraging 300] [--per-sectie 25] [--geen-vragen]
//        node src/keuring.js <url> --portaal [--actief | --alleen-kijken] [--actief-hosts host1,host2] [--zonder-schermlezers]   (webapp achter een login; je meldt je zelf aan, zie portaal.js)
// Standaard de veilige versie; --uitgebreid voor de volledige keuring.
// Doet scan -> sitetype en testcases -> goedkeuren -> Playwright-tests -> rapport, en vergelijkt met de vorige keuring.
// Zonder url (of via `npm start`) opent het menu.
const fs = require('fs'); const path = require('path'); const { pathToFileURL } = require('url'); const { spawnSync } = require('child_process');
const { scan } = require('./scan'); const { security } = require('./security'); const { identify } = require('./identify'); const { sitetype } = require('./sitetype');
const { goedkeuren } = require('./goedkeuren'); const vraag = require('./vraag');
const { testResults, buildFindings, compare } = require('./findings'); const { renderReport } = require('./report'); const { renderSummary } = require('./summary');

const ROOT = path.resolve(__dirname, '..');
// Een portalkeuring krijgt een eigen map, zodat ze niet vergeleken wordt met een gewone keuring van hetzelfde adres.
const hostDirVan = (url, portaal = false) => path.join(ROOT, 'runs', new URL(url).host.replace(/[:]/g, '_') + (portaal ? '_portaal' : ''));
const vorigeRun = (hostDir, behalve) => (fs.existsSync(hostDir) ? fs.readdirSync(hostDir).filter((d) => d !== behalve && fs.existsSync(path.join(hostDir, d, 'bevindingen.json'))).sort().pop() : null);

async function writeSummary(runDir, data, naam = { html: 'samenvatting.html', pdf: 'samenvatting.pdf', scores: 'scores.json' }) {
  const { chromium } = require('playwright'); const b = await chromium.launch();
  const p = await b.newPage();
  // De samenvatting moet op één A4 passen. Past ze niet, dan komen er minder punten apart in de tabel
  // (de rest staat samen op de laatste regel en volledig in het technische rapport).
  for (let max = 5; max >= 2; max--) {
    const { html, scores } = renderSummary({ ...data, maxActies: max });
    fs.writeFileSync(path.join(runDir, naam.html), html);
    if (naam.scores) fs.writeFileSync(path.join(runDir, naam.scores), JSON.stringify(scores, null, 2));
    await p.goto(pathToFileURL(path.resolve(runDir, naam.html)).href);
    const teVeel = await p.evaluate(() => { const pg = document.querySelector('.page'); return pg.scrollHeight - pg.clientHeight; });
    if (teVeel <= 0) break;
  }
  await p.pdf({ path: path.join(runDir, naam.pdf), format: 'A4', printBackground: true, pageRanges: '1', displayHeaderFooter: false }); await b.close();
}

// Technisch rapport als PDF. Zo hoeft niemand het via de browser af te drukken: die zet anders
// het lokale bestandspad (met de gebruikersnaam) en de datum in de kop- en voettekst.
// schaal: een portalrapport heeft brede tabellen en wordt op 80% gedrukt (de pagina is dan 860 px breed in plaats van 688).
// Zonder vaste schaal verkleint de browser zelf zodra iets te breed is, en snijdt hij af wat dan nog niet past.
async function writeReportPdf(runDir, html = 'rapport.html', pdf = 'rapport.pdf', schaal = 1) {
  const { chromium } = require('playwright'); const b = await chromium.launch();
  const p = await b.newPage(); await p.goto(pathToFileURL(path.resolve(runDir, html)).href);
  await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  // Alleen een paginanummer onderaan: de standaardkop van de browser zou het lokale pad en de datum tonen.
  await p.pdf({ path: path.join(runDir, pdf), format: 'A4', printBackground: true, preferCSSPageSize: true, scale: schaal, displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;text-align:center;font-size:8px;color:#8a92a3"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' }); await b.close();
}

// Hoe zacht de scan loopt als er niets gevraagd is. Eén plek, zodat het menu en de opdrachtregel hetzelfde doen.
const STANDAARD = { veilig: { maxPages: 50, vertraging: 1000, perSectie: 10 }, uitgebreid: { maxPages: 100, vertraging: 300, perSectie: 25 } };

// De opties van de opdrachtregel. Wat niet (of niet als getal) opgegeven is, blijft weg: dan geldt STANDAARD van de gekozen versie.
function cliOpties(args) {
  const getal = (naam) => { const i = args.indexOf(naam); const n = i >= 0 && args[i + 1] !== undefined ? Number(args[i + 1]) : NaN; return Number.isFinite(n) && n >= 0 ? n : undefined; };
  return { maxPages: getal('--max-paginas'), vertraging: getal('--vertraging'), perSectie: getal('--per-sectie'),
    extern: args.includes('--extern'), interactief: args.includes('--geen-vragen') ? false : undefined, veilig: !args.includes('--uitgebreid') };
}
function scanOpties(o = {}) {
  const veilig = o.veilig !== false; const std = STANDAARD[veilig ? 'veilig' : 'uitgebreid'];
  return { maxPages: o.maxPages || std.maxPages, external: veilig ? false : !!o.extern, delayMs: o.vertraging ?? std.vertraging, sectionCap: o.perSectie || std.perSectie, maxLinkChecks: veilig ? 100 : null };
}

async function runKeuring(url, o = {}) {
  const hostDir = hostDirVan(url);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const runDir = path.join(hostDir, stamp); fs.mkdirSync(runDir, { recursive: true });
  const previous = vorigeRun(hostDir, stamp);
  const interactief = o.interactief ?? vraag.interactief();
  const veilig = o.veilig !== false; // standaard de veilige versie
  const modus = veilig ? 'veilig' : 'uitgebreid';

  console.log(`${veilig ? 'VEILIGE VERSIE: leest alleen wat een bezoeker ziet, trage crawl, geen lege formulieren, niets in een mandje.' : 'UITGEBREIDE VERSIE: ook gevoelige adressen, lege formulieren en één product in een mandje.'}`);
  console.log(`1/5 Scan van ${url}`);
  const result = await scan(url, { ...scanOpties(o),
    onFase: (t) => console.log(`   ${t}`), onExterneLink: (l) => console.log(`   [extern] ${l.oordeel}${['ongepast', 'geparkeerd', 'ander-domein'].includes(l.oordeel) ? ' !' : ''} ${l.doel}`),
    onPage: (p, n, q) => console.log(`   [${n}] ${p.status || 'fout'} ${p.loadMs}ms ${p.url}${q ? ` (nog ${q} in wachtrij)` : ''}`) });
  console.log('   Passieve securitycontroles');
  result.modus = modus;
  result.security = await security(result, { veilig });
  result.security.meldingen.forEach((m) => console.log(`   [${m.ernst}] ${m.titel}`));
  const dringend = [...result.security.meldingen.filter((m) => m.dringend).map((m) => m.titel),
    ...(result.externeLinks?.links || []).filter((l) => l.oordeel === 'ongepast').map((l) => `Link naar ${l.doel} leidt naar ${l.naam} (vanaf ${l.refs[0]?.from})`)];
  if (dringend.length) console.log(`\n   !! DEZELFDE DAG MELDEN aan de eigenaar (niet wachten op het rapport):\n${dringend.map((t) => `      - ${t}`).join('\n')}\n`);

  console.log('2/5 Sitetype en testcases');
  const stAuto = sitetype(result);
  console.log(`   Sitetype: ${stAuto.naam} (${stAuto.zekerheid})${stAuto.signalen.length ? ` - ${stAuto.signalen.slice(0, 2).join('; ')}` : ''}`);
  if (stAuto.aanmeldscherm) {
    console.log('   Deze site bestaat vooral uit een aanmeldscherm. Wat erachter zit, ziet deze keuring niet; daarvoor dient de portalkeuring.');
    if (interactief && await vraag.jaNee('   Overschakelen naar de portalkeuring? Alleen als de eigenaar daar toestemming voor gaf; je meldt je dan zelf aan.', false)) {
      try { fs.rmdirSync(runDir); } catch { /* niet leeg: laten staan */ } // er is nog niets in bewaard
      const r = await require('./portaal').runPortaal(url, { interactief: true });
      return r ? { ...r, portaal: true } : null;
    }
  }
  console.log('3/5 Testcases goedkeuren');
  const keuze = await goedkeuren({ origin: result.origin, stAuto, maak: (st) => identify(result, st, { veilig }), keuzeFile: path.join(hostDir, 'testcases-keuze.json'),
    interactief, herkeuring: !!previous, vraagHergebruik: o.vraagHergebruik !== false });
  if (!keuze) { console.log('Gestopt zonder te testen. De scan staat in ' + runDir); fs.writeFileSync(path.join(runDir, 'scan.json'), JSON.stringify(result, null, 2)); return null; }
  const { cases, st } = keuze;
  result.sitetype = st;
  fs.writeFileSync(path.join(runDir, 'scan.json'), JSON.stringify(result, null, 2));
  fs.writeFileSync(path.join(runDir, 'testcases.json'), JSON.stringify(cases, null, 2));
  if (!interactief) cases.forEach((c) => console.log(`   ${c.id} [${c.prioriteit}] ${c.titel}${c.geautomatiseerd ? '  <- wordt uitgevoerd' : ''}`));

  console.log('4/5 Playwright-tests');
  vraag.pauze();
  const trFile = path.join(runDir, 'testresultaten.json');
  if (cases.some((c) => c.geautomatiseerd)) {
    spawnSync(process.execPath, [require.resolve('@playwright/test/cli'), 'test'], { cwd: ROOT, stdio: 'inherit',
      env: { ...process.env, KEURING_RUN_DIR: runDir, KEURING_CASES: path.join(runDir, 'testcases.json') } });
  } else console.log('   Geen testcases gekozen.');
  const tests = fs.existsSync(trFile) ? testResults(JSON.parse(fs.readFileSync(trFile, 'utf8'))) : [];

  console.log('5/5 Rapport');
  const findings = buildFindings(result, cases, tests, runDir);
  fs.writeFileSync(path.join(runDir, 'bevindingen.json'), JSON.stringify(findings, null, 2));
  const prevFindings = previous ? JSON.parse(fs.readFileSync(path.join(hostDir, previous, 'bevindingen.json'), 'utf8')) : null;
  const prevScan = previous ? JSON.parse(fs.readFileSync(path.join(hostDir, previous, 'scan.json'), 'utf8')) : null;
  // De vorige keuring kende het blok Privacy en wettelijk (of de herroepingsknop) nog niet: die meldingen zijn dan niet "nieuw".
  const compared = compare(findings, prevFindings, { veilig, nieuweControles: prevScan && !prevScan.wettelijk ? /^wet\|/ : prevScan && prevScan.wettelijk.herroepKnop === undefined ? /^wet\|herroepingsknop$/ : null });
  if (compared.overgeslagen?.length) console.log(`   ${compared.overgeslagen.length} meldingen van de vorige keuring zijn in de veilige versie niet opnieuw gecontroleerd.`);
  fs.writeFileSync(path.join(runDir, 'rapport.html'), renderReport({ scan: result, cases, tests, compared, previousRun: prevScan?.scannedAt, unchecked: findings.unchecked, vorigeModus: prevScan ? (prevScan.modus || 'uitgebreid') : null }));
  // Een score van een andere versie (veilig of uitgebreid) is niet vergelijkbaar.
  const zelfdeModus = prevScan && (prevScan.modus || 'uitgebreid') === modus;
  // Scores van voor het blok Privacy en wettelijk gebruikten andere gewichten: dan geen verschil tonen.
  const prevScores = zelfdeModus && prevScan.wettelijk && fs.existsSync(path.join(hostDir, previous, 'scores.json')) ? JSON.parse(fs.readFileSync(path.join(hostDir, previous, 'scores.json'), 'utf8')) : null;
  await writeSummary(runDir, { scan: result, findings, tests, cases, previousScores: prevScores });
  await writeReportPdf(runDir);
  console.log(`\nKlaar. ${findings.length} bevindingen${previous ? `, ${compared.fixed.length} hersteld sinds vorige keuring` : ''}.`);
  console.log(`Rapport: ${path.join(runDir, 'rapport.html')} (en rapport.pdf)`);
  console.log(`Samenvatting zaakvoerder: ${path.join(runDir, 'samenvatting.pdf')}`);
  return { runDir, findings, tests, cases, st };
}
module.exports = { STANDAARD, cliOpties, scanOpties, writeSummary, writeReportPdf, runKeuring, hostDirVan, vorigeRun, ROOT };

if (require.main === module) {
  const args = process.argv.slice(2);
  const url = args.find((a) => /^https?:\/\//.test(a));
  const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
  if (!url) {
    if (args.length) { console.error('Gebruik: node src/keuring.js <url> [--uitgebreid] [--max-paginas 50] [--extern] [--vertraging 1000] [--per-sectie 10] [--geen-vragen]\nOf zonder url voor het menu: npm start'); process.exit(1); }
    require('./menu');
  } else if (args.includes('--portaal')) {
    // --actief: ook de drie actieve controles (leesvragen zonder aanmelding, vreemde herkomst, afmelden). --alleen-kijken: niet vragen.
    // --zonder-schermlezers: de eigenaar ondersteunt bewust geen schermlezers; die punten staan apart en tellen niet mee (onthouden per portal).
    // --actief-hosts a,b: andere hosts dan die van de portal waarop de actieve controles mogen (bevestigde testomgevingen).
    require('./portaal').runPortaal(url, { maxPages: Number(opt('--max-paginas', 50)), vertraging: Math.max(500, Number(opt('--vertraging', 1000))),
      schermlezers: require('./instellingen').uitVlag(args),
      ...(args.includes('--actief') ? { actief: true } : args.includes('--alleen-kijken') ? { actief: false } : {}), ...(opt('--actief-hosts') ? { actiefHosts: opt('--actief-hosts').split(',').map((x) => x.trim()).filter(Boolean) } : {}) })
      .then(() => { vraag.stop(); }).catch((e) => { console.error(`Er ging iets mis: ${e.message}`); process.exit(1); });
  } else {
    runKeuring(url, cliOpties(args))
      .then(() => { vraag.stop(); }).catch((e) => { console.error(e); process.exit(1); });
  }
}

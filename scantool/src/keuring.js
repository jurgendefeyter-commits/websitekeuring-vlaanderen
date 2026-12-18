#!/usr/bin/env node
// Gebruik: node src/keuring.js <url> [--max-paginas 100] [--extern] [--vertraging 300]
// Doet scan -> testcases -> Playwright-tests -> rapport, en vergelijkt met de vorige keuring.
const fs = require('fs'); const path = require('path'); const { pathToFileURL } = require('url'); const { spawnSync } = require('child_process');
const { scan } = require('./scan'); const { security } = require('./security'); const { identify } = require('./identify');
const { testResults, buildFindings, compare } = require('./findings'); const { renderReport } = require('./report'); const { renderSummary } = require('./summary');

const args = process.argv.slice(2);
const url = args.find((a) => /^https?:\/\//.test(a));
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
if (!url && require.main === module) { console.error('Gebruik: node src/keuring.js <url> [--max-paginas 100] [--extern] [--vertraging 300] [--per-sectie 25]'); process.exit(1); }

async function writeSummary(runDir, data) {
  const { html, scores } = renderSummary(data);
  fs.writeFileSync(path.join(runDir, 'samenvatting.html'), html);
  fs.writeFileSync(path.join(runDir, 'scores.json'), JSON.stringify(scores, null, 2));
  const { chromium } = require('playwright'); const b = await chromium.launch();
  const p = await b.newPage(); await p.goto(pathToFileURL(path.resolve(runDir, 'samenvatting.html')).href);
  await p.pdf({ path: path.join(runDir, 'samenvatting.pdf'), format: 'A4', printBackground: true, pageRanges: '1', displayHeaderFooter: false }); await b.close();
}

// Technisch rapport als PDF. Zo hoeft niemand het via de browser af te drukken: die zet anders
// het lokale bestandspad (met de gebruikersnaam) en de datum in de kop- en voettekst.
async function writeReportPdf(runDir) {
  const { chromium } = require('playwright'); const b = await chromium.launch();
  const p = await b.newPage(); await p.goto(pathToFileURL(path.resolve(runDir, 'rapport.html')).href);
  await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await p.pdf({ path: path.join(runDir, 'rapport.pdf'), format: 'A4', printBackground: true, displayHeaderFooter: false, preferCSSPageSize: true }); await b.close();
}
module.exports = { writeSummary, writeReportPdf };

if (require.main === module) (async () => {
  const root = path.resolve(__dirname, '..');
  const hostDir = path.join(root, 'runs', new URL(url).host.replace(/[:]/g, '_'));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const runDir = path.join(hostDir, stamp); fs.mkdirSync(runDir, { recursive: true });
  const previous = fs.existsSync(hostDir) ? fs.readdirSync(hostDir).filter((d) => d !== stamp && fs.existsSync(path.join(hostDir, d, 'bevindingen.json'))).sort().pop() : null;

  console.log(`1/4 Scan van ${url}`);
  const result = await scan(url, { maxPages: Number(opt('--max-paginas', 100)), external: args.includes('--extern'), delayMs: Number(opt('--vertraging', 300)), sectionCap: Number(opt('--per-sectie', 25)),
    onPage: (p, n, q) => console.log(`   [${n}] ${p.status || 'fout'} ${p.loadMs}ms ${p.url}${q ? ` (nog ${q} in wachtrij)` : ''}`) });
  console.log('   Passieve securitycontroles');
  result.security = await security(result);
  result.security.meldingen.forEach((m) => console.log(`   [${m.ernst}] ${m.titel}`));
  const dringend = result.security.meldingen.filter((m) => m.dringend);
  if (dringend.length) console.log(`\n   !! DEZELFDE DAG MELDEN aan de eigenaar (niet wachten op het rapport):\n${dringend.map((m) => `      - ${m.titel}`).join('\n')}\n`);
  fs.writeFileSync(path.join(runDir, 'scan.json'), JSON.stringify(result, null, 2));

  console.log('2/4 Testcases afleiden');
  const cases = identify(result);
  fs.writeFileSync(path.join(runDir, 'testcases.json'), JSON.stringify(cases, null, 2));
  cases.forEach((c) => console.log(`   ${c.id} [${c.prioriteit}] ${c.titel}${c.geautomatiseerd ? '  <- wordt uitgevoerd' : ''}`));

  console.log('3/4 Playwright-tests');
  spawnSync(process.execPath, [require.resolve('@playwright/test/cli'), 'test'], { cwd: root, stdio: 'inherit',
    env: { ...process.env, KEURING_RUN_DIR: runDir, KEURING_CASES: path.join(runDir, 'testcases.json') } });
  const trFile = path.join(runDir, 'testresultaten.json');
  const tests = fs.existsSync(trFile) ? testResults(JSON.parse(fs.readFileSync(trFile, 'utf8'))) : [];

  console.log('4/4 Rapport');
  const findings = buildFindings(result, cases, tests, runDir);
  fs.writeFileSync(path.join(runDir, 'bevindingen.json'), JSON.stringify(findings, null, 2));
  const prevFindings = previous ? JSON.parse(fs.readFileSync(path.join(hostDir, previous, 'bevindingen.json'), 'utf8')) : null;
  const prevScan = previous ? JSON.parse(fs.readFileSync(path.join(hostDir, previous, 'scan.json'), 'utf8')) : null;
  const compared = compare(findings, prevFindings);
  fs.writeFileSync(path.join(runDir, 'rapport.html'), renderReport({ scan: result, cases, tests, compared, previousRun: prevScan?.scannedAt, unchecked: findings.unchecked }));
  const prevScores = previous && fs.existsSync(path.join(hostDir, previous, 'scores.json')) ? JSON.parse(fs.readFileSync(path.join(hostDir, previous, 'scores.json'), 'utf8')) : null;
  await writeSummary(runDir, { scan: result, findings, tests, cases, previousScores: prevScores });
  await writeReportPdf(runDir);
  console.log(`\nKlaar. ${findings.length} bevindingen${previous ? `, ${compared.fixed.length} hersteld sinds vorige keuring` : ''}.`);
  console.log(`Rapport: ${path.join(runDir, 'rapport.html')} (en rapport.pdf)`);
  console.log(`Samenvatting zaakvoerder: ${path.join(runDir, 'samenvatting.pdf')}`);
})().catch((e) => { console.error(e); process.exit(1); });

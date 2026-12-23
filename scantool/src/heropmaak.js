// Maakt de rapporten van een bewaarde portalkeuring opnieuw op met de huidige versie van de tool, zonder de portal
// opnieuw te bezoeken en dus zonder aanmelden. Gebruik: npm run heropmaak -- <map met scan.json> [--naar <map>]
// Met --zonder-schermlezers staan de punten die alleen voor schermlezers gelden apart en tellen ze niet mee (wordt onthouden).
// Wat de oude scan niet bewaarde (bv. de plaats van een fout in de code of de tijd bij wisselen), kan niet verschijnen.
const fs = require('fs'); const path = require('path');
const { rapporteer, schoonAdres, schoonUrl } = require('./portaal'); const INST = require('./instellingen');

// Een scan van een oudere versie naar de huidige vorm brengen.
function bijwerken(scan) {
  for (const p of scan.pages) {
    p.foutDetails = p.foutDetails || []; p.apiTijden = p.apiTijden || []; p.apiFouten = p.apiFouten || []; p.geblokkeerd = p.geblokkeerd || []; p.eigenNetwerk = p.eigenNetwerk || [];
    // Oudere scans bewaarden het volledige adres van een mislukt verzoek: opschonen, en het adres van de API-fout opnieuw afleiden
    // (een technisch woord met een cijfer, zoals g4s, werd vroeger ":id").
    const ruw = (p.failedResources || []).filter((r) => r.status >= 400 && ['xhr', 'fetch'].includes(r.type));
    p.apiFouten = p.apiFouten.map((a, i) => { const r = ruw.filter((x) => x.status === a.status)[p.apiFouten.slice(0, i).filter((x) => x.status === a.status).length];
      try { return r ? { ...a, adres: schoonAdres(r.url, scan.origin) } : a; } catch { return a; } });
    p.failedResources = (p.failedResources || []).map((r) => { try { return { ...r, url: schoonUrl(r.url) }; } catch { return r; } });
    p.pageErrors = (p.pageErrors || []).map((t) => t.replace(' (zie de console op dit scherm)', ''));
  }
  return scan;
}

async function heropmaak(bron, naar, { schermlezers } = {}) {
  const scan = bijwerken(JSON.parse(fs.readFileSync(path.join(bron, 'scan.json'), 'utf8')));
  if (scan.modus !== 'portaal') throw new Error('Heropmaken kan alleen voor een portalkeuring.');
  const hostDir = path.dirname(path.resolve(naar)); const runDir = path.resolve(naar);
  // Vergelijken met de keuring vóór de bron, als die in dezelfde map staat.
  const zelfdePortal = (d) => { try { const s = JSON.parse(fs.readFileSync(path.join(hostDir, d, 'scan.json'), 'utf8')); return s.modus === 'portaal' && s.origin === scan.origin; } catch { return false; } };
  const eerder = path.dirname(path.resolve(bron)) !== hostDir ? null
    : fs.readdirSync(hostDir).filter((d) => d < path.basename(path.resolve(bron)) && fs.existsSync(path.join(hostDir, d, 'bevindingen.json')) && zelfdePortal(d)).sort().pop() || null;
  fs.mkdirSync(runDir, { recursive: true });
  if (schermlezers !== undefined) INST.bewaar(hostDir, { schermlezers: schermlezers ? INST.WEL : INST.NIET });
  const r = await rapporteer(scan, { hostDir, runDir, previous: eerder });
  console.log(`Opnieuw opgemaakt: ${r.findings.length} bevindingen.\nRapport: ${path.join(runDir, 'rapport.pdf')}\nSamenvatting: ${path.join(runDir, 'samenvatting.pdf')}\nTickets: ${path.join(runDir, 'bevindingen.csv')}\nEngels: report-en.pdf, summary-en.pdf en findings-en.csv in dezelfde map`);
  return r;
}
module.exports = { heropmaak, bijwerken };

if (require.main === module) {
  const args = process.argv.slice(2); const bron = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--naar');
  const i = args.indexOf('--naar');
  if (!bron || !fs.existsSync(path.join(bron, 'scan.json'))) { console.error('Gebruik: npm run heropmaak -- <map met scan.json> [--naar <map>] [--zonder-schermlezers | --met-schermlezers]'); process.exit(1); }
  const naar = i >= 0 ? args[i + 1] : `${path.resolve(bron).replace(/[\\/]+$/, '')}-heropmaak`;
  heropmaak(bron, naar, { schermlezers: INST.uitVlag(args) }).catch((e) => { console.error(`Er ging iets mis: ${e.message}`); process.exit(1); });
}

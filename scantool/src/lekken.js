// Gekende lekken in WordPress, plugins en thema's, uit de Wordfence Intelligence-databank.
// De keuring zelf raadpleegt niets online: `npm run lekken-bijwerken` haalt de databank één keer op
// en bewaart een compacte index in data/lekken-index.json. De keuring vergelijkt daarna lokaal.
// Bron: Wordfence Intelligence Vulnerability Data Feed v3 (gratis API-sleutel nodig, ook voor commercieel gebruik).
const fs = require('fs'); const path = require('path');

const DEFAULT_INDEX = path.join(__dirname, '..', 'data', 'lekken-index.json');
const FEED = 'https://www.wordfence.com/api/intelligence/v3/vulnerabilities/production';
// Soorten lekken waarmee een buitenstaander de site kan overnemen of de databank kan uitlezen.
// 77/78 command injection, 94/95/98 code-uitvoering, 434 bestand opladen, 89 SQL-injectie, 502 deserialisatie, 287/288/306 inloggen omzeilen.
const OVERNAME = new Set([77, 78, 94, 95, 98, 434, 89, 502, 287, 288, 306]);

// Versies vergelijken zoals PHP's version_compare voor gewone versienummers.
function cmpVersion(a, b) {
  const p = (v) => String(v).split(/[.\-+_]/).map((x) => (/^\d+$/.test(x) ? Number(x) : x));
  const x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const s = x[i] ?? 0, t = y[i] ?? 0;
    if (s === t) continue;
    if (typeof s === 'number' && typeof t === 'number') return s < t ? -1 : 1;
    return String(s) < String(t) ? -1 : 1;
  }
  return 0;
}
function inRange(r, v) {
  if (r.van !== '*') { const c = cmpVersion(v, r.van); if (c < 0 || (c === 0 && !r.vanIncl)) return false; }
  if (r.tot !== '*') { const c = cmpVersion(v, r.tot); if (c > 0 || (c === 0 && !r.totIncl)) return false; }
  return true;
}

let cache = null;
function loadIndex(file = process.env.KEURING_LEKKEN_INDEX || DEFAULT_INDEX) {
  if (cache && cache.file === file) return cache.index;
  if (!fs.existsSync(file)) return null;
  const index = JSON.parse(fs.readFileSync(file, 'utf8')); cache = { file, index }; return index;
}

// Geeft de lekken terug die op deze versie van toepassing zijn, ernstigste eerst.
function matches(index, type, slug, version) {
  const list = index?.[type]?.[slug] || [];
  return list.filter((l) => l.bereiken.some((r) => inRange(r, version)))
    .sort((a, b) => (b.cvss || 0) - (a.cvss || 0));
}

// Ernst volgens de rapportregels: hoog als het lek zonder login te misbruiken is en ernstig genoeg om de site over te nemen.
function ernst(l) {
  const zonderLogin = /PR:N/.test(l.vector || '');
  if ((l.cvss || 0) >= 9 || (zonderLogin && ((l.cvss || 0) >= 7 || OVERNAME.has(l.cwe)))) return 'hoog';
  if ((l.cvss || 0) >= 4) return 'middel';
  return 'laag';
}
const overname = (l) => OVERNAME.has(l.cwe);

// Compacte index maken uit de volledige feed.
function buildIndex(feed) {
  const out = { bron: 'Wordfence Intelligence', opgehaald: new Date().toISOString(), aantal: 0, core: {}, plugin: {}, theme: {} };
  for (const v of Object.values(feed)) {
    if (v.informational) continue;
    for (const s of v.software || []) {
      const bereiken = Object.values(s.affected_versions || {}).map((r) => ({ van: r.from_version, vanIncl: r.from_inclusive, tot: r.to_version, totIncl: r.to_inclusive }));
      if (!bereiken.length || !out[s.type]) continue;
      (out[s.type][s.slug] ||= []).push({ id: v.id, titel: v.title, naam: s.name, cvss: v.cvss?.score ?? null, vector: v.cvss?.vector || null,
        cwe: v.cwe?.id ?? null, cweNaam: v.cwe?.name || null, cve: v.cve || null, opgelost: s.patched_versions || [], bereiken,
        link: (v.references || []).find((u) => /wordfence\.com/.test(u)) || v.references?.[0] || null });
      out.aantal++;
    }
  }
  return out;
}

module.exports = { loadIndex, matches, ernst, overname, cmpVersion, buildIndex, DEFAULT_INDEX };

// npm run lekken-bijwerken  (zet WORDFENCE_API_KEY in de omgeving)
if (require.main === module) (async () => {
  const key = process.env.WORDFENCE_API_KEY;
  if (!key) { console.error('Zet eerst WORDFENCE_API_KEY (gratis aan te maken op wordfence.com, Wordfence Intelligence).'); process.exit(1); }
  const { request } = require('playwright');
  const px = process.env.HTTPS_PROXY || process.env.https_proxy;
  const api = await request.newContext({ ...(px ? { proxy: { server: px } } : {}) });
  console.log('Databank ophalen bij Wordfence Intelligence ...');
  const r = await api.get(FEED, { headers: { Authorization: `Bearer ${key}` }, timeout: 300000 });
  if (!r.ok()) { console.error(`Ophalen mislukt: HTTP ${r.status()} ${(await r.text()).slice(0, 200)}`); process.exit(1); }
  const index = buildIndex(await r.json()); await api.dispose();
  fs.mkdirSync(path.dirname(DEFAULT_INDEX), { recursive: true });
  fs.writeFileSync(DEFAULT_INDEX, JSON.stringify(index));
  console.log(`Klaar: ${index.aantal} lekken voor ${Object.keys(index.plugin).length} plugins, ${Object.keys(index.theme).length} thema's en WordPress zelf.`);
  console.log(`Bewaard in ${DEFAULT_INDEX}`);
})().catch((e) => { console.error(e.message); process.exit(1); });

const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const { chromium } = require('playwright');
const [src, out] = process.argv.slice(2);
const banner = (w) => `<div style="background:#fff4ee;border:1px solid #ff4f00;color:#7a2600;font:12px/1.4 system-ui,sans-serif;padding:6px 10px;margin:0 0 10px;border-radius:4px"><b>Voorbeeld${w}.</b> De website, het bedrijf en het adres zijn verzonnen. De keuring zelf werd echt uitgevoerd met dezelfde keuringstool en hetzelfde rapport dat klanten krijgen.</div>`;
(async () => {
  let s = fs.readFileSync(path.join(src, 'samenvatting.html'), 'utf8').replace('<body>', '<body>' + banner(' van een samenvatting voor de zaakvoerder'));
  let r = fs.readFileSync(path.join(src, 'rapport.html'), 'utf8').replace('<body>', '<body>' + banner(' van een technisch rapport voor de webdeveloper'))
    .replace('href="samenvatting.pdf"', 'href="https://websitekeuring.vlaanderen/voorbeeld/voorbeeld-samenvatting-zaakvoerder.pdf"');
  fs.writeFileSync(path.join(out, 's.html'), s); fs.writeFileSync(path.join(out, 'r.html'), r);
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto(pathToFileURL(path.join(out, 's.html')).href);
  await p.pdf({ path: path.join(out, 'voorbeeld-samenvatting-zaakvoerder.pdf'), format: 'A4', printBackground: true, pageRanges: '1', displayHeaderFooter: false, scale: 0.95 });
  const h = await p.evaluate(() => document.documentElement.scrollHeight); console.log('samenvatting hoogte px', h, '(A4 ~1123)');
  await p.goto(pathToFileURL(path.join(out, 'r.html')).href);
  await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await p.pdf({ path: path.join(out, 'voorbeeld-technisch-rapport-webdeveloper.pdf'), format: 'A4', printBackground: true, displayHeaderFooter: false, preferCSSPageSize: true });
  await b.close();
})();

// Zelftest van de portalkeuring: alleen lezen, niets persoonlijks bewaren, en een volledige run op de testportal.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const { magVerzoekPortaal, magMenuKlik } = require('../src/veiligheid');
const { schoonAdres, schoon, runPortaal, nietOpgevangen, ZONDER_TEKST } = require('../src/portaal'); const INST = require('../src/instellingen');
const A = 'https://dev.voorbeeld.be';
const mag = (method, p, postData) => magVerzoekPortaal({ method, url: A + p, postData }).ok;

test('lezen mag, wijzigen niet', () => {
  for (const p of ['/api/users', '/app/alarms']) assert.ok(mag('GET', p));
  for (const p of ['/api/users/search', '/auth/token', '/ws/1/abc/xhr_send']) assert.ok(mag('POST', p), p);
  for (const p of ['/api/users', '/api/emergency', '/api/emergency/list', '/api/users/create', '/api/apikeys/token', '/password/refresh']) assert.ok(!mag('POST', p), p);
  for (const m of ['PUT', 'PATCH', 'DELETE']) assert.ok(!mag(m, '/api/users/search'));
  assert.ok(!mag('GET', '/auth/logout'));
});
test('GraphQL: vraag mag, wijziging niet', () => {
  assert.ok(mag('POST', '/graphql', '{"query":"query { users { id } }"}'));
  assert.ok(!mag('POST', '/graphql', '{"query":"mutation { wis }"}')); assert.ok(!mag('POST', '/graphql', '{"id":"abc"}')); assert.ok(!mag('POST', '/graphql', 'x'));
});
test('menu-items die iets kunnen starten, worden niet aangeklikt', () => {
  for (const t of ['Log out', 'Emergency Notifications', 'Nieuwe gebruiker', 'Active audio streams', 'Delete']) assert.ok(!magMenuKlik(t), t);
  for (const t of ['Map', 'Alarms', 'Users', 'Areas of Interest', 'Tracking Configuration', 'Buildings']) assert.ok(magMenuKlik(t), t);
});
test('adressen en teksten zonder persoonsgegevens', () => {
  assert.strictEqual(schoonAdres(`${A}/api/v2/users/jan.peeters/12?token=geheim&q=jan`, A), '/api/v2/users/:id/:id?token=&q=');
  assert.strictEqual(schoonAdres('https://api.voorbeeld.be/users/a@b.be', A), 'api.voorbeeld.be/users/:id');
  assert.ok(!/jan@|470|eyJ|geheim/.test(schoon('jan@x.be 0470 12 34 56 eyJabc.def.ghi https://x.be/?t=geheim')));
});

const run = async (extra, poort, vooraf = null, opties = {}) => {
  const srv = spawn(process.execPath, [path.join(__dirname, '../testsite/portaal.js'), ...extra], { env: { ...process.env, PORT: poort }, stdio: 'ignore' });
  const url = `http://localhost:${poort}/app/map`; const hostDir = path.join(__dirname, `../runs/localhost_${poort}_portaal`);
  try {
    if (vooraf) { fs.mkdirSync(hostDir, { recursive: true }); vooraf(hostDir); }
    await new Promise((r) => setTimeout(r, 800));
    // osv: false = de databank van bekende lekken niet bevragen (tests met de nagemaakte databank geven zelf een adres mee).
    const r = await runPortaal(url, { headless: true, interactief: false, vertraging: 0, osv: false, actiefTempo: 0, afmeldWacht: 500, ...(typeof opties === 'function' ? opties(url) : opties), aanmelden: async (p) => {
      await p.fill('[name=g]', 'test'); await p.fill('[name=w]', 'test-portaal'); await p.click('form button'); await p.waitForSelector('nav'); } });
    r.wijzigingen = await (await fetch(`http://localhost:${poort}/test/wijzigingen`)).json();
    r.csv = fs.readFileSync(path.join(r.runDir, 'bevindingen.csv'), 'utf8'); r.rapport = fs.readFileSync(path.join(r.runDir, 'rapport.html'), 'utf8'); r.samenvatting = fs.readFileSync(path.join(r.runDir, 'samenvatting.html'), 'utf8');
    const lees = (f) => fs.readFileSync(path.join(r.runDir, f), 'utf8');
    r.en = { rapport: lees('report-en.html'), samenvatting: lees('summary-en.html'), csv: lees('findings-en.csv'), pdf: fs.existsSync(path.join(r.runDir, 'report-en.pdf')) && fs.existsSync(path.join(r.runDir, 'summary-en.pdf')) };
    return r;
  } finally { srv.kill(); if (!process.env.BEWAAR_RUNS) fs.rmSync(path.join(__dirname, `../runs/localhost_${poort}_portaal`), { recursive: true, force: true }); }
};
const inhoud = (r) => JSON.stringify([r.scan, r.findings, r.tests]);
// Opmaak: geen tabel mag breder zijn dan de pagina (A4 met 14 mm marge, gedrukt op 80%, is 860 px), ook niet met lange adressen in de stappen
// van een testcase. Anders snijdt de PDF de laatste kolommen af.
const teBreed = async (html) => {
  const { chromium } = require('playwright'); const b = await chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 860, height: 1000 } }); await p.setContent(html); await p.emulateMedia({ media: 'print' });
    return await p.evaluate(() => {
      document.querySelectorAll('details').forEach((d) => { d.open = true; });
      for (const ul of document.querySelectorAll('details > ul')) for (let i = 0; i < 12; i++) { const li = document.createElement('li'); li.textContent = `GET dev-k8s-observations.example.test/observations/range/AnomalyObservation/:id/:id/${i}: 401`; ul.appendChild(li); }
      return [...document.querySelectorAll('table')].filter((t) => t.getBoundingClientRect().width > 861).map((t) => `${(t.querySelector('tr')?.innerText || '').replace(/\s+/g, ' ').slice(0, 40)}: ${Math.round(t.getBoundingClientRect().width)} px`);
    });
  } finally { await b.close(); }
};
const hoofd = (r) => r.scan.pages.filter((p) => !p.sub); // zonder tabbladen en detailschermen
// Engels rapport: wat er na het weglaten van namen en adressen uit de portal zelf nog aan Nederlandse woorden staat.
const NL_WOORD = new Set('het niet geen voor naar wordt worden zijn deze ook bij nog zonder dat alleen elke elk kunnen moet werd werden heeft hebben scherm schermen keuring herkeuring gegevens aanmelden afmelden aanmelding bevinding bevindingen gecontroleerd beoordelen een met van uit aan als maar wel door om onder kan de niets gemeten toont gevonden leesvraag gegevensvraag herkomst sessie antwoord bekeken meting gebruiker gebruikers tabblad tabbladen rij versie lek lekken wachtwoord sleutel veld velden knop knoppen hersteld opnieuw tijdens omdat waar wat wie hoe welke tot na vanaf binnen buiten op of en is te er die'.split(' '));
const EN_OOK = new Set('of is die door wel als tot na van en te er de aan om'.split(' ')); // bestaan ook in het Engels of in namen: tellen alleen mee naast een ander Nederlands woord
function nederlandsIn(html, r) {
  let t = html.replace(/<wbr>/g, '').replace(/<style>[\s\S]*?<\/style>/g, ' ').replace(/src="data:[^"]*"/g, ' ').replace(/<[^>]+>/g, '\n').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  // Wat de portal zelf aanlevert, is geen tekst van de tool: namen van schermen en menu-items, adressen, sleutels van bevindingen.
  const eigen = [...r.scan.pages.flatMap((p) => [p.naam, p.ouder, p.title]), ...(r.scan.portaal.nietGeopend || [])].filter(Boolean).flatMap((n) => n.split(' › ')).sort((a, b) => b.length - a.length);
  for (const n of eigen) t = t.split(n).join(' ');
  for (const e of r.scan.pages.flatMap((p) => p.pageErrors || [])) t = t.split(e.split(' at ')[0]).join(' '); // de tekst van een scriptfout komt uit de portal
  t = t.replace(/"[a-z0-9]+\|[^"\n]*"/g, ' ').replace(/[\w.-]*\/[\w\-/:?=&.#]+/g, ' ').replace(/"[^"\n]{0,40}"/g, ' ').replace(/Websitekeuring/g, ' ').replace(/ at \S+ \( *\)( ← (async )?\S+ \( *\))*/g, ' ');
  const uit = [];
  for (const z of t.split(/\n|(?<=[.:;!?])\s+|\s\|\s/)) { const w = (z.toLowerCase().match(/[a-zà-ÿ]+/g) || []).filter((x) => NL_WOORD.has(x)); if (w.some((x) => !EN_OOK.has(x))) uit.push(`[${w.join(' ')}] ${z.trim().slice(0, 140)}`); }
  return uit;
}
test('testportal met fouten: fouten gevonden, niets gewijzigd, geen namen bewaard', { timeout: 180000 }, async () => {
  const r = await run([], 4391, null, (url) => ({ actief: true, osv: true, osvUrl: new URL('/test/osv', url).href })); const k = r.findings.map((f) => f.key);
  assert.deepStrictEqual(r.wijzigingen, []);
  assert.strictEqual(hoofd(r).length, 5, 'ook het scherm achter een menuknop zonder link');
  for (const x of ['portaal|api-server', 'sec|cookies', 'test|portaal|zonder-aanmelden', 'test|portaal|smal-scherm', 'portaal|namen', 'portaal|taal', 'script|/app/buildings']) assert.ok(k.includes(x), `${x} ontbreekt in ${k}`);
  assert.ok(r.findings.find((f) => f.key.endsWith('zonder-aanmelden')).dringend);
  // Nalezing van 23 december. Een scherm dat opent maar een script laat vastlopen: de testcase mislukt en verwijst naar het ticket, zonder tweede bevinding.
  const tcScript = r.tests.find((t) => /Schermen laden zonder scriptfout/.test(t.title));
  assert.strictEqual(tcScript.status, 'failed'); assert.ok(/Gebouwen: een script loopt vast \(zie het ticket/.test(tcScript.errors.join()), tcScript.errors.join());
  assert.ok(!k.includes('test|portaal|scriptfouten'), 'de scriptfout staat maar één keer bij de bevindingen');
  assert.ok(r.tests.some((t) => / Alle schermen uit het menu openen$/.test(t.title)), 'de eerste testcase belooft niet meer dan ze meet');
  // De samenvatting zegt om welk scherm het gaat, niet "sommige schermen".
  assert.ok(!/[Ss]ommige schermen/.test(r.samenvatting) && !/[Ss]ome screens/.test(r.en.samenvatting), 'geen "sommige schermen" in de samenvatting');
  // Knoppen zonder naam op de helft van de schermen of meer (en minstens drie) wegen als Medium; de tekst zegt op hoeveel schermen.
  const zonderNaam = r.scan.pages.filter((p) => p.knoppenZonderNaam || p.veldenZonderNaam).length; const namen = r.findings.find((f) => f.key === 'portaal|namen');
  assert.strictEqual(namen.prioriteit, zonderNaam >= 3 && zonderNaam * 2 >= r.scan.pages.length ? 'middel' : 'laag'); assert.ok(/staan knoppen of velden zonder naam \(\d+ in totaal\)/.test(namen.klant), namen.klant);
  assert.deepStrictEqual([...await teBreed(r.rapport), ...await teBreed(r.en.rapport)], [], 'geen tabel breder dan de pagina');
  // Opmaak: een ticket mag over twee pagina's lopen (geen halflege pagina's) en adressen breken na een schuine streep, niet midden in een woord.
  assert.ok(!/word-break:break-all/.test(r.rapport) && !/\.tk\{[^}]*break-inside:avoid/.test(r.rapport) && /"mono adr">\/app\/<wbr>buildings</.test(r.rapport));
  assert.ok(!/peeters|Peeters|test-portaal/.test(inhoud(r) + r.csv + r.rapport));
  // Ronde 3. Scriptfout en de gegevensvraag die eraan voorafging zijn één bevinding, met de plaats in de code en het juiste adres.
  const script = r.findings.find((f) => f.key === 'script|/app/buildings');
  assert.ok(!k.includes('portaal|api-geweigerd'), 'de 404 op het scherm met de scriptfout staat niet nog eens apart');
  assert.ok(/\/api\/buildings\/g4s \(HTTP 404/.test(script.webbouwer), script.webbouwer);
  assert.ok(/\(\/app\.js:\d+:\d+\)/.test(script.webbouwer), `plaats in de code ontbreekt: ${script.webbouwer}`);
  assert.ok(/vermoedelijk/.test(script.klant) && /g4s gaf HTTP 404/.test(script.ticket.advies));
  // Elke bevinding is een ticket met een vast nummer, stappen en een afsluitcontrole.
  assert.deepStrictEqual(r.findings.map((f) => f.nummer), r.findings.map((_, i) => `PK-${String(i + 1).padStart(3, '0')}`));
  for (const f of r.findings) assert.ok(f.ticket.titel && f.ticket.stappen.length && f.ticket.verwacht && f.ticket.klaar && f.ticket.dienst.length, f.key);
  assert.ok(/zonder pictogram in main > button/.test(r.findings.find((f) => f.key === 'portaal|namen').webbouwer), 'welke knoppen geen naam hebben');
  assert.deepStrictEqual(r.scan.portaal.versie, { version: '2.4.1', build: '20261214.3' });
  assert.ok(/Geteste versie: <b>version 2\.4\.1 · build 20261214\.3/.test(r.rapport) && /Tickets voor het ontwikkelteam/.test(r.rapport) && /Dekking: wat de keuring/.test(r.rapport));
  assert.ok(!/WordPress|wp-config|Uw mening telt|uw webdeveloper|uw mailbox|bezoekers haken af/.test(r.rapport + r.samenvatting), 'geen teksten van de gewone websitekeuring');
  assert.ok(r.csv.startsWith('"nummer","titel"') && r.csv.includes('"klaar_wanneer"'));
  // Pakket C. Tabbladen en de eerste rij van een tabel zijn geopend, zonder dat er iets wijzigde (ook niet over de live verbinding).
  const d = r.scan.portaal.diep;
  assert.ok(r.scan.pages.some((p) => p.sub === 'tabblad') && r.scan.pages.some((p) => p.sub === 'detail'), 'tabblad en eerste rij geopend');
  assert.ok(d.onder.wsTegengehouden >= 1, 'het bericht over de live verbinding bij het klikken op een rij is tegengehouden');
  for (const x of ['portaal|geheim-in-antwoord', 'test|portaal|storing-melding', 'test|portaal|live-herstel', 'test|portaal|api-zonder-sessie', 'test|portaal|afmelden', 'a11y|color-contrast', 'a11y|target-size', 'a11y|focus-zichtbaar', 'sec|lek-versie|Angular']) assert.ok(k.includes(x), `${x} ontbreekt in ${k}`);
  assert.ok(r.findings.find((f) => f.key.endsWith('api-zonder-sessie')).dringend, 'gegevens zonder aanmelding via de API: dezelfde dag melden');
  // Van een wachtwoord, pincode of sleutel staat nooit de waarde in een bestand; van een token ook niet.
  const alles = (inhoud(r) + r.csv + r.rapport + r.samenvatting + r.en.rapport + r.en.csv + r.en.samenvatting).replace(/src="data:[^"]*"/g, ''); // zonder het ingesloten logo
  assert.ok(!/4821|k-9f3a77c1e0b24d5a|eyJ[A-Za-z0-9_-]{8,}/.test(alles), 'geen waarde van een pincode, sleutel of token bewaard');
  assert.ok(/adminPinCode/.test(r.findings.find((f) => f.key === 'portaal|geheim-in-antwoord').webbouwer));
  assert.ok(/CVE-2099-0001/.test(r.findings.find((f) => f.key === 'sec|lek-versie|Angular').webbouwer), 'bekend lek opgezocht op naam en versie');
  // De toegankelijkheidsregels wegen samen niet zwaarder dan twee gewone bevindingen.
  const axe = r.findings.filter((f) => f.key.startsWith('a11y|') && f.key !== 'a11y|focus-zichtbaar'); assert.ok(axe.length >= 2 && axe.reduce((n, f) => n + f.gewicht, 0) <= 2.001, 'de regels van axe-core wegen samen hoogstens als twee bevindingen');
  assert.strictEqual(d.actief.stand, 'uitgevoerd');
  assert.ok(/Diepere controles/.test(r.rapport) && /leesvragen zonder aanmelding/.test(r.rapport));
  // Engels: dezelfde rapporten, zonder Nederlandse tekst van de tool.
  assert.ok(r.en.pdf && r.en.csv.startsWith('"number","title"') && /<html lang="en">/.test(r.en.rapport) && /Deeper checks/.test(r.en.rapport));
  assert.deepStrictEqual(nederlandsIn(r.en.rapport, r), [], 'Nederlands in het Engelse rapport'); assert.deepStrictEqual(nederlandsIn(r.en.samenvatting, r), [], 'Nederlands in de Engelse samenvatting');
  assert.deepStrictEqual(nederlandsIn(r.en.csv.replace(/,"[^",]*"\r?\n/g, '\n').replace(/","/g, '\n'), r), [], 'Nederlands in de Engelse ticketlijst');
  assert.deepStrictEqual(require('../src/taal').gemist(), [], 'teksten zonder Engelse vertaling');
});
test('herstelde testportal: alle testcases slagen', { timeout: 180000 }, async () => {
  const r = await run(['--hersteld'], 4392, null, { actief: true });
  assert.deepStrictEqual(r.wijzigingen, []);
  assert.strictEqual(r.tests.length, 10, 'zes vaste testcases en vier van de diepere controles');
  assert.ok(r.scan.pages.some((p) => typeof p.wisselMs === 'number'), 'tijd bij wisselen binnen de portal gemeten');
  assert.ok(r.scan.pages.every((p) => new Set(p.api.map((a) => `${a.methode} ${a.adres}`)).size === p.api.length), 'elk API-adres één keer per scherm');
  for (const t of r.tests) {
    assert.deepStrictEqual([t.status, ...t.errors, ...t.notes], ['passed'], t.title);
  }
  assert.ok(!r.findings.some((f) => /portaal/.test(f.key)), r.findings.map((f) => f.key).join());
});
test('portal die de sessie verliest bij herladen: toch alle schermen nagekeken', { timeout: 180000 }, async () => {
  const r = await run(['--hersteld', '--geheugen'], 4393);
  assert.deepStrictEqual(r.wijzigingen, []);
  assert.strictEqual(r.scan.portaal.blijftAangemeld, false);
  assert.ok(hoofd(r).length === 5 && hoofd(r).every((p) => !p.login && p.api.length), 'elk scherm toont gegevens');
  assert.deepStrictEqual(r.findings.map((f) => f.key), ['test|portaal|aangemeld-blijven']);
});
test('ingeklapt menu met pictogrammen en trage schermen: alles gevonden, met de juiste naam', { timeout: 180000 }, async () => {
  const r = await run(['--hersteld', '--ingeklapt'], 4394);
  assert.deepStrictEqual(r.wijzigingen, []);
  assert.deepStrictEqual(hoofd(r).map((p) => [p.naam, new URL(p.url).pathname]), [['Startscherm', '/app/map'], ['Alarmen', '/app/alarms'], ['Gebruikers', '/app/users'], ['Gebieden', '/app/areas'], ['Gebouwen', '/app/buildings']]);
  assert.deepStrictEqual(r.scan.portaal.zonder.map((z) => z.uitkomst), r.scan.portaal.zonder.map(() => 'dicht'), 'een vertaalbestand is geen gegevenslek');
});
const eolTekst = (r) => r.findings.find((f) => f.key.startsWith('sec|server-eol')).webbouwer;
const norm = require('../src/norm');
test('normkoppeling: referenties en ernstreden, en een CSV-bijlage', () => {
  const f = [
    { key: 'test|portaal|zonder-aanmelden', prioriteit: 'hoog', dringend: true, categorie: 'Beveiliging', pagina: '/app/map', klant: 'Gegevens zichtbaar zonder aanmelding', webbouwer: 'x', status: 'nieuw' },
    { key: 'portaal|namen', prioriteit: 'laag', categorie: 'Toegankelijkheid', pagina: '27 schermen', klant: 'Knoppen zonder naam', webbouwer: 'y', status: 'open' },
    { key: 'header|content-security-policy', prioriteit: 'te beoordelen', categorie: 'Beveiliging', pagina: '/', klant: 'CSP ontbreekt', webbouwer: 'z', status: 'open' },
  ];
  norm.verrijk(f);
  assert.ok(f[0].norm.some((r) => /API1:2023/.test(r)) && f[0].norm.some((r) => /CWE-639/.test(r)), 'BOLA-referentie');
  assert.ok(/grote impact/.test(f[0].reden) && /zonder voorkennis/.test(f[0].reden));
  assert.ok(f[1].norm.some((r) => /WCAG 2\.2 . 4\.1\.2/.test(r)));
  assert.ok(f[2].norm.some((r) => /CWE-693/.test(r)));
  const csv = norm.csvBijlage(f, 'https://dev.voorbeeld.be');
  const regels = csv.trim().split('\r\n');
  assert.strictEqual(regels.length, 4, 'kop + 3 rijen');
  assert.ok(regels[0].includes('normreferenties') && regels[0].includes('ernst_reden'));
  assert.ok(regels[1].includes('API1:2023') && !/[^\r]\n/.test(csv), 'geen rauwe nieuwe regel in een veld');
});
test('fase 2: CSP report-only, oude serversoftware en de live-verbinding-testcase', { timeout: 180000 }, async () => {
  const r = await run(['--hersteld', '--csp-report', '--jetty'], 4395);
  assert.deepStrictEqual(r.wijzigingen, []);
  const k = r.findings.map((f) => f.key);
  assert.ok(k.includes('header|csp-report-only'), `csp-report-only ontbreekt in ${k}`);
  assert.ok(!k.includes('header|content-security-policy'), 'CSP mag niet als ontbrekend gemeld worden');
  assert.ok(k.some((x) => x.startsWith('sec|server-eol|Jetty 9.4')), `server-eol ontbreekt in ${k}`);
  const csp = r.findings.find((f) => f.key === 'header|csp-report-only');
  assert.ok(csp.norm.some((n) => /CWE-693/.test(n)) && /report-only/i.test(csp.klant));
  assert.ok(/geen meldadres/.test(csp.klant) && csp.meldadres === false, 'zonder report-to of report-uri wordt er niets verzameld');
  assert.ok(/Gezien op: localhost:4395/.test(eolTekst(r)), 'de dienst die de versie toont, staat erbij');
  const eol = r.findings.find((f) => f.key.startsWith('sec|server-eol'));
  assert.ok(eol.norm.some((n) => /CWE-1104/.test(n)));
  // live-verbinding: testcase bestaat; zonder WebSocket op de testportal is ze "niet gemeten" (skipped), geen fout
  const lv = r.tests.find((t) => /Live verbinding/.test(t.title));
  assert.ok(lv && lv.status !== 'failed', `live-verbinding-testcase status ${lv && lv.status}`);
});

// --- Ronde 3: juist en geloofwaardig (pakket A), klaar voor tickets (pakket B) ---
const { cspZwak } = require('../src/findings'); const ticket = require('../src/ticket');
const { leesVersie, stackPlaats, schoonUrl } = require('../src/portaal'); const { bijwerken } = require('../src/heropmaak');
test('Content-Security-Policy: brede toelatingen worden benoemd', () => {
  assert.deepStrictEqual(cspZwak("default-src 'self';script-src 'self' 'wasm-unsafe-eval';style-src 'self' 'unsafe-inline';img-src 'self' data: https:;connect-src 'self' https://a.be https:"),
    ["style-src staat 'unsafe-inline' toe", 'img-src laat elk https-adres toe', 'connect-src laat elk https-adres toe']);
  assert.deepStrictEqual(cspZwak("default-src 'self'; frame-ancestors 'none'"), []);
});
test('adressen: technische woorden blijven leesbaar, namen en nummers niet', () => {
  assert.strictEqual(schoonAdres('https://api.voorbeeld.be/config/g4s', A), 'api.voorbeeld.be/config/g4s');
  assert.strictEqual(schoonAdres('https://api.voorbeeld.be/users/jan2', A), 'api.voorbeeld.be/users/:id');
  assert.strictEqual(schoonUrl('https://api.voorbeeld.be/users/jan.peeters/12?t=geheim'), 'https://api.voorbeeld.be/users/:id/:id');
});
test('versie van de portal en plaats van een fout: alleen wat bruikbaar en onschuldig is', () => {
  assert.deepStrictEqual(leesVersie('{"version":"2.4.1","build":"20261214.3","production":false,"apiKey":"abc123"}'), { version: '2.4.1', build: '20261214.3' });
  assert.strictEqual(leesVersie('{"version":"jan.peeters@voorbeeld.be"}'), null); assert.strictEqual(leesVersie('[1]'), null); assert.strictEqual(leesVersie('x'), null);
  assert.deepStrictEqual(stackPlaats(`Error: x\n    at t.ngOnInit (${A}/main.ab12cd34.js:1:23456)\n    at ${A}/chunk-XY12.js:2:10\n    at <anonymous>`, A), ['t.ngOnInit (/main.ab12cd34.js:1:23456)', '(/chunk-XY12.js:2:10)']);
});
test('tickets: vaste nummers, de juiste dienst en een aanvaard-lijst', () => {
  const scan = { origin: 'https://dev.voorbeeld.be', pages: [{ url: 'https://dev.voorbeeld.be/app/email', naam: 'Email Settings', api: [{ adres: 'maps.voorbeeld.be/geoserver/ows', headers: { server: 'Jetty(9.4.52)' } }, { adres: 'dev-k8s-auth.voorbeeld.be/user', headers: {} }] }] };
  const f = [{ key: 'script|/app/email', prioriteit: 'middel', pagina: '/app/email', klant: 'x', hosts: ['dev.voorbeeld.be', 'dev-k8s-auth.voorbeeld.be'] },
    { key: 'sec|server-eol|Jetty 9.4', prioriteit: 'middel', pagina: '/', klant: 'y', titel: 'Jetty 9.4 krijgt geen standaard beveiligingsupdates meer' },
    { key: 'test|portaal|zonder-aanmelden', prioriteit: 'hoog', dringend: true, pagina: '/app/map', klant: 'z' }];
  // De eerste bevinding had al een nummer in een vorige keuring; de nieuwe krijgen het volgende vrije nummer.
  const store = ticket.verrijk(f, scan, { nummers: { 'script|/app/email': 'PK-004', 'oud|hersteld': 'PK-007' } }, () => 'advies');
  assert.deepStrictEqual(f.map((x) => x.nummer), ['PK-004', 'PK-008', 'PK-009']); assert.strictEqual(store.volgende, 10);
  assert.deepStrictEqual(f[0].ticket.dienst, ['webapp', 'auth-dienst (dev-k8s-auth.voorbeeld.be)']);
  assert.deepStrictEqual(f[1].ticket.dienst, ['maps-dienst (maps.voorbeeld.be)'], 'de dienst die de versie-header stuurt');
  assert.ok(/Email Settings/.test(f[0].ticket.titel) && /curl -I/.test(f[1].ticket.stappen[0]) && /401 of 403/.test(f[2].ticket.verwacht));
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'aanvaard-')); const bestand = path.join(dir, 'aanvaard.json');
  fs.writeFileSync(bestand, JSON.stringify([{ ticket: 'PK-008', status: 'aanvaard', reden: 'Upgrade gepland in Q1', door: 'CTO', datum: '2026-12-23' }, { sleutel: 'test|portaal|zonder-aanmelden', status: 'verwacht', reden: 'mag' }, { ticket: 'PK-004', status: 'verwacht' }, { ticket: 'PK-099', status: 'verwacht', reden: 'bestaat niet' }]));
  const a = ticket.leesAanvaard(bestand); assert.strictEqual(a.lijst.length, 3); assert.strictEqual(a.fouten.length, 1, 'zonder reden telt een regel niet');
  const nietGebruikt = ticket.pasAanvaardToe(f, a.lijst);
  assert.deepStrictEqual(f.map((x) => x.aanvaard?.status), [undefined, 'aanvaard risico', undefined], 'een dringende bevinding kan niet aanvaard worden');
  assert.strictEqual(nietGebruikt.length, 2); fs.rmSync(dir, { recursive: true, force: true });
  assert.deepStrictEqual(ticket.leesAanvaard(path.join(dir, 'bestaat-niet.json')), { lijst: [], fouten: [] });
});
test('dekkingstabel: alle 17 hoofdstukken van ASVS 5.0, plus werking, snelheid en toegankelijkheid', () => {
  const d = norm.dekking({ origin: 'https://dev.voorbeeld.be', pages: [{}, {}], portaal: { zonder: [{}, {}], websocket: { geopend: 1 } }, cert: { viaProxy: true } });
  assert.deepStrictEqual(d.filter((x) => x.hoofdstuk).map((x) => x.hoofdstuk), Array.from({ length: 17 }, (_, i) => `V${i + 1}`)); assert.strictEqual(d.length, 20);
  assert.ok(d.every((x) => ['gecontroleerd', 'deels', 'niet'].includes(x.stand) && (x.wel || x.niet)));
  assert.strictEqual(d.find((x) => x.hoofdstuk === 'V12').stand, 'deels', 'zonder leesbaar certificaat maar deels');
  assert.strictEqual(norm.dekking({ origin: 'https://dev.voorbeeld.be', pages: [{}], portaal: {}, cert: { daysLeft: 60 } }).find((x) => x.hoofdstuk === 'V12').stand, 'gecontroleerd');
});
test('oude scan bijwerken: adressen opgeschoond en opnieuw afgeleid', () => {
  const scan = bijwerken({ origin: A, pages: [{ pageErrors: ['Niet opgevangen fout zonder leesbare tekst (zie de console op dit scherm)'], apiFouten: [{ adres: 'api.voorbeeld.be/config/:id', status: 404, methode: 'GET' }, { adres: 'api.voorbeeld.be/config/smc', status: 404, methode: 'GET' }],
    failedResources: [{ url: 'https://api.voorbeeld.be/config/g4s', status: 404, type: 'xhr' }, { url: 'https://api.voorbeeld.be/config/smc', status: 404, type: 'xhr' }, { url: 'https://api.voorbeeld.be/users/jan.peeters', status: 403, type: 'xhr' }] }] });
  assert.deepStrictEqual(scan.pages[0].apiFouten.map((a) => a.adres), ['api.voorbeeld.be/config/g4s', 'api.voorbeeld.be/config/smc']);
  assert.ok(!/peeters/.test(JSON.stringify(scan)) && scan.pages[0].pageErrors[0] === 'Niet opgevangen fout zonder leesbare tekst');
});
test('ronde 3 op de testportal: een 404 is een vraag en kan aanvaard worden; een traag scherm wordt drie keer gemeten', { timeout: 240000 }, async () => {
  const r = await run(['--hersteld', '--config404', '--traag'], 4396, (hostDir) => fs.writeFileSync(path.join(hostDir, 'aanvaard.json'), JSON.stringify([{ sleutel: 'portaal|api-geweigerd', status: 'verwacht', reden: 'Koppeling met de meldkamer is op test niet ingesteld', door: 'Testteam', datum: '2026-12-23' }])));
  assert.deepStrictEqual(r.wijzigingen, []);
  const nf = r.findings.find((f) => f.key === 'portaal|api-geweigerd');
  assert.ok(nf && nf.prioriteit === 'te beoordelen' && /kan verwacht zijn/.test(nf.klant) && /\/api\/config\/smc \(HTTP 404\)/.test(nf.webbouwer), JSON.stringify(nf));
  assert.strictEqual(nf.aanvaard.status, 'verwacht');
  assert.ok(/Aanvaard of verwacht/.test(r.rapport) && /Koppeling met de meldkamer/.test(r.rapport) && /verwacht: Koppeling met de meldkamer/.test(r.csv));
  assert.ok(!/niet vindt/.test(r.samenvatting), 'wat aanvaard is, staat niet bij "wat er moet gebeuren"');
  const traag = r.findings.find((f) => f.key === 'traag'); const scherm = r.scan.pages.find((p) => p.url.endsWith('/app/areas'));
  assert.ok(traag && /Gebieden opent traag/.test(traag.klant) && /middelste van 3 metingen/.test(traag.klant), JSON.stringify(traag));
  assert.strictEqual(scherm.metingen.length, 3); assert.ok(scherm.loadMs > 3000 && /herladen \d+, \d+, \d+ ms/.test(traag.webbouwer));
});

// Pakket C: de diepere controles.
const D = require('../src/diep'); const { magVerzoekAfmelden } = require('../src/veiligheid');
test('pakket C: bij het afmelden mag alleen het afmelden zelf door', () => {
  const af = (method, p) => magVerzoekAfmelden({ method, url: A + p }).ok;
  assert.ok(af('POST', '/api/logout') && af('GET', '/auth/signout') && af('DELETE', '/api/session') && af('POST', '/oauth2/revoke'), 'afmelden en de eigen sessie beëindigen');
  assert.ok(!af('DELETE', '/api/users/7') && !af('POST', '/api/users') && !af('DELETE', '/api/keys/3/revoke') && !af('PUT', '/api/logout'), 'al het andere blijft tegengehouden');
  assert.ok(!mag('POST', '/api/logout'), 'buiten de afmeldstap blijft ook afmelden tegengehouden');
});
test('pakket C: geheimen in een antwoord en de inhoud van een token, zonder de waarde', () => {
  const g = D.geheimen({ user: { password: 'Zomer2026!', pinCode: '', apiKey: '****', naam: 'Jan' }, lijst: [{ adminPinCode: '4821', passwordHash: '$2b$10$abcdefghijklmnopqrstuv' }] }, '/api/users');
  assert.deepStrictEqual(Object.fromEntries(g.map((x) => [x.veld, x.klasse])), { password: 'volledig', pinCode: 'leeg', apiKey: 'afgeschermd', adminPinCode: 'volledig', passwordHash: 'hash' });
  assert.ok(!/Zomer|4821|\$2b/.test(JSON.stringify(g)), 'alleen de veldnaam en de soort, nooit de waarde');
  assert.deepStrictEqual(D.geheimen({ access_token: 'eyJabc.def.ghi' }, '/auth/login'), [], 'een token in het antwoord van de aanmelding is geen lek');
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'); const nu = 1800000000;
  const jwt = `${b64({ alg: 'HS256' })}.${b64({ iss: 'https://auth.voorbeeld.be/realm', iat: nu - 60, exp: nu + 3540, amr: ['pwd', 'otp'], sub: 'jan.peeters@voorbeeld.be' })}.handtekening`;
  const t = D.tokenInfo(`Bearer ${jwt}`, nu);
  assert.deepStrictEqual(t, { geldig: 3600, rest: 3540, vervalt: true, amr: ['pwd', 'otp'], acr: null, uitgever: 'auth.voorbeeld.be' });
  assert.ok(!/peeters|handtekening|eyJ/.test(JSON.stringify(t)), 'geen onderwerp, handtekening of waarde van het token');
  assert.strictEqual(D.tokenInfo('geen token', nu), null);
});
test('pakket C: GeoServer zonder leesbare versie is een vraag aan het team, niets wordt uitgeprobeerd', () => {
  const f = D.bevindingen({ origin: A, pages: [], cookies: [], portaal: { diep: { geoserver: ['maps.voorbeeld.be'], software: [], actief: { stand: 'niet gevraagd' } } } });
  assert.deepStrictEqual(f.map((x) => [x.key, x.prioriteit, x.zekerheid]), [['sec|geoserver-versie', 'te beoordelen', 'aanwijzing']]);
  assert.ok(/CVE-2024-36401/.test(f[0].klant) && /2\.23\.6, 2\.24\.4 en 2\.25\.2/.test(f[0].webbouwer) && /Niets uitgeprobeerd/.test(f[0].webbouwer));
});
test('pakket C op de herstelde testportal met token en open CORS: sessie, herkomst en afmelden', { timeout: 240000 }, async () => {
  const r = await run(['--hersteld', '--jwt', '--cors'], 4397, null, (url) => ({ actief: true, osv: true, osvUrl: new URL('/test/osv', url).href })); const k = r.findings.map((f) => f.key);
  assert.deepStrictEqual(r.wijzigingen, []);
  for (const x of ['portaal|sessie-lang', 'portaal|geen-tweede-stap', 'sec|api-cors-open']) assert.ok(k.includes(x), `${x} ontbreekt in ${k}`);
  for (const x of ['test|portaal|afmelden', 'test|portaal|api-zonder-sessie', 'test|portaal|storing-melding', 'test|portaal|live-herstel', 'portaal|geheim-in-antwoord', 'sec|api-cors-weerkaatst']) assert.ok(!k.includes(x), `${x} hoort er niet te zijn`);
  assert.ok(!k.some((x) => x.startsWith('a11y|') || x.startsWith('sec|lek-versie')), k.join());
  const d = r.scan.portaal.diep; const tok = d.sessie.tokens[0];
  assert.ok(tok && tok.opslag === 'localStorage' && tok.geldig === 30 * 86400 && tok.amr.join() === 'pwd', JSON.stringify(tok));
  assert.strictEqual(d.osv.find((s) => s.naam === 'Angular').stand, 'opgezocht'); assert.strictEqual(d.osv.find((s) => s.naam === 'Angular').aantal, 0);
  const af = d.actief.afmelden; assert.ok(af.stand === 'gedaan' && af.vooraf === 200 && af.na === 401 && af.schermNa === 'aanmeldscherm', JSON.stringify(af));
  assert.ok(!/eyJ[A-Za-z0-9_-]{8,}/.test((inhoud(r) + r.csv + r.rapport + r.en.rapport + r.en.csv).replace(/src="data:[^"]*"/g, '')), 'de waarde van het token staat nergens');
  assert.deepStrictEqual(nederlandsIn(r.en.rapport, r), [], 'Nederlands in het Engelse rapport'); assert.deepStrictEqual(nederlandsIn(r.en.samenvatting, r), [], 'Nederlands in de Engelse samenvatting');
  assert.deepStrictEqual(require('../src/taal').gemist(), [], 'teksten zonder Engelse vertaling');
});
// Vijf aanpassingen na de reactie van een ontwikkelteam (23 december).
test('afmelden: het oordeel volgt uit wat gemeten is', () => {
  const u = (x) => D.afmeldUitkomst({ stand: 'gedaan', vooraf: 200, na: 200, schermNa: 'aanmeldscherm', ...x });
  assert.strictEqual(u({ na: 401 }), 'geweigerd'); assert.strictEqual(u({}), 'kort', 'een oudere scan mat alleen vlak na het afmelden');
  assert.strictEqual(u({ later: 200 }), 'geldig'); assert.strictEqual(u({ later: 401 }), 'vertraagd'); assert.strictEqual(u({ later: 401, verlopen: true }), 'verlopen');
  assert.strictEqual(u({ tegengehouden: ['PUT /api/logout'] }), 'tegengehouden'); assert.strictEqual(u({ na: 401, tegengehouden: ['PUT /api/x'] }), 'geweigerd', 'een geweigerde sessie is goed, ook als de tool iets tegenhield');
  assert.strictEqual(u({ na: 0 }), 'geen antwoord'); assert.strictEqual(u({ na: 401, schermNa: 'nog open' }), 'geldig'); assert.strictEqual(D.afmeldUitkomst({ stand: 'geen afmeldknop gevonden' }), 'niet gemeten');
  assert.strictEqual(D.afmeldTicket({ stand: 'gedaan', na: 200, later: 200 }).zekerheid, undefined, 'nog geldig na minuten: vastgesteld');
  assert.strictEqual(D.afmeldTicket({ stand: 'gedaan', na: 200 }).zekerheid, 'aanwijzing'); assert.strictEqual(D.afmeldTicket({ stand: 'gedaan', na: 200, later: 401 }).prioriteit, 'laag');
});
test('CORS per dienst: alleen zwaar waar vreemde websites de aanmeldcookie meesturen', () => {
  const h = (host, meer = {}) => ({ host, adres: `${host}/x`, status: 401, toegelaten: 'weerkaatst', metSessie: true, ...meer });
  const c = (domain, name = 'authenticationToken', sameSite = 'None') => ({ name, domain, sameSite, httpOnly: true, secure: true });
  const scan = { origin: A, pages: [], cookies: [c('comms.voorbeeld.be'), c('auth.voorbeeld.be', 'GCLB', 'Lax'), c('geo.voorbeeld.be', 'taal'), c('.kaart.be')],
    portaal: { diep: { software: [], actief: { stand: 'uitgevoerd', hosts: [], zonder: { getest: [] }, herkomst: [h('comms.voorbeeld.be'), h('auth.voorbeeld.be'), h('geo.voorbeeld.be'), h('api.kaart.be:8443', { metSessie: false }), h('dicht.voorbeeld.be', { toegelaten: 'geen', metSessie: false })] } } } };
  const f = D.bevindingen(scan); const zwaar = f.find((x) => x.key === 'sec|api-cors-weerkaatst'); const vraag = f.find((x) => x.key === 'sec|api-cors-open');
  assert.deepStrictEqual([zwaar.prioriteit, zwaar.zekerheid, zwaar.hosts], ['hoog', 'aanwijzing', ['comms.voorbeeld.be']]); assert.ok(/authenticationToken/.test(zwaar.webbouwer));
  assert.deepStrictEqual([vraag.prioriteit, vraag.hosts], ['te beoordelen', ['auth.voorbeeld.be', 'geo.voorbeeld.be', 'api.kaart.be:8443']], 'zonder credentials of zonder aanmeldcookie: een vraag');
});
test('een niet-opgevangen antwoord is geen vastgelopen script; een echte programmeerfout wel', () => {
  const p = (x) => ({ pageErrors: [ZONDER_TEKST], consoleErrors: ['Failed to load resource: 404'], foutDetails: [{ tekst: ZONDER_TEKST, plaats: [], t: 4968 }], apiFouten: [{ methode: 'GET', adres: 'auth.voorbeeld.be/email/smtp', status: 404, t: 4919 }], ...x });
  assert.strictEqual(nietOpgevangen(p({}))[0].status, 404);
  assert.strictEqual(nietOpgevangen(p({ apiFouten: [] })), null); assert.strictEqual(nietOpgevangen(p({ apiFouten: [{ status: 404, t: 100 }] })), null, 'te lang ervoor');
  assert.strictEqual(nietOpgevangen(p({ apiFouten: [{ status: 500, t: 4919 }] })), null, 'een serverfout staat al apart');
  assert.strictEqual(nietOpgevangen(p({ pageErrors: ['x is undefined'], foutDetails: [{ tekst: 'x is undefined', plaats: ['(/main.js:1:2)'], t: 4968 }] })), null);
  assert.strictEqual(nietOpgevangen(p({ consoleErrors: ['ERROR TypeError'] })), null); assert.strictEqual(nietOpgevangen({ pageErrors: [], foutDetails: [], apiFouten: [] }), null);
});
test('schermlezers: alleen de punten die niemand anders raken', () => {
  for (const k of ['portaal|namen', 'portaal|taal', 'a11y|aria-allowed-attr', 'a11y|image-alt', 'a11y|link-name', 'a11y|aria-progressbar-name', 'a11y|label', 'a11y|html-has-lang']) assert.ok(INST.alleenSchermlezer(k), k);
  for (const k of ['a11y|color-contrast', 'a11y|target-size', 'a11y|focus-zichtbaar', 'a11y|aria-hidden-focus', 'a11y|scrollable-region-focusable', 'a11y|meta-viewport', 'a11y|label-content-name-mismatch', 'a11y|link-in-text-block', 'sec|cookies', 'traag']) assert.ok(!INST.alleenSchermlezer(k), k);
  assert.deepStrictEqual([['--zonder-schermlezers'], ['--met-schermlezers'], []].map(INST.uitVlag), [false, true, undefined]);
});
test('na de reactie: late weigering, niet-opgevangen 404, één ticket voor Jetty en geen schermlezers', { timeout: 240000 }, async () => {
  const r = await run(['--hersteld', '--vang-niet', '--laat-afmelden', '--jetty'], 4398, (dir) => fs.writeFileSync(path.join(dir, 'tickets.json'), JSON.stringify({ volgende: 9, nummers: { 'sec|lek-versie|Jetty': 'PK-008', 'sec|server-eol|Jetty 9.4': 'PK-004' } })),
    (url) => ({ actief: true, osv: true, osvUrl: new URL('/test/osv', url).href, afmeldWacht: 9000, schermlezers: false })); const k = r.findings.map((f) => f.key); const van = (x) => r.findings.find((f) => f.key === x);
  assert.deepStrictEqual(r.wijzigingen, []);
  // Afmelden: eerst nog 200, negen seconden later 401. Dat is een vertraging, geen sessie die blijft bestaan.
  const af = r.scan.portaal.diep.actief.afmelden; assert.ok(af.na === 200 && af.later === 401 && af.laterNa === 9, JSON.stringify(af));
  assert.strictEqual(van('test|portaal|afmelden').prioriteit, 'laag'); assert.ok(/Enkele minuten later weigert/.test(van('test|portaal|afmelden').klant));
  // De 404 die de portal niet opvangt.
  const s = van('script|/app/buildings'); assert.ok(s, k.join()); assert.deepStrictEqual([s.prioriteit, s.nietOpgevangen], ['laag', 404], JSON.stringify(s)); assert.ok(!/loopt een script vast/.test(s.klant + r.samenvatting + r.rapport));
  assert.ok(/Antwoord 404 van de server wordt niet opgevangen op het scherm Gebouwen/.test(s.ticket.titel));
  // Jetty: het ticket over de ondersteuning blijft en noemt ook de lekken en het oude nummer.
  const j = van('sec|server-eol|Jetty 9.4'); assert.ok(!k.includes('sec|lek-versie|Jetty')); assert.strictEqual(j.nummer, 'PK-004'); assert.ok(/1 beveiligingslek/.test(j.klant) && /CVE-2099-0001/.test(j.webbouwer) && /PK-008/.test(j.webbouwer), j.webbouwer);
  // De keuze voor schermlezers wordt onthouden in de scan, en het rapport zegt het.
  assert.strictEqual(r.scan.portaal.schermlezers, 'niet ondersteund'); assert.ok(/ondersteunt ze bewust niet/.test(r.samenvatting));
  assert.deepStrictEqual(nederlandsIn(r.en.rapport, r), [], 'Nederlands in het Engelse rapport'); assert.deepStrictEqual(nederlandsIn(r.en.samenvatting, r), [], 'Nederlands in de Engelse samenvatting'); assert.deepStrictEqual(require('../src/taal').gemist(), []);
});
test('hield de tool zelf een verzoek tegen bij het afmelden, dan is de uitkomst niet te beoordelen en een oud ticket niet hersteld', { timeout: 240000 }, async () => {
  const r = await run(['--hersteld', '--ander-afmelden'], 4399, (dir) => { const d = path.join(dir, '2026-01-01T00-00-00-000Z'); fs.mkdirSync(d); const f = (key, nummer) => ({ key, nummer, prioriteit: 'hoog', klant: 'x', pagina: '/' });
    fs.writeFileSync(path.join(d, 'bevindingen.json'), JSON.stringify([f('test|portaal|afmelden', 'PK-001'), f('portaal|namen', 'PK-002')])); fs.writeFileSync(path.join(d, 'scan.json'), JSON.stringify({ modus: 'portaal', scannedAt: '2026-01-01T00:00:00Z' })); }, { actief: true });
  const af = r.scan.portaal.diep.actief.afmelden; assert.ok(af.na === 200 && af.tegengehouden.join() === 'PUT /api/logout' && !af.later, JSON.stringify(af));
  const t = r.tests.find((x) => /Na afmelden/.test(x.title)); assert.strictEqual(t.status, 'skipped'); assert.ok(/hield de tool zelf PUT \/api\/logout tegen/.test(t.notes.join()), t.notes.join());
  assert.ok(!r.findings.some((f) => f.key === 'test|portaal|afmelden')); assert.deepStrictEqual(r.compared.fixed.map((f) => f.nummer), ['PK-002'], 'alleen wat echt opnieuw gemeten is, telt als hersteld');
  assert.ok(/nog open: PK-001/.test(r.rapport));
});

// Zelftest van de portalkeuring: alleen lezen, niets persoonlijks bewaren, en een volledige run op de testportal.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const { magVerzoekPortaal, magMenuKlik } = require('../src/veiligheid');
const { schoonAdres, schoon, runPortaal } = require('../src/portaal');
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

const run = async (extra, poort, vooraf = null) => {
  const srv = spawn(process.execPath, [path.join(__dirname, '../testsite/portaal.js'), ...extra], { env: { ...process.env, PORT: poort }, stdio: 'ignore' });
  const url = `http://localhost:${poort}/app/map`; const hostDir = path.join(__dirname, `../runs/localhost_${poort}_portaal`);
  try {
    if (vooraf) { fs.mkdirSync(hostDir, { recursive: true }); vooraf(hostDir); }
    await new Promise((r) => setTimeout(r, 800));
    const r = await runPortaal(url, { headless: true, interactief: false, vertraging: 0, aanmelden: async (p) => {
      await p.fill('[name=g]', 'test'); await p.fill('[name=w]', 'test-portaal'); await p.click('form button'); await p.waitForSelector('nav'); } });
    r.wijzigingen = await (await fetch(`http://localhost:${poort}/test/wijzigingen`)).json();
    r.csv = fs.readFileSync(path.join(r.runDir, 'bevindingen.csv'), 'utf8'); r.rapport = fs.readFileSync(path.join(r.runDir, 'rapport.html'), 'utf8'); r.samenvatting = fs.readFileSync(path.join(r.runDir, 'samenvatting.html'), 'utf8');
    return r;
  } finally { srv.kill(); if (!process.env.BEWAAR_RUNS) fs.rmSync(path.join(__dirname, `../runs/localhost_${poort}_portaal`), { recursive: true, force: true }); }
};
const inhoud = (r) => JSON.stringify([r.scan, r.findings, r.tests]);
test('testportal met fouten: fouten gevonden, niets gewijzigd, geen namen bewaard', { timeout: 180000 }, async () => {
  const r = await run([], 4391); const k = r.findings.map((f) => f.key);
  assert.deepStrictEqual(r.wijzigingen, []);
  assert.strictEqual(r.scan.pages.length, 5, 'ook het scherm achter een menuknop zonder link');
  for (const x of ['portaal|api-server', 'sec|cookies', 'test|portaal|zonder-aanmelden', 'test|portaal|smal-scherm', 'portaal|namen', 'portaal|taal', 'script|/app/buildings']) assert.ok(k.includes(x), `${x} ontbreekt in ${k}`);
  assert.ok(r.findings.find((f) => f.key.endsWith('zonder-aanmelden')).dringend);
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
});
test('herstelde testportal: alle testcases slagen', { timeout: 180000 }, async () => {
  const r = await run(['--hersteld'], 4392);
  assert.deepStrictEqual(r.wijzigingen, []);
  assert.ok(r.scan.pages.some((p) => typeof p.wisselMs === 'number'), 'tijd bij wisselen binnen de portal gemeten');
  assert.ok(r.scan.pages.every((p) => new Set(p.api.map((a) => `${a.methode} ${a.adres}`)).size === p.api.length), 'elk API-adres één keer per scherm');
  for (const t of r.tests) {
    if (/Live verbinding/.test(t.title)) { assert.strictEqual(t.status, 'skipped', 'geen WebSocket op de testportal: niet gemeten'); continue; }
    assert.deepStrictEqual([t.status, ...t.errors, ...t.notes], ['passed'], t.title);
  }
  assert.ok(!r.findings.some((f) => /portaal/.test(f.key)), r.findings.map((f) => f.key).join());
});
test('portal die de sessie verliest bij herladen: toch alle schermen nagekeken', { timeout: 180000 }, async () => {
  const r = await run(['--hersteld', '--geheugen'], 4393);
  assert.deepStrictEqual(r.wijzigingen, []);
  assert.strictEqual(r.scan.portaal.blijftAangemeld, false);
  assert.ok(r.scan.pages.length === 5 && r.scan.pages.every((p) => !p.login && p.api.length), 'elk scherm toont gegevens');
  assert.deepStrictEqual(r.findings.map((f) => f.key), ['test|portaal|aangemeld-blijven']);
});
test('ingeklapt menu met pictogrammen en trage schermen: alles gevonden, met de juiste naam', { timeout: 180000 }, async () => {
  const r = await run(['--hersteld', '--ingeklapt'], 4394);
  assert.deepStrictEqual(r.wijzigingen, []);
  assert.deepStrictEqual(r.scan.pages.map((p) => [p.naam, new URL(p.url).pathname]), [['Startscherm', '/app/map'], ['Alarmen', '/app/alarms'], ['Gebruikers', '/app/users'], ['Gebieden', '/app/areas'], ['Gebouwen', '/app/buildings']]);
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

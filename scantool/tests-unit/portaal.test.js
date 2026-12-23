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

const run = async (extra, poort) => {
  const srv = spawn(process.execPath, [path.join(__dirname, '../testsite/portaal.js'), ...extra], { env: { ...process.env, PORT: poort }, stdio: 'ignore' });
  const url = `http://localhost:${poort}/app/map`;
  try {
    await new Promise((r) => setTimeout(r, 800));
    const r = await runPortaal(url, { headless: true, interactief: false, vertraging: 0, aanmelden: async (p) => {
      await p.fill('[name=g]', 'test'); await p.fill('[name=w]', 'test-portaal'); await p.click('form button'); await p.waitForSelector('nav'); } });
    r.wijzigingen = await (await fetch(`http://localhost:${poort}/test/wijzigingen`)).json();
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
  assert.ok(!/peeters|Peeters|test-portaal/.test(inhoud(r)));
});
test('herstelde testportal: alle testcases slagen', { timeout: 180000 }, async () => {
  const r = await run(['--hersteld'], 4392);
  assert.deepStrictEqual(r.wijzigingen, []);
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
  const eol = r.findings.find((f) => f.key.startsWith('sec|server-eol'));
  assert.ok(eol.norm.some((n) => /CWE-1104/.test(n)));
  // live-verbinding: testcase bestaat; zonder WebSocket op de testportal is ze "niet gemeten" (skipped), geen fout
  const lv = r.tests.find((t) => /Live verbinding/.test(t.title));
  assert.ok(lv && lv.status !== 'failed', `live-verbinding-testcase status ${lv && lv.status}`);
});

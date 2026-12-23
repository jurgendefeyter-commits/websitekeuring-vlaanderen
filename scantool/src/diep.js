// Diepere controles van de portalkeuring (pakket C). Alles hier blijft binnen de harde grens: niets aanmaken, wijzigen of
// wissen, geen overbelasting, en geen waarde van een token, wachtwoord of sleutel in een bestand of rapport.
//  - Alleen kijken (altijd): storing nabootsen in de browser (C1), sessie in kaart (C4), geheimen in API-antwoorden (C5),
//    software en bekende lekken per versie (C6), toegankelijkheid met axe-core en een toetsenbordronde (C8).
//  - Actief (alleen als de keurder het aanzet, en alleen op hosts die als testomgeving bevestigd zijn): API's zonder
//    aanmelding (C2), afmelden (C3) en herkomst (CORS, C7). Telkens een gewone leesvraag (GET).
const { L, W, G } = require('./taal');
const apiLog = require('./api');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Live verbinding (WebSocket) --------------------------------------------------------------------------------------
// Houdt bij welke verbindingen open staan (om een onderbreking na te bootsen) en houdt, terwijl de tool zelf op een tabblad
// of een rij klikt, elk bericht tegen dat geen aanmelding, abonnement of hartslag is. Zo kan een klik niets versturen.
const WS_JS = `(() => { if (window.__wkWs || !window.WebSocket) return; const O = window.WebSocket;
  const S = window.__wkWs = { alle: [], klik: false, tegengehouden: 0 };
  const mag = (d) => { if (typeof d !== 'string') return false; if (d.trim().length <= 4) return true;
    if (/^(\\[")?(CONNECT|STOMP|SUBSCRIBE|UNSUBSCRIBE|DISCONNECT)(\\n|\\\\n)/.test(d)) return true;
    try { const j = JSON.parse(d); return /^(ping|pong|heartbeat|subscribe|unsubscribe|join|auth|connect)/i.test(String(j.type || j.event || j.action || j.op || j.method || '')); } catch (e) { return false; } };
  window.WebSocket = class extends O { constructor(...a) { super(...a); S.alle.push(this); }
    send(d) { if (S.klik && !mag(d)) { S.tegengehouden++; return undefined; } return super.send(d); } };
})();`;
const klikModus = (page, aan) => page.evaluate((a) => { if (window.__wkWs) window.__wkWs.klik = a; return window.__wkWs ? window.__wkWs.tegengehouden : 0; }, aan).catch(() => 0);

// --- C5: geheimen in API-antwoorden -----------------------------------------------------------------------------------
// Velden die naar een wachtwoord, pincode of sleutel klinken. Alleen de veldnaam en of de waarde leeg, afgeschermd,
// een hash of volledig is. De waarde zelf wordt nooit bewaard.
const GEHEIM_VELD = /(pass(word|wd)?|pwd|secret|api_?key|private_?key|pin_?code|^pin$|access_?token|refresh_?token|auth_?token|credential)/i;
const GEHEIM_NIET = /(reset|expir|changed|updated|created|enabled|required|policy|length|hint|url|uri|type|status|_at$|At$|^has|^is[A-Z_]|^must|strength|^min|^max|count|attempt|name$|label|id$)/;
const TOKEN_ADRES = /(token|oauth|openid|login|signin|authenticate|session|refresh)/i;
function geheimKlasse(veld, v) {
  if (v === null || v === undefined || v === '') return 'leeg';
  const s = String(v);
  if (/^[*•●·x#_.-]{3,}$/i.test(s) || /\*{3,}|•{3,}|●{3,}/.test(s) || /^(redacted|hidden|masked|\[.*\]|<.*>)$/i.test(s)) return 'afgeschermd';
  if (/pass|pwd|pin/i.test(veld) && /^\$2[aby]\$|^\$argon2|^\$pbkdf2|^[0-9a-f]{32}$|^[0-9a-f]{40}$|^[0-9a-f]{64}$|^\{(bcrypt|SSHA|SHA)\}/i.test(s)) return 'hash';
  return 'volledig';
}
function geheimen(json, adres = '') {
  const uit = new Map(); const rang = { leeg: 0, afgeschermd: 1, hash: 2, volledig: 3 };
  const loop = (o, diepte) => {
    if (diepte > 6 || !o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.slice(0, 50).forEach((x) => loop(x, diepte + 1)); return; }
    for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === 'object') { loop(v, diepte + 1); continue; }
      if (!/^[A-Za-z_][\w-]{0,40}$/.test(k) || !GEHEIM_VELD.test(k) || GEHEIM_NIET.test(k) || typeof v === 'boolean') continue;
      if (/token/i.test(k) && TOKEN_ADRES.test(adres)) continue; // de aanmelddienst geeft een token terug: dat is haar taak
      const kl = geheimKlasse(k, v); if (!uit.has(k) || rang[uit.get(k)] < rang[kl]) uit.set(k, kl);
    }
  };
  loop(json, 0);
  return [...uit].map(([veld, klasse]) => ({ veld, klasse }));
}

// --- C4: sessie in kaart ----------------------------------------------------------------------------------------------
// Wat een token over zichzelf zegt, zonder de waarde te bewaren: hoe lang het geldig is, wie het uitgaf, en welke
// aanmeldmethodes erin staan (amr). Draait in de browser (voor de opslag) en in de tool (voor de kop Authorization).
function tokenInfo(waarde, nu) {
  const m = /^(?:Bearer\s+)?(eyJ[\w-]+)\.([\w-]+)\.[\w-]*$/.exec(String(waarde || '').trim()); if (!m) return null;
  let p; try { const b = m[2].replace(/-/g, '+').replace(/_/g, '/'); p = JSON.parse(typeof atob === 'function' ? atob(b) : Buffer.from(b, 'base64').toString('utf8')); } catch (e) { return null; }
  if (!p || typeof p !== 'object') return null;
  let uitgever = null; try { uitgever = new URL(p.iss).host; } catch (e) { /* geen adres */ }
  return { geldig: typeof p.exp === 'number' && typeof p.iat === 'number' ? p.exp - p.iat : null, rest: typeof p.exp === 'number' ? Math.round(p.exp - nu) : null, vervalt: typeof p.exp === 'number',
    amr: Array.isArray(p.amr) ? p.amr.filter((x) => typeof x === 'string' && /^[\w:-]{1,20}$/.test(x)).slice(0, 6) : null,
    acr: typeof p.acr === 'string' && /^[\w:./-]{1,60}$/.test(p.acr) ? p.acr : null, uitgever };
}
async function sessieInfo(page) {
  const lijst = await page.evaluate(`(() => { const tokenInfo = ${tokenInfo.toString()}; const nu = Date.now() / 1000; const uit = [];
    for (const s of ['localStorage', 'sessionStorage']) { let st; try { st = window[s]; } catch (e) { continue; }
      for (const k of Object.keys(st)) { const v = st.getItem(k) || ''; const kand = [[k, v]];
        if (/^\\s*\\{/.test(v)) { try { for (const [kk, vv] of Object.entries(JSON.parse(v))) if (typeof vv === 'string') kand.push([kk, vv]); } catch (e) { /* geen JSON */ } }
        for (const [naam, w] of kand) { const t = tokenInfo(w, nu); if (t) uit.push({ ...t, opslag: s, sleutel: /^[A-Za-z_.:-]{1,40}$/.test(naam) ? naam : 'sleutel met een code' }); } } }
    return uit; })()`).catch(() => []);
  return lijst.map((t) => ({ ...t, soort: /refresh/i.test(t.sleutel) ? 'vernieuwtoken' : /id_?token/i.test(t.sleutel) ? 'identiteitstoken' : 'toegangstoken' }));
}

// --- C6: software en bekende lekken per versie ------------------------------------------------------------------------
const leesSoftware = (page) => page.evaluate(() => {
  const uit = []; const plus = (naam, versie, bron) => { if (typeof versie === 'string' && /^\d+(\.\d+){1,3}([-.+][\w.]+)?$/.test(versie)) uit.push({ naam, versie, bron }); };
  plus('Angular', document.querySelector('[ng-version]')?.getAttribute('ng-version'), 'attribuut ng-version');
  plus('AngularJS', window.angular?.version?.full, 'window.angular');
  plus('React', window.React?.version, 'window.React');
  plus('Vue', window.Vue?.version || document.querySelector('[data-v-app]')?.__vue_app__?.version, 'window.Vue');
  plus('jQuery', window.jQuery?.fn?.jquery, 'window.jQuery');
  plus('Bootstrap', window.bootstrap?.Tooltip?.VERSION || window.jQuery?.fn?.tooltip?.Constructor?.VERSION, 'window.bootstrap');
  return uit;
}).catch(() => []);
// Pakketnaam in de databank van OSV.dev (open databank van bekende lekken, van Google).
const OSV_PAKKET = { Angular: ['npm', '@angular/core'], AngularJS: ['npm', 'angular'], React: ['npm', 'react'], Vue: ['npm', 'vue'], jQuery: ['npm', 'jquery'], Bootstrap: ['npm', 'bootstrap'], Jetty: ['Maven', 'org.eclipse.jetty:jetty-server'] };
// Serversoftware met versie uit een antwoordheader, bv. "Jetty(9.4.52.v20230823)".
function softwareUitHeaders(scan) {
  const uit = new Map(); const originHost = new URL(scan.origin).host;
  const kijk = (waarde, host) => { const m = /Jetty\(?(\d+\.\d+\.\d+[\w.]*)\)?/i.exec(String(waarde || '')); if (m && !uit.has(`Jetty ${m[1]}`)) uit.set(`Jetty ${m[1]}`, { naam: 'Jetty', versie: m[1], bron: `header Server op ${host}` }); };
  kijk(scan.pages[0]?.headers?.server, originHost);
  for (const p of scan.pages) for (const a of p.api || []) kijk(a.headers?.server, a.adres?.startsWith('/') ? originHost : String(a.adres || '').split(/[/?]/)[0]);
  return [...uit.values()];
}
const ERNST = { CRITICAL: 0, HIGH: 1, MODERATE: 2, MEDIUM: 2, LOW: 3 };
// Vraagt per software en versie de bekende lekken op. Stuurt alleen de pakketnaam en het versienummer mee, niets over de portal.
async function osv(software, { url = 'https://api.osv.dev/v1/query', wachtMs = 8000 } = {}) {
  const uit = [];
  for (const s of software) {
    const pk = OSV_PAKKET[s.naam]; if (!pk) { uit.push({ ...s, stand: 'niet opgezocht' }); continue; }
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version: s.versie, package: { ecosystem: pk[0], name: pk[1] } }), signal: AbortSignal.timeout(wachtMs) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      const lekken = (j.vulns || []).map((v) => {
        const ernst = String(v.database_specific?.severity || (v.affected || []).map((a) => a.ecosystem_specific?.severity || a.database_specific?.severity).find(Boolean) || '').toUpperCase();
        // Eén lek kan meerdere pakketten raken (bv. ook een Ruby-versie van jQuery): alleen de herstelde versies van het gevraagde pakket tellen.
        const eigen = (v.affected || []).filter((a) => a.package?.ecosystem === pk[0] && a.package?.name === pk[1]);
        const hersteld = [...new Set((eigen.length ? eigen : v.affected || []).flatMap((a) => (a.ranges || []).flatMap((g) => (g.events || []).map((e) => e.fixed).filter(Boolean))))].filter((x) => /^[\w.+-]{1,30}$/.test(x)).slice(0, 4);
        const id = (v.aliases || []).find((a) => /^CVE-/.test(a)) || v.id;
        return { id: String(id).slice(0, 30), ernst: ERNST[ernst] !== undefined ? ernst : 'ONBEKEND', hersteld };
      }).filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i).sort((a, b) => (ERNST[a.ernst] ?? 4) - (ERNST[b.ernst] ?? 4));
      uit.push({ ...s, stand: 'opgezocht', aantal: lekken.length, lekken: lekken.slice(0, 8) });
    } catch (e) { uit.push({ ...s, stand: 'niet bereikbaar' }); }
  }
  return uit;
}

// --- C8: toegankelijkheid ---------------------------------------------------------------------------------------------
// axe-core (Deque) toetst aan WCAG 2.2 niveau A en AA. De regel voor klikdoelen van 24 pixels staat standaard uit en gaat hier aan.
// Regels die de keuring zelf al meldt (naam van knoppen en velden, taal van de pagina) blijven weg.
const AXE_ZELF = new Set(['button-name', 'label', 'select-name', 'aria-command-name', 'html-has-lang', 'input-button-name']);
let axeBron = null;
async function axeScan(page, kader = null) {
  try {
    if (axeBron === null) axeBron = require('axe-core').source;
    await page.evaluate(`if (!window.axe) { ${axeBron} }; 1`);
    const klaar = page.evaluate(async (sel) => {
      const wat = (sel && document.querySelector(sel)) || document;
      const x = await window.axe.run(wat, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, rules: { 'target-size': { enabled: true } }, resultTypes: ['violations'], iframes: false });
      // Plaats in de opmaak: de selector van axe, zonder waarden van attributen (daar kunnen gegevens in staan).
      const plek = (n) => String((n.target || []).slice(-1)[0] || '').replace(/\[([\w-]+)[~|^$*]?=("[^"]*"|'[^']*'|[^\]]*)\]/g, '[$1]').slice(0, 90);
      return x.violations.map((v) => ({ id: v.id, impact: v.impact || 'moderate', help: v.help, wcag: v.tags.filter((t) => /^wcag\d{3,4}$/.test(t)).map((t) => `${t[4]}.${t[5]}.${t.slice(6)}`), aantal: v.nodes.length, waar: [...new Set(v.nodes.slice(0, 6).map(plek))].slice(0, 3) }));
    }, kader);
    const r = await Promise.race([klaar, sleep(25000).then(() => null)]);
    if (!r) return { fout: 'duurde te lang' };
    return { regels: r.filter((v) => !AXE_ZELF.has(v.id)) };
  } catch (e) { return { fout: String(e.message || e).split('\n')[0].slice(0, 120) }; }
}

// Toetsenbordronde: met Tab door het scherm, en bij elk element kijken of er iets zichtbaar verandert wanneer het de focus krijgt.
// Drukt alleen op Tab: er wordt niets geactiveerd. Een meting, geen oordeel: sommige focusstijlen (bv. een rand op een
// ouderelement) ziet de tool niet.
async function focusRonde(page, max = 20) {
  const uit = { elementen: 0, zonder: 0, voorbeelden: [] }; let leeg = 0;
  await page.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); window.scrollTo(0, 0); }).catch(() => {});
  for (let i = 0; i < max; i++) {
    try { await page.keyboard.press('Tab'); } catch { break; }
    await sleep(120);
    const r = await page.evaluate(async () => {
      const e = document.activeElement; if (!e || e === document.body || e === document.documentElement) return null;
      if (e.__wkFocus) return { rond: true }; e.__wkFocus = true; // al gehad: de ronde is rond
      const b = e.getBoundingClientRect(); if (e.tagName === 'IFRAME' || b.width < 2 || b.height < 2) return { sla: true };
      const een = (x, ps) => { const c = getComputedStyle(x, ps); return [c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0 ? c.outlineColor + c.outlineWidth : '', c.boxShadow, c.backgroundColor, c.borderColor, c.borderWidth, c.textDecorationLine, c.color, c.opacity].join('|'); };
      const beeld = () => [e, ...[...e.querySelectorAll('*')].slice(0, 4), e.parentElement].filter(Boolean).map((x) => een(x) + een(x, '::before') + een(x, '::after')).join('§');
      const stuk = (x) => x.tagName.toLowerCase() + [...x.classList].filter((c) => !/\d{2,}|^ng-|^cdk-/.test(c)).slice(0, 2).map((c) => '.' + c).join('');
      const met = beeld(); e.blur(); await new Promise((r2) => setTimeout(r2, 260)); const zonder = beeld(); e.focus({ preventScroll: true });
      return { plek: [e.parentElement, e].filter(Boolean).map(stuk).join(' > '), zichtbaar: met !== zonder };
    }).catch(() => null);
    if (!r) { if (++leeg >= 2) break; continue; }
    if (r.rond) break;
    if (r.sla) continue;
    uit.elementen++;
    if (!r.zichtbaar) { uit.zonder++; if (uit.voorbeelden.length < 4 && !uit.voorbeelden.includes(r.plek)) uit.voorbeelden.push(r.plek); }
  }
  return uit;
}

// --- C1: storing nabootsen --------------------------------------------------------------------------------------------
// Telt wat een gebruiker als waarschuwing kan zien: meldingsvakken en woorden als "mislukt" of "offline". Geeft alleen aantallen terug.
const MELDING_JS = `(() => {
  const zicht = (e) => { const b = e.getBoundingClientRect(); const c = getComputedStyle(e); return b.width > 0 && b.height > 0 && c.visibility !== 'hidden' && c.opacity !== '0' && e.innerText && e.innerText.trim().length > 1; };
  const vak = [...document.querySelectorAll('[role=alert], [role=alertdialog], [role=status], [aria-live=assertive], snack-bar-container, [class*="snack" i], [class*="toast" i], [class*="alert" i], [class*="error" i], [class*="offline" i], [class*="banner" i], [class*="warning" i], [class*="notification" i]')].filter(zicht).length;
  const woorden = ((document.body && document.body.innerText) || '').match(/\\b(error|failed|failure|unavailable|offline|no (internet|connection|network)|connection (lost|problem|error)|disconnected|try again|retry|could not|unable to|something went wrong|fout|mislukt|niet beschikbaar|geen verbinding|verbinding verbroken|opnieuw proberen|kon niet|er ging iets mis)\\b/gi);
  return { vak, woorden: woorden ? woorden.length : 0 };
})()`;
const AANMELD_ADRES = /(auth|token|login|signin|oauth|openid|session|identity|keycloak|account|userinfo|\/me(\/|$))/i;
// h = hulpmiddelen van de scan: { origin, eigen(url), wissel(url), zetFout(fn|null), opLogin(), ws: { geopend } }
async function storing(page, ctx, schermen, h) {
  const uit = { api: null, offline: null, herstel: null };
  const meld = () => page.evaluate(MELDING_JS).catch(() => ({ vak: 0, woorden: 0 }));
  const nieuw = (voor, na) => na.vak > voor.vak || na.woorden > voor.woorden;
  const a = schermen[0]; const b = schermen[1] || schermen[0];
  let scriptfouten = 0; const telFout = () => { scriptfouten++; }; page.on('pageerror', telFout);
  try {
    // 1. Elke gegevensvraag krijgt in de browser een antwoord 503. De server ziet die vragen niet. Aanmelden blijft buiten schot.
    let n = 0; const voor = await meld();
    h.zetFout((q) => { if (!['xhr', 'fetch'].includes(q.resourceType()) || !h.eigen(q.url()) || AANMELD_ADRES.test(q.url())) return false; n++; return true; });
    await h.wissel(b.url); await sleep(600); await h.wissel(a.url); await sleep(3000);
    const na = await meld(); h.zetFout(null);
    uit.api = n ? { scherm: a.naam, verzoeken: n, melding: nieuw(voor, na), scriptfouten } : { scherm: a.naam, verzoeken: 0 };
    if (await h.opLogin()) { uit.sessieKwijt = 'na de nagebootste serverfout'; return uit; }
    await h.wissel(b.url); await sleep(1500); // terug naar een scherm met echte gegevens

    // 2. Geen netwerk, en de open live verbindingen vallen weg.
    const voor2 = await meld(); const wsVoor = h.ws.geopend; const hadWs = await page.evaluate(() => (window.__wkWs ? window.__wkWs.alle.filter((w) => w.readyState === 1).length : 0)).catch(() => 0);
    await ctx.setOffline(true);
    await page.evaluate(() => { if (window.__wkWs) for (const w of window.__wkWs.alle) { try { w.close(); } catch (e) { /* al dicht */ } } }).catch(() => {});
    await h.wissel(a.url); await sleep(4000);
    const na2 = await meld();
    uit.offline = { scherm: a.naam, melding: nieuw(voor2, na2) };
    // 3. Het netwerk is terug: opent de portal vanzelf een nieuwe live verbinding, zonder herladen?
    const wsTijdens = h.ws.geopend; await ctx.setOffline(false); const t0 = Date.now(); let ms = null;
    while (hadWs && Date.now() - t0 < 30000) { await sleep(500); const open = await page.evaluate(() => (window.__wkWs ? window.__wkWs.alle.filter((w) => w.readyState === 1).length : 0)).catch(() => 0); if (open > 0 && h.ws.geopend > wsVoor) { ms = Date.now() - t0; break; } }
    uit.herstel = { hadWs: hadWs > 0, ms, pogingenOffline: wsTijdens - wsVoor };
    if (await h.opLogin()) uit.sessieKwijt = 'na de nagebootste netwerkstoring';
  } catch (e) { uit.fout = String(e.message || e).split('\n')[0].slice(0, 120); h.zetFout(null); await ctx.setOffline(false).catch(() => {}); } finally { page.off('pageerror', telFout); }
  return uit;
}

// --- C2 en C7: leesvragen zonder sessie, en met een vreemde herkomst ---------------------------------------------------
// adressen = [{ adres (opgeschoond, voor het rapport), url (het echte adres, alleen in het geheugen) }]. Elk adres één keer,
// in een laag tempo. Bewaard wordt alleen de statuscode en of het antwoord persoonsvelden bevatte, nooit de inhoud.
const VREEMDE_HERKOMST = 'https://herkomst-test.invalid';
async function zonderSessie(request, adressen, { origin, tempo = 1000, max = 60, meld = () => {} } = {}) {
  const uit = { getest: [], gestopt: null }; let mis = 0;
  for (const a of adressen.slice(0, max)) {
    let r;
    try { const antw = await request.get(a.url, { maxRedirects: 0, timeout: 15000, failOnStatusCode: false });
      const s = antw.status(); r = { adres: a.adres, status: s, uitkomst: [401, 403].includes(s) ? 'dicht' : s >= 300 && s < 400 ? 'doorverwijzing' : s >= 200 && s < 300 ? 'open' : 'andere' };
      if (r.uitkomst === 'open' && /json/.test(antw.headers()['content-type'] || '')) { try { const j = JSON.parse((await antw.body()).toString('utf8')); if (apiLog.analyseJson(j, origin).gevoelig.length) r.uitkomst = 'gegevens'; else if (j === null || (typeof j === 'object' && !Object.keys(j).length)) r.uitkomst = 'leeg'; } catch { /* geen JSON */ } }
      mis = s === 429 || s === 503 ? mis + 1 : 0;
    } catch (e) { r = { adres: a.adres, status: 0, uitkomst: 'geen antwoord' }; mis++; }
    uit.getest.push(r); meld(r);
    // De server remt af of antwoordt niet meer: stoppen, zodat de keuring niemand hindert.
    if (mis >= 3) { uit.gestopt = 'de server remde af of antwoordde niet meer; de rest is niet gevraagd'; break; }
    await sleep(tempo);
  }
  uit.overgeslagen = Math.max(0, adressen.length - max);
  return uit;
}
async function herkomst(request, perHost, { tempo = 1000 } = {}) {
  const uit = [];
  for (const [host, a] of perHost) {
    try { const antw = await request.get(a.url, { maxRedirects: 0, timeout: 15000, failOnStatusCode: false, headers: { Origin: VREEMDE_HERKOMST } });
      const hd = antw.headers(); const toe = hd['access-control-allow-origin'] || '';
      uit.push({ host, adres: a.adres, status: antw.status(), toegelaten: toe === VREEMDE_HERKOMST ? 'weerkaatst' : toe === '*' ? 'elke herkomst' : toe === 'null' ? 'null' : toe ? 'vaste lijst' : 'geen', metSessie: /true/i.test(hd['access-control-allow-credentials'] || '') });
    } catch (e) { uit.push({ host, adres: a.adres, status: 0, toegelaten: 'geen antwoord' }); }
    await sleep(tempo);
  }
  return uit;
}

// --- C3: afmelden ------------------------------------------------------------------------------------------------------
const AFMELD_TEKST = /^(log.?out|sign.?out|log.?off|afmelden|uitloggen|abmelden|d[ée]connexion|se d[ée]connecter)$/i;
const AFMELD_ICOON = /^(logout|exit_to_app|power_settings_new)$/;
const AFMELD_JA = /^(yes|ok|log.?out|sign.?out|ja|afmelden|uitloggen|confirm|bevestigen)$/i;
// Zoekt de knop om af te melden, zo nodig achter een gebruikersmenu in de bovenbalk. Geeft true als er geklikt is.
async function klikAfmelden(page) {
  const vind = async () => { const lijst = page.locator('button, a, [role=button], [role=menuitem], mat-list-item, li[tabindex]').filter({ visible: true });
    const n = Math.min(await lijst.count(), 150);
    for (let i = 0; i < n; i++) { const el = lijst.nth(i);
      const ok = await el.evaluate((e, [t, ic]) => new RegExp(t, 'i').test(window.__wkNaam(e)) || [...e.querySelectorAll('mat-icon, [class*="material-icons"], [class*="material-symbols"]')].some((x) => new RegExp(ic).test(x.textContent.trim())), [AFMELD_TEKST.source, AFMELD_ICOON.source]).catch(() => false);
      if (ok) return el; }
    return null; };
  let el = await vind();
  if (!el) { // gebruikersmenu openen: een knop in de bovenbalk met een persoon-pictogram of een naam als "Account" of "Profile"
    const kand = page.locator('header button, header [role=button], [role=toolbar] button, [class*="toolbar" i] button, [class*="topbar" i] button, [class*="header" i] button').filter({ visible: true });
    for (let i = Math.min(await kand.count(), 12) - 1; i >= 0 && !el; i--) {
      const k = kand.nth(i); const past = await k.evaluate((e) => /^(account_circle|person|person_outline|manage_accounts|more_vert|expand_more|arrow_drop_down)$/.test((e.querySelector('mat-icon, [class*="material-icons"], [class*="material-symbols"]')?.textContent || '').trim()) || /account|profile|profiel|user menu|gebruikersmenu/i.test(window.__wkNaam(e)) || !!e.querySelector('img[class*="avatar" i], [class*="avatar" i]')).catch(() => false);
      if (!past) continue;
      await k.click({ timeout: 3000 }).catch(() => {}); await sleep(700); el = await vind();
      if (!el) await page.keyboard.press('Escape').catch(() => {});
    }
  }
  if (!el) return false;
  await el.click({ timeout: 5000 }).catch(() => {}); await sleep(800);
  // Vraagt de portal "Bent u zeker?", dan bevestigen: afmelden is hier de bedoeling.
  const ja = page.locator('[role=dialog] button, [role=alertdialog] button, .modal button, mat-dialog-container button').filter({ visible: true });
  for (let i = 0; i < Math.min(await ja.count(), 6); i++) { const k = ja.nth(i); if (await k.evaluate((e, t) => new RegExp(t, 'i').test(window.__wkNaam(e)), AFMELD_JA.source).catch(() => false)) { await k.click({ timeout: 3000 }).catch(() => {}); break; } }
  return true;
}
// Wanneer vervalt het token in deze koppen vanzelf (ms)? null als er geen leesbaar token in zit. De waarde zelf wordt niet bewaard.
function tokenVervalt(headers) {
  const op = Object.values(headers || {}).flatMap((v) => String(v).match(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g) || []).map((t) => tokenInfo(t, Date.now() / 1000)).filter((t) => t && t.rest != null).map((t) => Date.now() + t.rest * 1000);
  return op.length ? Math.min(...op) : null;
}
// h = { request (zonder cookies), oud: { url, adres, headers } (alleen in het geheugen), opLogin(), zelf: async () => bool, schermUrl,
//       tegengehouden: () => verzoeken die de tool tijdens het afmelden zelf blokkeerde, wacht: ms tot de tweede meting }
async function afmelden(page, h) {
  const uit = { stand: 'niet uitgevoerd', adres: h.oud?.adres || null };
  if (!h.oud) { uit.stand = 'geen leesvraag met sessie gezien'; return uit; }
  const vraag = async () => { try { return (await h.request.get(h.oud.url, { maxRedirects: 0, timeout: 15000, failOnStatusCode: false, headers: h.oud.headers })).status(); } catch { return 0; } };
  // Eerst nagaan dat de leesvraag buiten de browser werkt met de sessie: anders zegt het antwoord na afmelden niets.
  uit.vooraf = await vraag();
  if (!(uit.vooraf >= 200 && uit.vooraf < 300)) { uit.stand = 'controle vooraf mislukt'; return uit; }
  uit.wie = (await klikAfmelden(page)) ? 'tool' : (await h.zelf()) ? 'keurder' : null;
  if (!uit.wie) { uit.stand = 'geen afmeldknop gevonden'; return uit; }
  for (let i = 0; i < 20 && !(await h.opLogin()); i++) await sleep(500);
  if (!(await h.opLogin())) { uit.stand = 'aanmeldscherm verscheen niet'; return uit; }
  await sleep(2000);
  uit.na = await vraag(); uit.stand = 'gedaan'; uit.tegengehouden = h.tegengehouden ? h.tegengehouden() : [];
  // En via de browser: een scherm van de portal opnieuw openen.
  try { await page.goto(h.schermUrl, { waitUntil: 'load', timeout: 30000 }); await sleep(1500); uit.schermNa = (await h.opLogin()) ? 'aanmeldscherm' : 'nog open'; } catch { uit.schermNa = null; }
  // Werkt de oude sessie vlak na het afmelden nog, dan kan de dienst het afmelden ook later merken (bv. door een cache): na enkele minuten nog één keer vragen.
  if (gelukt(uit.na) && !uit.tegengehouden.length && h.wacht !== 0) {
    const wacht = h.wacht ?? 300000; const vervalt = tokenVervalt(h.oud.headers);
    if (wacht >= 60000) console.log(`   De oude sessie werkt vlak na het afmelden nog. De tool wacht ${Math.round(wacht / 60000)} minuten en vraagt het dan nog één keer. Laat dit venster open.`);
    await sleep(wacht); uit.later = await vraag(); uit.laterNa = Math.round(wacht / 1000); if (vervalt && Date.now() >= vervalt) uit.verlopen = true;
  }
  return uit;
}
const gelukt = (s) => s >= 200 && s < 300;
// Wat de meting na het afmelden zegt. 'kort' = alleen vlak na het afmelden gemeten (zoals bij een oudere scan).
function afmeldUitkomst(af) {
  if (af?.stand !== 'gedaan') return 'niet gemeten';
  const open = gelukt(af.na) || af.schermNa === 'nog open';
  if (open && af.tegengehouden?.length) return 'tegengehouden';
  if (af.schermNa === 'nog open') return 'geldig';
  if (!af.na) return 'geen antwoord';
  if (!open) return 'geweigerd';
  if (!af.later) return 'kort';
  return gelukt(af.later) ? 'geldig' : af.verlopen ? 'verlopen' : 'vertraagd';
}
// Hoe zwaar het ticket weegt, past bij wat gemeten is: alleen "nog geldig na enkele minuten" staat vast als High.
function afmeldTicket(af) {
  const u = afmeldUitkomst(af);
  if (u === 'kort') return { zekerheid: 'aanwijzing', titel: L`Sessie werkt nog vlak na het afmelden` };
  if (u === 'vertraagd') return { prioriteit: 'laag', titel: L`Sessie vervalt pas enkele minuten na het afmelden` };
  if (u === 'verlopen') return { prioriteit: 'laag', zekerheid: 'aanwijzing', titel: L`Sessie blijft na het afmelden geldig tot het token vervalt` };
  return { titel: L`Sessie blijft geldig na afmelden` };
}

// CORS per dienst. Dat een API elke website toelaat, is gewoon bij een API die klanten vanuit hun eigen domein gebruiken, zolang de aanmelding in een
// kop zit: een vreemde website heeft die kop niet. Zwaar wordt het alleen waar de browser de aanmeldcookie zelf meestuurt (SameSite=None).
function corsPerDienst(scan) {
  const open = (scan.portaal?.diep?.actief?.herkomst || []).filter((x) => ['weerkaatst', 'null'].includes(x.toegelaten) || (x.toegelaten === 'elke herkomst' && x.metSessie));
  const cookiesVan = (host) => { const h = host.split(':')[0]; return [...new Set((scan.cookies || []).filter((c) => { const d = String(c.domain || '').replace(/^\./, ''); return d && c.sameSite === 'None' && /sess|sid|token|auth|login|jwt/i.test(c.name) && (h === d || h.endsWith(`.${d}`)); }).map((c) => c.name))]; };
  // "*" samen met cookies weigert de browser zelf: dat is geen risico.
  const alle = open.map((x) => ({ ...x, cookies: x.metSessie && x.toegelaten !== 'elke herkomst' ? cookiesVan(x.host) : [] }));
  return { risico: alle.filter((x) => x.cookies.length), bedoeld: alle.filter((x) => !x.cookies.length) };
}

// --- Van metingen naar testcases, bevindingen en een overzicht voor het rapport ------------------------------------------
const dagen = (sec) => (sec >= 172800 ? L`${Math.round(sec / 86400)} dagen` : sec >= 7200 ? L`${Math.round(sec / 3600)} uur` : L`${Math.max(1, Math.round(sec / 60))} minuten`);
const TWEEDE_STAP = /^(mfa|otp|totp|hwk|swk|sms|tel|fpt|face|iris|retina|vbm|pop|sc|wia|rsa|kba|user|pin)$/i; // waarden van amr (RFC 8176) die op een tweede factor wijzen
const hostVan = (adres, originHost) => (!adres || adres.startsWith('/') ? originHost : adres.split(/[/?]/)[0]);
// Korte Nederlandse omschrijving van de regels van axe-core die het vaakst voorkomen; voor de rest de (Engelse) uitleg van axe zelf.
const AXE_NL = {
  'color-contrast': 'Tekst heeft te weinig contrast met de achtergrond', 'target-size': 'Klikdoelen zijn kleiner dan 24 pixels en staan te dicht op elkaar', 'link-name': 'Links zonder naam voor schermlezers',
  'image-alt': 'Afbeeldingen zonder tekstalternatief', 'aria-required-attr': 'ARIA-rollen missen een verplicht attribuut', 'aria-valid-attr-value': 'ARIA-attributen met een ongeldige waarde', 'aria-allowed-attr': 'ARIA-attributen die niet bij de rol horen',
  'aria-required-children': 'ARIA-rollen missen verplichte onderliggende elementen', 'aria-required-parent': 'ARIA-rollen staan niet in het juiste bovenliggende element', 'aria-hidden-focus': 'Verborgen elementen kunnen toch de focus krijgen',
  'duplicate-id-aria': 'Dezelfde id komt meer dan eens voor en wordt door ARIA gebruikt', 'nested-interactive': 'Bedienbare elementen staan in elkaar genest', 'scrollable-region-focusable': 'Een schuifbaar gebied is niet met het toetsenbord te bereiken',
  'meta-viewport': 'Inzoomen is uitgeschakeld', 'document-title': 'De pagina heeft geen titel', 'list': 'Lijsten zijn niet juist opgebouwd', 'listitem': 'Lijstitems staan niet in een lijst', 'aria-tab-name': 'Tabbladen zonder naam voor schermlezers',
  'aria-input-field-name': 'Invoervelden zonder naam voor schermlezers', 'aria-toggle-field-name': 'Schakelaars zonder naam voor schermlezers', 'aria-dialog-name': 'Dialoogvensters zonder naam', 'aria-progressbar-name': 'Voortgangsbalken zonder naam voor schermlezers', 'frame-title': 'Ingebedde vensters zonder titel',
  'aria-roles': 'Ongeldige ARIA-rollen', 'aria-valid-attr': 'Onbestaande ARIA-attributen', 'aria-prohibited-attr': 'ARIA-attributen die op dit element niet mogen', 'td-headers-attr': 'Tabelcellen verwijzen naar een kop die niet bestaat',
  'label-content-name-mismatch': 'De zichtbare tekst van een knop komt niet voor in zijn naam', 'autocomplete-valid': 'Ongeldige waarde voor autocomplete', 'svg-img-alt': 'SVG-afbeeldingen zonder tekstalternatief', 'role-img-alt': 'Afbeeldingen (role=img) zonder tekstalternatief',
};

// Testcases van pakket C. add = de functie van portaalTests.
function tests(scan, add) {
  const d = scan.portaal?.diep; if (!d) return { afmelden: false };
  const st = d.storing;
  if (st) {
    const f = [];
    if (st.api?.verzoeken && !st.api.melding) f.push(L`Bij een serverfout (antwoord 503 op elke gegevensvraag) verscheen op het scherm ${st.api.scherm} geen melding${st.api.scriptfouten ? L`, en er liepen ${st.api.scriptfouten} scripts vast` : ''}.`);
    if (st.offline && !st.offline.melding) f.push(L`Zonder netwerk verscheen geen melding.`);
    add('storing-melding', 'middel', L`Bij een storing ziet de gebruiker een waarschuwing`, L`Bij een storing toont de portal een waarschuwing`,
      L`Valt de server of het netwerk weg, dan toont de portal geen waarschuwing. Een dispatcher kan dan naar verouderde gegevens kijken zonder het te weten.`,
      L`Nagebootst in de browser van de keurder: eerst krijgt elke gegevensvraag een antwoord 503, daarna valt het netwerk weg. De server merkt daar niets van.`,
      st.fout ? { nota: L`Niet te beoordelen: de proef liep fout (${st.fout}).` } : f.length ? { fout: f } : (!st.api?.verzoeken && !st.offline) ? { nota: L`Niet te beoordelen: er was geen gegevensvraag om te laten mislukken.` } : {},
      [st.api?.verzoeken ? { title: L`Serverfout (503) op elke gegevensvraag`, ok: !!st.api.melding } : null, st.offline ? { title: L`Geen netwerk`, ok: !!st.offline.melding } : null].filter(Boolean));
    add('live-herstel', 'hoog', L`Live verbinding herstelt vanzelf na een onderbreking`, L`De live verbinding herstelt vanzelf na een onderbreking`,
      L`Na een korte netwerkonderbreking komt de live verbinding niet vanzelf terug. Tot de dispatcher de pagina herlaadt, komen nieuwe alarmen niet binnen.`,
      L`Nagebootst in de browser: het netwerk valt weg, de open verbindingen sluiten, en daarna is het netwerk terug. De tool wacht 30 seconden op een nieuwe verbinding, zonder te herladen.`,
      st.fout || !st.herstel ? { nota: L`Niet gemeten.` } : !st.herstel.hadWs ? { nota: L`Niet te beoordelen: er stond geen live verbinding open op het moment van de proef.` }
        : st.herstel.ms === null ? { fout: [L`Na de onderbreking opende de portal binnen 30 seconden geen nieuwe live verbinding.`] } : {});
  }
  const a = d.actief?.stand === 'uitgevoerd' ? d.actief : null; let afmelden = false;
  if (a) {
    const z = a.zonder.getest; const lek = z.filter((x) => x.uitkomst === 'gegevens');
    add('api-zonder-sessie', 'hoog', L`Elke API weigert een leesvraag zonder aanmelding`, L`De API’s weigeren een leesvraag zonder aanmelding`,
      L`Een of meer API-adressen geven persoonsgegevens aan wie niet aangemeld is. Iedereen die het adres kent, kan die gegevens opvragen.`,
      L`De ${z.length} leesadressen die de portal zelf opvroeg, elk één keer gevraagd zonder sessie, op ${a.hosts.join(', ') || L`geen host`}. Alleen de statuscode is bewaard.`,
      { fout: lek.map((x) => L`GET ${x.adres}: antwoord ${x.status} met persoonsvelden, zonder aanmelding`), nota: !z.length ? L`Niet te beoordelen: geen leesadressen op een bevestigde testomgeving.` : a.zonder.gestopt ? L`Niet volledig: ${a.zonder.gestopt}.` : null },
      z.map((x) => ({ title: `GET ${x.adres}: ${x.status || L`geen antwoord`}`, ok: x.uitkomst !== 'gegevens' })));
    const af = a.afmelden || {}; afmelden = true; const f = []; const u = afmeldUitkomst(af);
    if (af.stand === 'gedaan' && gelukt(af.na)) f.push(af.later ? L`Vlak na het afmelden kreeg GET ${af.adres} met de oude sessie nog antwoord ${af.na}, en na ${dagen(af.laterNa)} antwoord ${af.later}.` : L`Na het afmelden kreeg GET ${af.adres} met de oude sessie nog antwoord ${af.na}.`);
    if (af.stand === 'gedaan' && af.schermNa === 'nog open') f.push(L`Na het afmelden opende een scherm van de portal nog zonder aanmeldscherm.`);
    add('afmelden', 'hoog', L`Na afmelden is de sessie ook op de server ongeldig`, L`Na afmelden weigert de server de oude sessie`,
      u === 'kort' ? L`Vlak na het afmelden werkte de oude sessie op de server nog. Of ze daarna vervalt, is niet gemeten. Blijft ze geldig, dan kan wie de sessie eerder kopieerde (bijvoorbeeld op een gedeelde computer) ermee blijven werken.`
        : u === 'vertraagd' ? L`Na het afmelden werkt de oude sessie op de server nog even. Enkele minuten later weigert de server ze wel. Te bevestigen dat die vertraging aanvaardbaar is.`
          : u === 'verlopen' ? L`Na het afmelden werkte de oude sessie op de server nog tot het token vanzelf verviel. Het afmelden zelf maakte ze niet zichtbaar ongeldig.`
            : L`Na het afmelden blijft de sessie op de server geldig. Wie de sessie eerder kon kopiëren (bijvoorbeeld op een gedeelde computer), kan ermee blijven werken.`,
      L`Helemaal op het einde${af.wie === 'keurder' ? L` meldde de keurder zich af` : L` klikte de tool op afmelden`}. Daarna herhaalde ze één leesvraag met de oude sessie, en opende ze een scherm opnieuw. Alleen de eigen sessie van de keurder.` + (af.later ? L` Omdat de oude sessie nog werkte, vroeg de tool het na ${dagen(af.laterNa)} nog één keer.` : ''),
      af.stand !== 'gedaan' ? { nota: L`Niet te beoordelen: ${af.stand}.` } : u === 'tegengehouden' ? { nota: L`Niet te beoordelen: tijdens het afmelden hield de tool zelf ${af.tegengehouden.slice(0, 3).join(', ')} tegen. Mogelijk hoort dat verzoek bij het afmelden. Te controleren met de stappen: meld af in een gewone browser en herhaal de vraag.` }
        : u === 'geen antwoord' ? { nota: L`Niet te beoordelen: de dienst gaf na het afmelden geen antwoord.` } : { fout: f },
      af.stand === 'gedaan' ? [{ title: L`Leesvraag met de sessie vóór het afmelden: ${af.vooraf}`, ok: true }, { title: L`Dezelfde leesvraag na het afmelden: ${af.na || L`geen antwoord`}`, ok: !gelukt(af.na) }, ...(af.later ? [{ title: L`Dezelfde leesvraag ${dagen(af.laterNa)} na het afmelden: ${af.later}`, ok: !gelukt(af.later) }] : []), { title: L`Scherm opnieuw openen: ${af.schermNa || L`niet gemeten`}`, ok: af.schermNa !== 'nog open' }] : []);
  }
  return { afmelden };
}

// Bevindingen van pakket C die niet uit een testcase komen.
function bevindingen(scan) {
  const d = scan.portaal?.diep; const out = []; if (!d) return out;
  const originHost = new URL(scan.origin).host; const hoofd = scan.pages.filter((p) => !p.sub);
  // C5: wachtwoord, pincode of sleutel volledig in een antwoord.
  const geheim = new Map();
  for (const p of scan.pages) for (const a of p.api || []) for (const g of a.geheim || []) { if (!['volledig', 'hash'].includes(g.klasse)) continue;
    const k = `${a.methode} ${a.adres}`; if (!geheim.has(k)) geheim.set(k, { adres: a.adres, velden: new Map(), schermen: new Set() }); geheim.get(k).velden.set(g.veld, g.klasse); geheim.get(k).schermen.add(p.naam); }
  if (geheim.size) {
    const velden = [...new Set([...geheim.values()].flatMap((x) => [...x.velden.keys()]))]; const hash = [...geheim.values()].some((x) => [...x.velden.values()].includes('hash'));
    const schermen = [...new Set([...geheim.values()].flatMap((x) => [...x.schermen]))];
    out.push({ key: 'portaal|geheim-in-antwoord', prioriteit: hash ? 'hoog' : 'middel', zekerheid: 'vastgesteld', categorie: 'Beveiliging', pagina: schermen.slice(0, 4).join(', '), aantal: geheim.size,
      hosts: [...new Set([...geheim.values()].map((x) => hostVan(x.adres, originHost)))], titel: L`Wachtwoord, pincode of sleutel staat volledig in een API-antwoord`,
      klant: L`De API stuurt ${velden.length === 1 ? L`het veld` : L`velden als`} ${velden.slice(0, 3).join(', ')} met ${hash ? L`de hash van een wachtwoord of ` : ''}de volledige waarde naar de browser. Wie het scherm mag openen of op het toestel kan meekijken, krijgt die waarde in handen.`,
      webbouwer: [...geheim].slice(0, 8).map(([k, x]) => `${k}: ${[...x.velden].map(([v, kl]) => `${v} (${kl === 'hash' ? 'hash' : L`volledige waarde`})`).join(', ')}`).join(' | ') + L`. Alleen de veldnaam is bewaard, nooit de waarde. Gezien met het account van de keurder; of andere rollen deze velden ook krijgen, is niet getest.` });
  }
  // C4: hoe lang een token geldig blijft, en of er een tweede aanmeldstap in staat.
  const tokens = d.sessie?.tokens || []; const toegang = tokens.filter((t) => t.soort === 'toegangstoken');
  const lang = toegang.filter((t) => !t.vervalt || (t.geldig || t.rest || 0) > 86400);
  if (lang.length) { const t = lang[0]; const nooit = !t.vervalt;
    out.push({ key: 'portaal|sessie-lang', prioriteit: nooit ? 'middel' : 'laag', zekerheid: 'vastgesteld', categorie: 'Beveiliging', pagina: '/', titel: nooit ? L`Aanmeldtoken vervalt nooit` : L`Aanmeldtoken blijft lang geldig`,
      klant: nooit ? L`Het token dat de aanmelding bewijst, heeft geen vervaldatum. Wie het ooit bemachtigt, kan het blijven gebruiken.` : L`Het token dat de aanmelding bewijst, blijft ${dagen(t.geldig || t.rest)} geldig. Wie het bemachtigt, kan het al die tijd gebruiken.`,
      webbouwer: L`Toegangstoken in ${t.opslag} (${t.sleutel}): ${nooit ? L`geen exp` : `exp - iat = ${t.geldig ?? '?'} s`}${t.uitgever ? L`, uitgever ${t.uitgever}` : ''}. Alleen de vervaltijd gelezen, niet de waarde van het token. Gangbaar: een toegangstoken van minuten tot een uur, met een vernieuwtoken dat de server kan intrekken.` }); }
  const metAmr = tokens.find((t) => t.amr && t.amr.length);
  if (metAmr && !metAmr.amr.some((x) => TWEEDE_STAP.test(x))) out.push({ key: 'portaal|geen-tweede-stap', prioriteit: 'te beoordelen', zekerheid: 'aanwijzing', categorie: 'Beveiliging', pagina: '/', titel: L`Geen tweede aanmeldstap gezien bij een beheerdersaccount`,
    klant: L`Bij het account van de keurder, een beheerder, staat in het token geen tweede aanmeldstap. Een gestolen wachtwoord volstaat dan om binnen te raken. Te bevestigen of een tweede stap verplicht kan worden.`,
    webbouwer: L`Claim amr in het token: ${metAmr.amr.join(', ')}. Geen waarde die op een tweede factor wijst (bv. otp, mfa, hwk). Alleen gelezen bij dit ene account.` });
  // C6: bekende lekken per versie (OSV.dev), en GeoServer waarvan de versie niet af te lezen is.
  for (const s of d.osv || []) { if (!s.aantal) continue; const zwaar = s.lekken.some((l) => ['CRITICAL', 'HIGH'].includes(l.ernst));
    out.push({ key: `sec|lek-versie|${s.naam}`, prioriteit: zwaar ? 'middel' : 'laag', zekerheid: 'aanwijzing', categorie: 'Beveiliging', pagina: '/', versie: s.versie, zwaar, aantal: s.aantal, hosts: /header Server op (\S+)/.test(s.bron) ? [s.bron.match(/header Server op (\S+)/)[1]] : [originHost],
      titel: L`${s.naam} ${s.versie}: ${s.aantal} ${s.aantal === 1 ? L`bekend lek` : L`bekende lekken`} voor deze versie`,
      klant: L`De portal gebruikt ${s.naam} ${s.versie}. Voor die versie ${s.aantal === 1 ? L`is 1 beveiligingslek` : L`zijn ${s.aantal} beveiligingslekken`} publiek bekend${zwaar ? L`, waaronder ernstige` : ''}. Of de portal er echt kwetsbaar voor is, hangt af van hoe ze de software gebruikt.`,
      webbouwer: L`${s.naam} ${s.versie} (${s.bron}). ${s.lekken.map((l) => `${l.id} (${l.ernst}${l.hersteld.length ? L`, hersteld in ${l.hersteld.join(' / ')}` : ''})`).join('; ')}${s.aantal > s.lekken.length ? L`; en ${s.aantal - s.lekken.length} andere` : ''}. Bron: OSV.dev, opgezocht op versienummer. Niets uitgeprobeerd.` }); }
  if ((d.geoserver || []).length) out.push({ key: 'sec|geoserver-versie', prioriteit: 'te beoordelen', zekerheid: 'aanwijzing', categorie: 'Beveiliging', pagina: '/', hosts: d.geoserver, titel: L`GeoServer: versie te bevestigen`,
    klant: L`De portal haalt kaarten op bij een GeoServer (${d.geoserver.join(', ')}). De versie is van buitenaf niet af te lezen. In 2024 werd een ernstig lek in GeoServer actief misbruikt (CVE-2024-36401). Te bevestigen dat de versie bijgewerkt is.`,
    webbouwer: L`Verzoeken naar /geoserver/ op ${d.geoserver.join(', ')}. Geen versienummer in de antwoorden die de portal zelf opvraagt, en de keuring vraagt geen andere adressen op. Veilig vanaf GeoServer 2.23.6, 2.24.4 en 2.25.2 (geoserver.org, CVE-2024-36401). Niets uitgeprobeerd.` });
  // C7: de API kaatst een vreemde herkomst terug. Per dienst beoordeeld: zie corsPerDienst.
  const { risico, bedoeld } = corsPerDienst(scan);
  const perDienst = (l) => l.map((x) => L`${x.host}: GET ${x.adres} met Origin ${VREEMDE_HERKOMST} gaf Access-Control-Allow-Origin ${x.toegelaten === 'weerkaatst' ? L`gelijk aan die herkomst` : x.toegelaten === 'null' ? 'null' : '*'}${x.metSessie ? L` en Access-Control-Allow-Credentials true` : ''}${x.cookies.length ? L`; cookies met SameSite=None: ${x.cookies.join(', ')}` : ''}`).join(' | ') + L`. Eén leesvraag per dienst, zonder sessie.`;
  if (risico.length) out.push({ key: 'sec|api-cors-weerkaatst', prioriteit: 'hoog', zekerheid: 'aanwijzing', categorie: 'Beveiliging', pagina: '/', hosts: risico.map((x) => x.host), titel: L`Elke website kan verzoeken met de aanmeldcookie sturen en het antwoord lezen`,
    klant: L`Op ${risico.map((x) => x.host).join(', ')} is elke website toegelaten, en de browser stuurt de aanmeldcookie ook vanaf andere websites mee. Volstaat die cookie als aanmelding, dan kan een kwaadwillige website gegevens lezen in de browser van een aangemelde gebruiker. Of ze volstaat, is niet getest.`,
    webbouwer: perDienst(risico) + L` Te bevestigen: vraag hetzelfde adres op met alleen de cookie, zonder de kop met het token. Antwoordt de dienst dan met gegevens, dan is het risico reëel.` });
  if (bedoeld.length) out.push({ key: 'sec|api-cors-open', prioriteit: 'te beoordelen', zekerheid: 'aanwijzing', categorie: 'Beveiliging', pagina: '/', aantal: bedoeld.length, hosts: bedoeld.map((x) => x.host), titel: L`API is open voor elke website: te bevestigen dat het zo bedoeld is`,
    klant: L`De API aanvaardt verzoeken van elke website. Dat is gewoon bij een API die klanten vanuit hun eigen domein gebruiken. De keuring zag bij deze diensten geen aanmeldcookie die de browser vanaf andere websites meestuurt. Te bevestigen dat dit zo bedoeld is.`,
    webbouwer: perDienst(bedoeld) + L` De kop Access-Control-Allow-Credentials is alleen nodig als de aanmelding via een cookie loopt.` });
  // C2: adressen die zonder aanmelding antwoorden, zonder persoonsvelden: openbaar bedoeld?
  const vrij = (d.actief?.zonder?.getest || []).filter((x) => x.uitkomst === 'open');
  if (vrij.length) out.push({ key: 'portaal|api-open', prioriteit: 'te beoordelen', zekerheid: 'aanwijzing', categorie: 'Beveiliging', pagina: '/', aantal: vrij.length, hosts: [...new Set(vrij.map((x) => hostVan(x.adres, originHost)))], titel: L`API-adressen antwoorden zonder aanmelding`,
    klant: L`${vrij.length === 1 ? L`Eén API-adres antwoordt` : L`${vrij.length} API-adressen antwoorden`} ook zonder aanmelding. Er zaten geen persoonsvelden in. Te bevestigen dat ${vrij.length === 1 ? L`dit adres` : L`deze adressen`} openbaar bedoeld ${vrij.length === 1 ? 'is' : 'zijn'}.`,
    webbouwer: vrij.slice(0, 10).map((x) => `GET ${x.adres} (${x.status})`).join(', ') + L`${vrij.length > 10 ? L` en ${vrij.length - 10} andere` : ''}. Elk adres één keer gevraagd zonder sessie; alleen de statuscode bewaard.` });
  // C8: axe-core, per regel over alle schermen heen; en de toetsenbordronde.
  const regels = new Map();
  for (const p of scan.pages) for (const v of p.axe?.regels || []) { if (!regels.has(v.id)) regels.set(v.id, { ...v, aantal: 0, schermen: [] }); const r = regels.get(v.id); r.aantal += v.aantal; r.schermen.push({ naam: p.naam, aantal: v.aantal, waar: v.waar }); if (['critical', 'serious'].includes(v.impact)) r.impact = v.impact; }
  let axeVersie = '4.10'; try { axeVersie = require('axe-core').version.split('.').slice(0, 2).join('.'); } catch { /* vaste waarde */ }
  for (const r of regels.values()) { const zwaar = ['critical', 'serious'].includes(r.impact); const sc = r.wcag[0];
    out.push({ key: `a11y|${r.id}`, prioriteit: zwaar ? 'middel' : 'laag', zekerheid: 'vastgesteld', categorie: 'Toegankelijkheid', pagina: r.schermen.length === 1 ? r.schermen[0].naam : L`${r.schermen.length} schermen`, aantal: r.aantal, gewicht: Math.min(1, 2 / regels.size),
      titel: W(AXE_NL[r.id]) || r.help, wcagRef: sc ? `WCAG 2.2 – ${sc} (axe-core: ${r.id})` : `axe-core: ${r.id}`,
      klant: L`${AXE_NL[r.id] || r.help}: ${r.aantal} ${r.aantal === 1 ? 'element' : 'elementen'} op ${r.schermen.length === 1 ? L`het scherm ${r.schermen[0].naam}` : L`${r.schermen.length} schermen`}. ${zwaar ? L`Dat hindert gebruikers met een beperking ernstig.` : L`Dat hindert gebruikers met een beperking.`}`,
      webbouwer: L`axe-core regel ${r.id}${sc ? ` (WCAG ${r.wcag.join(', ')})` : ''}: ${r.schermen.slice(0, 6).map((x) => `${x.naam}: ${x.aantal}${x.waar.length ? ` (${x.waar.join(', ')})` : ''}`).join(' | ')}${r.schermen.length > 6 ? L` | en ${r.schermen.length - 6} andere schermen` : ''}. Uitleg: https://dequeuniversity.com/rules/axe/${axeVersie}/${r.id}` }); }
  const fr = scan.pages.filter((p) => p.focus && p.focus.elementen); const zonder = fr.reduce((a, p) => a + p.focus.zonder, 0); const alle = fr.reduce((a, p) => a + p.focus.elementen, 0);
  if (zonder >= 2) out.push({ key: 'a11y|focus-zichtbaar', prioriteit: 'laag', zekerheid: 'aanwijzing', categorie: 'Toegankelijkheid', pagina: fr.length === 1 ? fr[0].naam : L`${fr.length} schermen`, aantal: zonder, gewicht: Math.min(1, 2 / (regels.size + 1)),
    titel: L`Geen zichtbare focus bij bediening met het toetsenbord`, wcagRef: L`WCAG 2.2 – 2.4.7 Focus zichtbaar (niveau AA)`,
    klant: L`Wie de portal met het toetsenbord bedient, ziet bij ${zonder} van de ${alle} elementen niet waar de focus staat.`,
    webbouwer: L`Toetsenbordronde met Tab op ${fr.map((p) => L`${p.naam}: ${p.focus.zonder} van ${p.focus.elementen}`).join(' | ')}. Zonder zichtbare verandering bij focus: ${[...new Set(fr.flatMap((p) => p.focus.voorbeelden))].slice(0, 5).join(', ')}. Gemeten op rand, omlijning, schaduw, kleur en achtergrond van het element; een andere aanduiding ziet de tool niet.` });
  void hoofd;
  return out;
}

// Wat pakket C mat, als rijen voor het rapport: controle, uitkomst en toelichting.
function overzicht(scan) {
  const d = scan.portaal?.diep; if (!d) return []; const rij = (controle, uitkomst, toelichting) => ({ controle, uitkomst, toelichting }); const uit = [];
  const st = d.storing;
  if (st && !st.fout) {
    if (st.api) uit.push(rij(L`Storing: serverfout`, !st.api.verzoeken ? L`niet gemeten` : st.api.melding ? L`waarschuwing getoond` : L`geen waarschuwing`, st.api.verzoeken ? L`Op het scherm ${st.api.scherm} kregen ${st.api.verzoeken} gegevensvragen in de browser een antwoord 503.${st.api.scriptfouten ? L` ${st.api.scriptfouten} scripts liepen vast.` : ''}` : L`Er was geen gegevensvraag om te laten mislukken.`));
    if (st.offline) uit.push(rij(L`Storing: geen netwerk`, st.offline.melding ? L`waarschuwing getoond` : L`geen waarschuwing`, L`Het netwerk van de browser viel weg op het scherm ${st.offline.scherm}.`));
    if (st.herstel) uit.push(rij(L`Storing: live verbinding`, !st.herstel.hadWs ? L`niet gemeten` : st.herstel.ms === null ? L`herstelt niet vanzelf` : L`herstelt vanzelf`, !st.herstel.hadWs ? L`Er stond geen live verbinding open.` : st.herstel.ms === null ? L`Binnen 30 seconden na de onderbreking kwam er geen nieuwe verbinding.` : L`Nieuwe verbinding ${G((st.herstel.ms / 1000).toFixed(1).replace('.', ','))} s nadat het netwerk terug was.`));
  } else if (st?.fout) uit.push(rij(L`Storing nabootsen`, L`niet gemeten`, L`De proef liep fout (${st.fout}).`));
  const tokens = d.sessie?.tokens || [];
  if (d.sessie) uit.push(rij(L`Sessie`, tokens.length ? L`${tokens.length} ${tokens.length === 1 ? 'token' : 'tokens'} gelezen` : d.sessie.viaCookie ? L`via een cookie` : L`niet af te lezen`,
    [tokens.map((t) => `${W(t.soort)} in ${t.opslag} (${t.sleutel}): ${t.vervalt ? L`geldig ${dagen(t.geldig || t.rest || 0)}` : L`zonder vervaldatum`}${t.uitgever ? L`, uitgever ${t.uitgever}` : ''}${t.amr ? L`, aanmeldmethodes ${t.amr.join(', ')}` : ''}`).join('; '),
      (scan.cookies || []).filter((c) => /sess|sid|token|auth|login|jwt/i.test(c.name)).map((c) => `cookie ${c.name}: ${c.sessie ? L`tot de browser sluit` : c.dagen !== undefined ? L`${c.dagen} dagen` : L`vervaltijd onbekend`}`).join('; '),
      tokens.some((t) => t.amr) ? '' : L`Of een tweede aanmeldstap verplicht is, valt niet af te lezen.`].filter(Boolean).join('. ') + L`. Alleen namen en vervaltijden, nooit de waarde.`));
  const soft = d.osv?.length ? d.osv : d.software || [];
  if (soft.length || (d.geoserver || []).length) uit.push(rij(L`Software en bekende lekken`, (d.osv || []).some((s) => s.aantal) ? L`lekken bekend voor een versie` : (d.osv || []).some((s) => s.stand === 'opgezocht') ? L`geen bekende lekken` : L`versies gelezen`,
    [...soft.map((s) => `${s.naam} ${s.versie} (${s.bron}): ${s.stand === 'opgezocht' ? (s.aantal ? L`${s.aantal} bekende lekken` : L`geen bekende lekken`) : s.stand === 'niet bereikbaar' ? L`niet opgezocht, OSV.dev was niet bereikbaar` : L`niet opgezocht`}`),
      ...(d.geoserver || []).map((h) => L`GeoServer op ${h}: versie niet af te lezen`)].join('; ') + '.'));
  const metAxe = scan.pages.filter((p) => p.axe?.regels); const regels = new Set(metAxe.flatMap((p) => p.axe.regels.map((r) => r.id))); const fr = scan.pages.filter((p) => p.focus && p.focus.elementen);
  if (metAxe.length) uit.push(rij(L`Toegankelijkheid`, regels.size ? L`${regels.size} ${regels.size === 1 ? 'regel' : 'regels'} geschonden` : L`geen overtredingen`, L`axe-core op ${metAxe.length} schermen, WCAG 2.2 niveau A en AA met klikdoelen van 24 pixels.${fr.length ? L` Toetsenbordronde op ${fr.length} schermen: ${fr.reduce((a, p) => a + p.focus.zonder, 0)} van ${fr.reduce((a, p) => a + p.focus.elementen, 0)} elementen zonder zichtbare focus.` : ''}`));
  if (d.onder) uit.push(rij(L`Tabbladen en detailschermen`, L`${d.onder.geopend} geopend`, L`${d.onder.tabbladen} ${d.onder.tabbladen === 1 ? 'tabblad' : 'tabbladen'} en ${d.onder.details} keer de eerste rij van een tabel. Alleen openen.${d.onder.wsTegengehouden ? L` ${d.onder.wsTegengehouden} ${d.onder.wsTegengehouden === 1 ? 'bericht' : 'berichten'} over de live verbinding tegengehouden.` : ''}`));
  const a = d.actief || {};
  if (a.stand !== 'uitgevoerd') uit.push(rij(L`Actieve controles`, L`niet uitgevoerd`, a.stand === 'niet gekozen' ? L`De keurder koos om alleen te kijken.` : L`Alleen op vraag: API’s zonder aanmelding, herkomst (CORS) en afmelden.`));
  else {
    const z = a.zonder.getest; const tel = (u) => z.filter((x) => x.uitkomst === u).length;
    uit.push(rij(L`API’s zonder aanmelding`, tel('gegevens') ? L`gegevens zonder aanmelding` : tel('open') ? L`enkele adressen open` : z.length ? L`alles dicht` : L`niet gemeten`, L`${z.length} leesadressen op ${a.hosts.join(', ') || L`geen host`}: ${tel('dicht')} geweigerd (401 of 403), ${tel('doorverwijzing')} doorverwezen, ${tel('open') + tel('leeg')} beantwoord zonder persoonsvelden, ${tel('gegevens')} met persoonsvelden, ${tel('andere') + tel(L`geen antwoord`)} andere.${a.zonder.gestopt ? L` Gestopt: ${a.zonder.gestopt}.` : ''}${a.nietBevestigd?.length ? L` Niet gevraagd op ${a.nietBevestigd.join(', ')} (niet bevestigd als testomgeving).` : ''}`));
    uit.push(rij(L`Herkomst (CORS)`, corsPerDienst(scan).risico.length ? L`met aanmeldcookie bij ${corsPerDienst(scan).risico.map((x) => x.host).join(', ')}` : (a.herkomst || []).some((x) => ['weerkaatst', 'null'].includes(x.toegelaten)) ? L`vreemde herkomst toegelaten` : L`vreemde herkomst geweigerd`, (a.herkomst || []).map((x) => `${x.host}: ${x.toegelaten === 'geen' ? L`geen toelating` : W(x.toegelaten)}${x.metSessie ? L` met sessie` : ''}`).join('; ') + L`. Eén leesvraag per dienst.`));
    const af = a.afmelden || {}; const u = afmeldUitkomst(af);
    uit.push(rij(L`Afmelden`, { geweigerd: L`oude sessie geweigerd`, vertraagd: L`oude sessie pas later geweigerd`, verlopen: L`oude sessie geldig tot het token verviel`, kort: L`oude sessie werkt nog`, geldig: L`oude sessie werkt nog` }[u] || L`niet te beoordelen`, af.stand !== 'gedaan' ? `${W(af.stand)}.` : L`GET ${af.adres}: ${af.vooraf} vóór het afmelden, ${af.na || L`geen antwoord`} erna. Scherm opnieuw openen: ${af.schermNa || L`niet gemeten`}.` + (af.later ? L` Na ${dagen(af.laterNa)}: ${af.later}.` : '') + (u === 'tegengehouden' ? L` Zelf tegengehouden: ${af.tegengehouden.slice(0, 3).join(', ')}.` : '')));
  }
  return uit;
}

module.exports = { tests, bevindingen, overzicht, AXE_NL, WS_JS, klikModus, geheimen, geheimKlasse, tokenInfo, sessieInfo, leesSoftware, softwareUitHeaders, osv, OSV_PAKKET, axeScan, focusRonde, storing, zonderSessie, herkomst, afmelden, afmeldUitkomst, afmeldTicket, corsPerDienst, klikAfmelden, VREEMDE_HERKOMST, AANMELD_ADRES };

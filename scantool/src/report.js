// Stap 4: Nederlandstalig HTML-rapport (zaakvoerder + webdeveloper).
const { L, W, G, H, V, huidig } = require('./taal');
const fs = require('fs'); const path = require('path');
const LOGO = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', 'assets', 'logo.png')).toString('base64');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Een adres mag afbreken na een schuine streep, niet midden in een woord.
const zacht = (s) => esc(s).replace(/(?<=[^\s/])\/(?=[^\s/])/g, '/<wbr>');
const fmt = (iso) => new Date(iso).toLocaleString(huidig() === 'en' ? 'en-GB' : 'nl-BE', { timeZone: 'Europe/Brussels', dateStyle: 'long', timeStyle: 'short' });
const { prio } = require('./prio');
// Volgorde in de tabel voor de zaakvoerder: Very High eerst, dan High, Medium en Low.
const volgorde = (f) => (f.dringend ? 0 : ({ hoog: 1, middel: 2, laag: 3, 'te beoordelen': 4 }[f.prioriteit] ?? 5));
// Prioriteit als Very High, High, Medium of Low; "te beoordelen" toont als Low met een kleine vermelding.
const badge = (p, dringend = false) => { const x = prio(p, dringend); return `<span class="b" style="background:${x.bg};color:${x.fg}">${esc(x.naam)}</span>${p === 'te beoordelen' ? L` <span class="meta">te beoordelen</span>` : ''}`; };
const { scoreSite, SUB, subOf, subNaam } = require('./summary');
const diep = require('./diep');
const { typeNaam, ookNamen, beperktTekst, typeZekerheid } = require('./sitetype');
const wettelijk = require('./wettelijk');
const st = (s) => `<span class="s s-${s}">${esc(W(s))}</span>`;

function renderReport({ scan, cases, tests, compared, previousRun, unchecked = [], vorigeModus = null, dekking = null }) {
  const o = scan.origin; const fixed = compared.fixed;
  // Wat het team als verwacht of aanvaard risico markeerde, staat apart en telt niet mee.
  const cur = compared.current.filter((f) => !f.aanvaard && !f.buiten); const buiten = compared.current.filter((f) => f.buiten && !f.aanvaard); const aanvaard = compared.current.filter((f) => f.aanvaard);
  const n = (p) => cur.filter((f) => f.prioriteit === p).length;
  // Tabbladen en detailschermen (portalkeuring) tellen niet mee als scherm en hebben geen laadtijd.
  const hoofd = scan.pages.filter((p) => !p.sub); const subs = scan.pages.length - hoofd.length;
  const okPages = hoofd.filter((p) => p.status && p.status < 400).length;
  const avg = Math.round(hoofd.reduce((a, p) => a + (p.loadMs || 0), 0) / Math.max(1, hoofd.length));
  const portaal = scan.modus === 'portaal'; const proc = portaal ? 'testcases' : 'klantprocessen'; const pags = portaal ? 'schermen' : "pagina's";
  const auto = cases.filter((c) => c.geautomatiseerd);
  const passed = tests.filter((t) => t.status === 'passed').length; const judged = tests.filter((t) => t.status !== 'skipped').length;
  const veilig = scoreSite(cur, tests, cases, scan.platform, scan.security?.dekking, scan.modus).per.veiligheid; const db = scan.security?.gegevens?.lekkendatabank;

  return H`<!doctype html><html lang="${huidig()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Websitekeuring ${esc(new URL(o).hostname)}</title><style>
:root{--ink:#1d2433;--mute:#5b6475;--line:#e3e6ec;--bg:#f7f8fa;--accent:#1f5f8b}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:1040px;margin:0 auto;padding:32px 20px 64px}header.top{border-bottom:3px solid var(--accent);padding-bottom:12px;margin-bottom:24px}
img.logo{height:40px;width:auto;display:block;margin-bottom:14px}.eyebrow{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--mute)}h1{margin:4px 0 2px;font-size:28px}h2{margin:36px 0 10px;font-size:20px}
.meta{color:var(--mute);font-size:14px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.card{background:#fff;border:1px solid var(--line);border-radius:8px;padding:14px}.card .v{font-size:26px;font-weight:650}.card .l{color:var(--mute);font-size:13px}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line);border-radius:8px;overflow:hidden;font-size:14px}
th,td{text-align:left;min-width:70px;padding:9px 12px;border-bottom:1px solid var(--line);vertical-align:top}th{background:#eef1f5;font-weight:600;font-size:13px}
tr:last-child td{border-bottom:0}code,.mono{font:12.5px ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere}td.adr{min-width:150px}td.adr.lang{min-width:215px}
.tk tr{break-inside:avoid}tr:has(th){break-after:avoid}h2,h3{break-after:avoid}td,th{overflow-wrap:break-word}
details>ul{margin:6px 0;padding:0;list-style:none}details>ul li{display:inline-block;vertical-align:top;min-width:33.3%;max-width:100%;padding:1px 12px 1px 12px;text-indent:-10px;overflow-wrap:anywhere}table:has(details>ul) td:last-child{min-width:150px}details>ul li::before{content:"• "}td.vld{overflow-wrap:anywhere}
.b,.s{display:inline-block;padding:1px 8px;border-radius:10px;font-size:12px;font-weight:600;white-space:nowrap}
.b-hoog{background:#fde2e1;color:#9b1c1c}.b-middel{background:#fdefd8;color:#8a4b00}.b-laag{background:#e6eef7;color:#1f4f7a}.b-te-beoordelen{background:#eceef2;color:#4a5160}
.s-nieuw{background:#fde2e1;color:#9b1c1c}.s-open{background:#fdefd8;color:#8a4b00}.s-hersteld{background:#dcf3e3;color:#1c6b3a}.s-gevonden{background:#eceef2;color:#4a5160}
.ok{color:#1c6b3a;font-weight:600}.warn{color:#b45d00;font-weight:600}.nok{color:#9b1c1c;font-weight:600}.note{background:#fff;border-left:4px solid var(--accent);padding:12px 16px;border-radius:4px;color:var(--mute);font-size:14px}
ol.fb{background:#fff;border:1px solid var(--line);border-radius:8px;padding:14px 14px 14px 36px}ol.fb li{margin:6px 0}
@page{size:A4;margin:14mm}@media print{body{background:#fff}main{padding:0}details{display:block}}
details{margin-top:8px}summary{cursor:pointer;color:var(--accent)}
.tk{background:#fff;border:1px solid var(--line);border-radius:8px;margin:12px 0;overflow:hidden;-webkit-box-decoration-break:clone;box-decoration-break:clone}.tk .kop{break-after:avoid;margin:0;padding:6px 12px;font-size:13px;color:var(--mute);border-bottom:1px solid var(--line)}.tk th,.tk td{padding:6px 12px}.tk h3{margin:0;padding:10px 12px;font-size:15px;background:#eef1f5;display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}
.tk table{border:0;border-radius:0}.tk th{width:128px;background:none;color:var(--mute);font-weight:600}.tk ol{margin:0;padding-left:18px}.tk .nr{font:13px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--accent)}
.d-gecontroleerd{color:#1c6b3a;font-weight:600}.d-deels{color:#b45d00;font-weight:600}.d-niet{color:#5b6475;font-weight:600}img.shot{max-width:100%;border:1px solid var(--line);margin-top:6px}
</style></head><body><main>
<header class="top"><img class="logo" src="${LOGO}" alt="websitekeuring.vlaanderen"><div class="eyebrow">Websitekeuring · ${previousRun ? 'herkeuring' : L`eerste keuring`} · ${portaal ? 'portalkeuring' : scan.modus === 'veilig' ? 'veilige versie' : 'uitgebreide versie'}</div>
<h1>${esc(new URL(o).hostname)}</h1><div class="meta"><a href="${huidig() === 'en' ? 'summary-en.pdf' : 'samenvatting.pdf'}">${portaal ? L`Samenvatting (1 pagina, PDF)` : 'Samenvatting voor de zaakvoerder (1 pagina, PDF)'}</a></div><div class="meta">Gecontroleerd op ${fmt(scan.scannedAt)}${previousRun ? L` · vergeleken met keuring van ${fmt(previousRun)}` : ''}</div>
${scan.modus === 'veilig' ? `<div class="meta">Veilige versie: alleen gelezen wat een gewone bezoeker ziet, met een trage crawl. Gevoelige adressen, lege formulieren en het winkelmandje werden niet getest; zie "Niet gecontroleerd".${compared.overgeslagen?.length ? ` ${compared.overgeslagen.length} meldingen van de vorige keuring werden niet opnieuw gecontroleerd en tellen niet als hersteld.` : ''}</div>` : ''}
${portaal ? L`<div class="meta">Portalkeuring: de keurder meldde zich zelf aan. Daarna werden ${hoofd.length} schermen${subs ? L` en ${subs} ${subs === 1 ? 'tabblad of detailscherm' : 'tabbladen en detailschermen'}` : ''} alleen bekeken; er werd niets aangemaakt, gewijzigd of verzonden.${scan.portaal?.diep?.actief?.stand === 'uitgevoerd' ? L` Op het einde volgden de actieve controles: leesvragen zonder aanmelding, één leesvraag met een vreemde herkomst, en afmelden.` : ''} Namen en gegevens uit de portal zijn niet bewaard.</div>
<div class="meta">Geteste versie: ${scan.portaal?.versie ? L`<b>${esc(Object.entries(scan.portaal.versie).map(([k, v]) => `${k} ${v}`).join(' · '))}</b> (zoals de portal ze zelf publiceert)` : L`niet bekend (de portal publiceert geen versie, of ze is bij deze scan niet bewaard)`}</div>` : ''}
${vorigeModus && vorigeModus !== (scan.modus || 'uitgebreid') ? L`<div class="meta">Let op: de vorige keuring gebruikte de ${vorigeModus === "veilig" ? "veilige" : "uitgebreide"} versie. De vergelijking is daardoor niet volledig.</div>` : ''}
${scan.sitetype ? `<div class="meta">Sitetype: <b>${esc(typeNaam(scan.sitetype))}</b> (${esc(typeZekerheid(scan.sitetype))})${scan.sitetype.ook?.length ? ` · ook ${esc(ookNamen(scan.sitetype).join(', '))}` : ''} · herkend aan: ${esc(scan.sitetype.signalen.slice(0, 3).join('; '))}</div>${beperktTekst(scan.sitetype) ? `<div class="meta">${esc(beperktTekst(scan.sitetype))}</div>` : ''}` : ''}</header>

<div class="cards">
<div class="card"><div class="v">${hoofd.length}</div><div class="l">${pags} gescand${scan.truncated ? L` (limiet ${scan.maxPages} bereikt)` : ''}${subs ? L`, plus ${subs} ${subs === 1 ? 'tabblad of detailscherm' : 'tabbladen en detailschermen'}` : ''}</div></div>
<div class="card"><div class="v" style="color:#9b1c1c">${n('hoog')}</div><div class="l">Very High of High</div></div>
<div class="card"><div class="v" style="color:#8a4b00">${n('middel')}</div><div class="l">Medium</div></div>
<div class="card"><div class="v">${n('laag') + n('te beoordelen')}</div><div class="l">Low</div></div>
<div class="card"><div class="v">${passed}/${judged}</div><div class="l">${proc} geslaagd${judged < tests.length ? L` (${tests.length - judged} niet te beoordelen)` : ''}</div></div>
${previousRun ? L`<div class="card"><div class="v" style="color:#1c6b3a">${fixed.length}</div><div class="l">hersteld sinds vorige keer</div></div>` : ''}
</div>

<h2>${portaal ? L`Overzicht van de bevindingen` : 'Samenvatting voor de zaakvoerder'}</h2>
${cur.length || fixed.length ? L`<table><tr>${portaal ? '<th>Ticket</th>' : ''}<th>Prioriteit</th><th>Wat er aan de hand is</th><th>${portaal ? L`Scherm` : 'Pagina'}</th><th>Status</th></tr>
${[...cur].sort((x, y) => volgorde(x) - volgorde(y)).map((f) => `<tr>${portaal ? `<td class="mono">${esc(f.nummer || '')}</td>` : ''}<td>${badge(f.prioriteit, f.dringend)}</td><td>${esc(f.klant)}</td><td class="mono adr">${zacht(f.pagina)}</td><td>${st(f.status)}</td></tr>`).join('')}
${fixed.map((f) => `<tr>${portaal ? `<td class="mono">${esc(f.nummer || '')}</td>` : ''}<td>${badge(f.prioriteit, f.dringend)}</td><td>${esc(f.klant)}</td><td class="mono adr">${zacht(f.pagina)}</td><td>${st('hersteld')}</td></tr>`).join('')}</table>`
    : L`<p class="ok">Binnen de afgesproken controles werden geen problemen gevonden.</p>`}
${aanvaard.length ? L`<h3 style="font-size:16px;margin:20px 0 8px">Aanvaard of verwacht</h3>
<p class="meta">Deze punten vond de keuring opnieuw, maar het team markeerde ze als verwacht gedrag of als aanvaard risico. Ze tellen niet mee in de score.</p>
<table><tr><th>Ticket</th><th>Wat er aan de hand is</th><th>Beslissing</th><th>Reden</th><th>Door</th></tr>
${aanvaard.map((f) => `<tr><td class="mono">${esc(f.nummer || '')}</td><td>${esc(f.klant)}</td><td>${esc(f.aanvaard.status)}</td><td>${esc(f.aanvaard.reden)}</td><td>${esc([f.aanvaard.door, f.aanvaard.datum].filter(Boolean).join(', ') || '–')}</td></tr>`).join('')}</table>` : ''}
${buiten.length ? L`<h3 style="font-size:16px;margin:20px 0 8px">Alleen voor schermlezers (niet ondersteund)</h3>
<p class="meta">De eigenaar geeft aan dat de portal bewust geen schermlezers ondersteunt. Deze punten tellen daarom niet mee in de score. Vraagt een klant toegankelijkheid volgens WCAG, dan is dit wat er nog openstaat. Contrast, klikdoelen en bediening met het toetsenbord raken elke gebruiker en tellen wel mee.</p>
<table><tr><th>Ticket</th><th>Wat er aan de hand is</th><th>Scherm</th></tr>
${buiten.map((f) => `<tr><td class="mono">${esc(f.nummer || '')}</td><td>${esc(f.klant)}</td><td class="mono adr">${zacht(f.pagina)}</td></tr>`).join('')}</table>` : ''}

<h2>Veiligheid per onderdeel</h2>
<p class="meta">De score Veiligheid (${veilig.score ?? L`niet gemeten`}) is die van het zwakste gecontroleerde onderdeel. Een aanwijzing (bv. een versie met een gekend lek, niet uitgeprobeerd) telt voor de helft. Een onderdeel dat niet of maar deels gecontroleerd kon worden en niets opleverde, krijgt geen score: geen meldingen is dan geen bewijs dat alles in orde is.</p>
<table><tr><th>Onderdeel</th><th>Score</th><th>Toestand</th><th>Meldingen</th></tr>
${SUB.map((x) => { const v = veilig.subs[x.id]; return `<tr><td>${subNaam(x, scan.modus)}</td><td>${v.score ?? '–'}</td><td style="color:${v.licht.c};font-weight:600">${v.licht.t}</td><td>${v.items.length ? v.items.map((f) => esc(f.titel || f.webbouwer || f.key)).join('<br>') : v.dekking === 'beperkt' ? L`Geen meldingen, maar ${portaal ? L`bij een portalkeuring` : 'in de veilige versie'} slechts deels gecontroleerd (zie "Niet gecontroleerd").` : v.dekking === 'niet' ? L`Niet gemeten (zie "Niet gecontroleerd").` : '–'}</td></tr>`; }).join('')}</table>

${privacySection(scan, cur)}

<h2>${portaal ? L`Uitgevoerde testcases` : 'Geteste klantprocessen'}</h2>
<p class="meta">${portaal ? L`De tests gebruiken de schermen uit het menu, met het testaccount van de keurder.` : `Klantreizen volgen de weg van een echte klant en stoppen vlak vóór de laatste klik: er werd niets besteld, betaald, gereserveerd of verstuurd.${auto.some((c) => c.data?.mandje) ? ' Voor de webshop werd één product in een winkelmandje gelegd; dat is geen bestelling.' : ''}`}</p>
<table><tr><th>Case</th><th>Wat werd getest</th><th>Resultaat</th></tr>
${auto.map((c) => { const t = tests.find((t) => t.id === c.id); const ok = t?.status === 'passed';
    return `<tr><td class="mono">${c.id}</td><td><b>${esc(c.titel)}</b><br><span class="meta">${esc(c.pagina?.replace(o, '') || '/')} · ${esc(c.waarom)}</span>
    ${t?.steps?.length ? L`<details><summary>${t.steps.length} stappen</summary><ul>${t.steps.map((s) => `<li class="${s.ok ? '' : 'nok'}">${esc(s.title)}</li>`).join('')}</ul></details>` : ''}</td>
    <td>${t?.status === 'skipped' ? L`<b>Niet te beoordelen</b><br><span class="meta">${esc((t.notes || []).join(' '))}</span>` : t ? (ok ? L`<span class="ok">Geslaagd</span>` : L`<span class="nok">Mislukt</span><br><span class="meta">${esc(t.errors.join(' '))}</span>`) : L`Niet uitgevoerd`}</td></tr>`; }).join('')}
</table>

${portaal ? L`<h2>Tickets voor het ontwikkelteam</h2>
<p class="meta">Elke bevinding is een ticket met een vast nummer, dat bij een herkeuring hetzelfde blijft. "Klaar wanneer" is de controle die de herkeuring uitvoert. Waar mogelijk staat er een verwijzing naar OWASP ASVS 5.0, de OWASP API Security Top 10 2023, WCAG 2.2 en een CWE-nummer; een ticket zonder verwijzing is een gewoon werkings- of snelheidspunt. Dezelfde lijst staat naast dit rapport als <code>bevindingen.csv</code> en <code>bevindingen.json</code>, klaar om te importeren. Is iets verwacht gedrag, dan kan het team dat met een reden op de aanvaard-lijst zetten.</p>
${[...cur, ...aanvaard, ...buiten, ...fixed].length ? [...cur, ...aanvaard, ...buiten, ...fixed].map((f) => ticketKaart(f)).join('') : L`<p>Geen tickets.</p>`}` : `<h2>Voor de webdeveloper</h2>
${portaal ? `<p class="meta">Elke bevinding verwijst waar mogelijk naar OWASP ASVS 5.0, de OWASP API Security Top 10 2023, WCAG 2.2 en een CWE-nummer. Bevindingen zonder referentie vallen buiten die kaders (bijvoorbeeld een scriptfout, traagheid of een geweigerd verzoek) en zijn gewone werkings- of snelheidspunten. Een machine-leesbare lijst van alle bevindingen staat naast dit rapport als <code>bevindingen.csv</code> en <code>bevindingen.json</code>, klaar om als tickets te importeren.</p>` : ''}
${[...cur, ...fixed].length ? `<table><tr><th>Categorie</th><th>Pagina</th><th>Meetgegevens</th><th>Status</th></tr>
${[...cur, ...fixed].map((f) => `<tr><td>${esc(W(f.categorie))}${f.categorie === 'Beveiliging' || f.key?.startsWith('cert|') ? ` · ${esc(W(SUB.find((x) => x.id === subOf(f.key)).naam))}` : ''}<br>${badge(f.prioriteit, f.dringend)}${f.zekerheid === 'aanwijzing' ? L` <span class="meta">aanwijzing</span>` : ''}</td><td class="mono">${esc(f.pagina)}</td><td><code>${esc(f.webbouwer)}</code>${f.norm && f.norm.length ? L`<br><span class="meta">Referentie: ${esc(f.norm.join(' · '))}</span>` : ''}${f.reden ? L`<br><span class="meta">Ernst: ${esc(f.reden)}</span>` : ''}
${f.screenshot ? `<details><summary>Screenshot</summary><img class="shot" src="${esc(f.screenshot)}" alt="screenshot"></details>` : ''}</td><td>${st(f.status)}</td></tr>`).join('')}</table>` : L`<p>Geen meldingen.</p>`}`}

<h2>Voorgestelde testcases</h2>
<p class="meta">${portaal ? L`Vaste testcases voor een portal.` : 'Automatisch afgeleid uit de scan en het sitetype, daarna door de keurder nagekeken en aangevuld.'} Wat niet automatisch kan, vraagt een afspraak met de eigenaar of een test met de hand.</p>
<table><tr><th>Case</th><th>Prioriteit</th><th>Testcase</th><th>Waarom</th><th>Uitgevoerd</th></tr>
${cases.map((c) => `<tr><td class="mono">${c.id}</td><td>${badge(c.prioriteit)}</td><td>${esc(c.titel)}<br><span class="mono meta">${esc(c.pagina?.replace(o, '') || '/')}</span></td><td>${esc(c.waarom)}</td>
<td>${c.geautomatiseerd ? L`Ja` : c.automatiseerbaar ? L`Niet gekozen` : c.type === 'handmatig' ? L`Met de hand` : c.alleenUitgebreid ? 'Niet in de veilige versie' : L`Na afspraak`}${c.bron === 'eigen' ? L`<br><span class="meta">eigen testcase</span>` : ''}</td></tr>`).join('')}</table>

<h2>Technische gegevens</h2>
<div class="cards">
<div class="card"><div class="v">${okPages}</div><div class="l">${pags} zonder fout</div></div>
<div class="card"><div class="v">${(avg / 1000).toFixed(1)} s</div><div class="l">gemiddelde laadtijd</div></div>
${portaal ? L`<div class="card"><div class="v">${(scan.security?.gegevens?.apiInventaris || []).length}</div><div class="l">API-adressen gezien</div></div>
${scan.cert && !scan.cert.viaProxy && scan.cert.daysLeft !== undefined ? L`<div class="card"><div class="v">${scan.cert.daysLeft}</div><div class="l">dagen geldig certificaat</div></div>` : ''}` : `<div class="card"><div class="v">${scan.linkChecks.length}</div><div class="l">unieke links gecontroleerd</div></div>
<div class="card"><div class="v">${scan.cert?.viaProxy ? '–' : scan.cert?.daysLeft ?? '–'}</div><div class="l">dagen geldig certificaat</div></div>`}
</div>
<details><summary>Alle gescande ${pags} (${scan.pages.length})</summary><table><tr><th>${portaal ? L`Scherm` : 'Pagina'}</th><th>Status</th><th>${portaal ? L`Na herladen` : 'Laadtijd'}</th>${portaal ? L`<th>Bij wisselen</th>` : ''}<th>Titel</th></tr>
${scan.pages.map((p) => `<tr><td class="mono adr">${zacht(p.url.replace(o, '') || '/')}</td><td>${p.status || 'fout'}</td><td>${p.sub ? '–' : `${p.loadMs} ms${p.metingen?.length === 3 ? L` <span class="meta">(middelste van 3)</span>` : ''}`}</td>${portaal ? `<td>${p.sub ? '–' : p.wisselMs != null ? `${p.wisselMs} ms` : L`<span class="meta">niet gemeten</span>`}</td>` : ''}<td>${esc(p.sub ? p.naam : p.title)}</td></tr>`).join('')}</table>
${portaal ? L`<p class="meta">Na herladen: tijd tot de pagina geladen is na een volledige herlaadbeurt. Bij wisselen: tijd tot de laatste gegevensvraag beantwoord is wanneer een gebruiker binnen de portal naar dit scherm gaat.</p>` : ''}</details>

${apiSection(scan)}

${portaal && scan.portaal?.diep ? L`<h2>Diepere controles</h2>
<p class="meta">Wat de keuring naast de schermen mat. Een storing is nagebootst in de browser van de keurder; de server merkt daar niets van. Van tokens, wachtwoorden en sleutels is nooit de waarde bewaard. De actieve controles sturen alleen leesvragen (GET), elk adres één keer.</p>
<table><tr><th style="width:22%">Controle</th><th style="width:22%">Uitkomst</th><th>Toelichting</th></tr>
${diep.overzicht(scan).map((r) => `<tr><td>${esc(r.controle)}</td><td><b>${esc(r.uitkomst)}</b></td><td>${esc(r.toelichting)}</td></tr>`).join('')}</table>` : ''}

${dekking ? L`<h2>Dekking: wat de keuring wel en niet bekeek</h2>
<p class="meta">Per hoofdstuk van OWASP ASVS 5.0, aangevuld met werking, snelheid en toegankelijkheid. "Deels" betekent: alleen wat zichtbaar is door te kijken, zonder afwijkende verzoeken. Geen bevindingen in een hoofdstuk dat niet of deels bekeken is, zegt dus weinig.</p>
<table><tr><th style="width:8%">ASVS</th><th style="width:20%">Onderwerp</th><th style="width:12%">Stand</th><th>Wel bekeken</th><th>Niet bekeken</th></tr>
${dekking.map((d) => `<tr><td class="mono">${esc(d.hoofdstuk || '–')}</td><td>${esc(d.onderwerp)}</td><td class="d-${esc(d.stand)}">${esc(W(d.stand))}</td><td>${esc(d.wel || '–')}</td><td>${esc(d.niet || '–')}</td></tr>`).join('')}</table>` : ''}

${unchecked.length || scan.cert?.viaProxy ? L`<h2>Niet gecontroleerd</h2><p class="note">${unchecked.length ? L`Dit werd niet beoordeeld (niet bereikbaar vanaf de meetlocatie, of bewust niet gecontroleerd):</p><ul class="note">${unchecked.map((u) => `<li>${esc(u)}</li>`).join('')}</ul><p class="note">` : ''}${scan.cert?.viaProxy && !portaal ? L`Het certificaat kon vanaf de meetlocatie niet betrouwbaar gelezen worden (verbinding via een proxy). ` : ''}Laadtijden zijn gemeten vanaf één plaats en kunnen afwijken van wat ${portaal ? 'gebruikers' : 'bezoekers'} ervaren.</p>` : ''}

<h2>Wat deze keuring wel en niet aantoont</h2>
<p class="note">Een waarschuwing is geen bewijs van een beveiligingslek. Deze keuring meldt uitsluitend wat binnen de afgesproken controles zichtbaar was. Ze wijzigt geen code, verstuurt geen formulieren en biedt geen herstellingen aan.
De keuring is informatief en gebeurde met toestemming van de eigenaar van de ${portaal ? 'portal' : 'website'}. Ze geeft geen garantie dat de ${portaal ? 'portal' : 'site'} veilig of foutloos is. Beslissingen op basis van dit rapport blijven de verantwoordelijkheid van de eigenaar; Websitekeuring is daarvoor niet aansprakelijk.
Dit is geen pentest: ${portaal ? L`er is alleen aangemeld met het testaccount` : 'er is niet ingelogd'}, er zijn geen formulieren ingevuld en geen aanvalsverzoeken gestuurd${portaal && scan.portaal?.diep?.actief?.stand === 'uitgevoerd' ? L` (wel gewone leesvragen zonder sessie en met een vreemde herkomst)` : ''}. Geen bevindingen betekent niet dat de ${portaal ? 'portal' : 'site'} veilig is.
${db ? ` Gekende lekken: vergeleken met de databank van ${esc(db.bron)} (opgehaald op ${fmt(db.opgehaald)}); een gevonden versie is een aanwijzing, het lek is niet uitgeprobeerd.` : ''}
${Object.keys(scan.steekproef || {}).length ? ` Steekproef: per sectie werden hoogstens ${scan.sectionCap} pagina's bekeken; overgeslagen: ${esc(Object.entries(scan.steekproef).map(([k, v]) => `/${k}/ (${v})`).join(', '))}.` : ''}
${scan.robotsDisallow.length ? ` Volgens robots.txt werden deze paden overgeslagen: ${esc(scan.robotsDisallow.join(', '))}.` : ''}</p>

${portaal ? '' : `<h2>Uw mening telt</h2>
<p class="note">Websitekeuring is in een gratis proefperiode. Uw antwoord op deze drie korte vragen helpt mij de keuring te verbeteren. Antwoorden is volledig vrijblijvend: een korte e-mail volstaat.</p>
<ol class="fb"><li>Heeft dit rapport u problemen getoond waarvan u nog niet op de hoogte was?</li>
<li>Zou u deze websitekeuring aanbevelen aan een andere ondernemer?</li>
<li>Welk bedrag zou u bereid zijn te betalen voor een dergelijke websitekeuring? € 0 · € 49 · € 99 · € 149 · € 249 of meer</li></ol>`}
</main></body></html>`;
}


// Eén ticket van een portalkeuring: alles wat een ontwikkelaar nodig heeft om het op te pakken.
function ticketKaart(f) {
  const t = f.ticket || {}; const rij = (k, v) => (v ? `<tr><th>${k}</th><td>${v}</td></tr>` : '');
  return `<div class="tk"><h3><span class="nr">${esc(f.nummer || '')}</span><span>${esc(t.titel || f.titel || f.klant)}</span><span>${badge(f.prioriteit, f.dringend)} ${st(f.status)}${f.zekerheid === 'aanwijzing' ? L` <span class="meta">aanwijzing</span>` : ''}${f.aanvaard ? ` <span class="meta">${esc(f.aanvaard.status)}</span>` : f.buiten ? L` <span class="meta">telt niet mee (schermlezers)</span>` : ''}</span></h3>
<p class="kop">${[t.dienst?.length ? `${L`Dienst`}: ${esc(t.dienst.join(', '))}` : '', `${L`Scherm`}: <span class="mono">${zacht(f.pagina)}</span>`, `${L`Categorie`}: ${esc(W(f.categorie) + (f.categorie === 'Beveiliging' ? ` · ${subNaam(SUB.find((x) => x.id === subOf(f.key)), 'portaal')}` : ''))}`].filter(Boolean).join(' &nbsp;·&nbsp; ')}</p>
<table>${rij(L`Wat`, esc(f.klant))}
${rij(L`Nabootsen`, t.stappen?.length ? `<ol>${t.stappen.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : '')}${rij(L`Verwacht`, esc(t.verwacht))}${rij(L`Gezien`, `<code>${zacht(f.webbouwer)}</code>`)}
${rij(L`Advies`, esc(t.advies))}${rij(L`Klaar wanneer`, esc(t.klaar))}${rij(L`Referentie`, f.norm?.length ? esc(f.norm.join(' · ')) : '')}${rij(L`Ernst`, esc(f.reden))}
${f.aanvaard ? rij(L`Beslissing`, esc(`${f.aanvaard.status}: ${f.aanvaard.reden}${f.aanvaard.door ? ` (${[f.aanvaard.door, f.aanvaard.datum].filter(Boolean).join(', ')})` : ''}`)) : ''}</table></div>`;
}

// Privacy en wettelijke vermeldingen: per vraag een antwoord, en de diensten van derden die de site laadt.
function privacySection(scan, cur) {
  const ov = wettelijk.overzicht(scan, cur); if (!ov) return '';
  const KL = { 'in orde': 'ok', 'actie nodig': 'nok', 'kan beter': 'warn' };
  const naam = (id) => wettelijk.ONDERDELEN.find((x) => x.id === id).naam;
  return `<h2>Privacy en wettelijke vermeldingen</h2>
<p class="meta">Wat de wet van elke ondernemingswebsite vraagt, en of bezoekers gevolgd worden voor ze toestemming gaven. Alles is gelezen zoals een nieuwe bezoeker de site ziet: er werd niet op de cookiebanner geklikt en niets ingevuld. Dit is een technische vaststelling, geen juridisch advies.</p>
<table><tr><th style="width:18%">Onderdeel</th><th style="width:30%">Vraag</th><th style="width:9%">Antwoord</th><th>Toelichting</th></tr>
${ov.rijen.map((r, i) => `<tr><td>${i === 0 || ov.rijen[i - 1].onderdeel !== r.onderdeel ? `<b>${esc(naam(r.onderdeel))}</b><br><span class="${KL[ov.onderdelen.find((x) => x.id === r.onderdeel).toestand] || 'meta'}">${esc(ov.onderdelen.find((x) => x.id === r.onderdeel).toestand)}</span>` : ''}</td>
<td>${esc(r.vraag)}</td><td>${r.nvt ? '<span class="meta">n.v.t.</span>' : r.ok ? '<span class="ok">✓ in orde</span>' : '<span class="nok">✗ aandacht</span>'}</td><td>${esc(r.uitleg)}</td></tr>`).join('')}</table>
${ov.diensten.length ? `<h3 style="font-size:16px;margin:20px 0 8px">Diensten van derden die de site laadt</h3>
<table><tr><th>Dienst</th><th>Waarvoor</th><th>Volgt al vóór toestemming?</th><th>Cookies gezet</th><th>Gezien op</th></tr>
${ov.diensten.map((d) => `<tr><td>${esc(d.naam)}</td><td>${esc(d.soort)}</td><td>${d.volgtVooraf ? '<span class="nok">Ja</span>' : d.onzeker ? '<span class="meta">niet te beoordelen (laadde niet op de meetlocatie)</span>' : d.anoniem ? 'Nee (alleen anonieme signalen)' : ['bezoekersstatistieken', 'advertenties en remarketing', 'klik- en scrolgedrag'].includes(d.soort) ? '<span class="ok">Nee</span>' : '<span class="meta">niet beoordeeld</span>'}</td>
<td class="mono">${esc(d.cookies.join(', ') || '–')}</td><td class="mono">${esc(d.paginas.join(', ') || '–')}</td></tr>`).join('')}</table>
<p class="meta">Ingebedde inhoud (video's, kaarten) kan ook cookies zetten; dat staat in de kolom "Cookies gezet". Of de site stopt met volgen nadat een bezoeker weigert, werd niet getest: daarvoor zou de keuring op de banner moeten klikken.</p>` : '<p class="meta">Er werden geen diensten van derden voor statistieken, advertenties of ingebedde inhoud gevonden.</p>'}`;
}

// Bijlage: alle API-adressen die de keuring zag, met bron en "openbaar bedoeld?" (voorstel 3).
function apiSection(scan) {
  const g = scan.security?.gegevens || {}; const inv = g.apiInventaris || []; const ext = g.externeDiensten || []; const prot = g.apiBescherming || [];
  if (!scan.security?.gegevens) return '';
  if (!inv.length && !ext.length && !prot.length) return `<h2>API-inventaris (bijlage)</h2>
<p class="note">Gecontroleerd: de API-oproepen die de browser op ${scan.pages.length} pagina's zelf deed, de WordPress-API-index en ${10} vaste plaatsen voor API-documentatie. Er werden geen koppelingen van de site zelf en geen externe diensten met een sleutel gevonden.${scan.platform?.gehost ? ` Dat is normaal voor een site op ${esc(scan.platform.naam)}: het platform beheert die koppelingen zelf.` : ''}</p>`;
  return L`<h2>API-inventaris (bijlage)</h2>
<p class="meta">Koppelingen (API's) die de site zelf gebruikt of over zichzelf publiceert. Alleen gelezen wat ${scan.modus === 'portaal' ? L`de portal zelf opvroeg na aanmelding` : 'een gewone bezoeker krijgt'}: niets geraden, geen andere nummers geprobeerd, alleen veldnamen bewaard en geen waarden. "Openbaar bedoeld" vult de eigenaar in; openbaar bedoeld is geen bevinding.</p>
${inv.length ? L`<table><tr><th style="width:24%">Adres</th><th>Bron</th><th>Status</th><th style="width:20%">Velden</th><th>Opmerking</th><th>Openbaar bedoeld?</th></tr>
${inv.map((r) => `<tr><td class="mono adr lang">${zacht(r.adres)}</td><td>${esc(V(r.bron))}</td><td>${esc(r.status ?? '–')}</td><td class="vld">${esc((r.velden || []).join(', ') || '–')}</td><td>${esc((r.opmerkingen || []).map(V).join('; ') || '–')}</td><td>${esc(V(r.openbaarBedoeld))}</td></tr>`).join('')}</table>` : ''}
${g.apiPluginKoppelingen?.length ? `<p class="meta">Koppelingen van plugins in /wp-json/: ${esc(g.apiPluginKoppelingen.join(', '))}.</p>` : ''}
${ext.length ? L`<p class="meta">Externe diensten die de browser aanroept: ${esc(ext.map((x) => x.dienst + (x.sleutels.length ? L` (sleutel ${x.sleutels.join(', ')})` : '')).join(', '))}. Deze diensten zelf vallen buiten de keuring.</p>` : ''}
${prot.length ? L`<p class="meta">Beschermingslagen herkend: ${esc(prot.join(', '))}.</p>` : ''}`;
}

module.exports = { renderReport };

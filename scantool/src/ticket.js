// Tickets voor een portalkeuring: elke bevinding wordt een ticket dat een ontwikkelaar kan oppakken zonder ze eerst
// zelf opnieuw te onderzoeken. Een ticket heeft een vast nummer (blijft hetzelfde bij een herkeuring), een titel,
// de dienst waar het thuishoort, stappen om het na te bootsen, wat verwacht is, en "klaar wanneer": de controle
// die de herkeuring uitvoert. Daarnaast de aanvaard-lijst: wat het team als verwacht of aanvaard risico markeerde.
const fs = require('fs');

// Dienst achter een host: het eerste deel van de naam, zonder omgevingswoorden. dev-k8s-auth.epic.blue wordt "auth-dienst".
const OMGEVING = /^(dev|test|tst|acc|uat|staging|stg|prod|prd|k8s|api|svc|www)$/i;
function dienstNaam(host, originHost) {
  if (!host || host === originHost) return 'webapp';
  const eerste = host.split('.')[0].split('-').filter((s) => !OMGEVING.test(s) && !/^\d+$/.test(s)).join('-');
  return `${eerste || host.split('.')[0]}-dienst (${host})`;
}
const hostVan = (adres, originHost) => (!adres || adres.startsWith('/') ? originHost : adres.split(/[/?]/)[0]);

// Hosts die in hun antwoorden een software-versie meesturen (voor de tickets over versie-headers en einde ondersteuning).
function hostsMetVersie(scan, originHost) {
  const uit = new Set();
  for (const p of scan.pages) for (const a of p.api || []) if (Object.entries(a.headers || {}).some(([k, v]) => /^(server|x-powered-by|x-aspnet-version|x-generator)$/i.test(k) && /\d/.test(String(v)))) uit.add(hostVan(a.adres, originHost));
  return [...uit];
}

function diensten(f, scan) {
  const originHost = new URL(scan.origin).host;
  let hosts = f.hosts;
  if (!hosts && /^sec\|(server-eol|api-versie-headers)/.test(f.key)) hosts = hostsMetVersie(scan, originHost);
  if (!hosts || !hosts.length) hosts = [originHost];
  return [...new Set(hosts.map((h) => dienstNaam(h, originHost)))];
}

// Stappen, verwachting en afsluitcontrole per soort bevinding. De eerste regel die past, telt.
const AANMELDEN = 'Meld aan op de portal met een beheerdersaccount.';
const NETWERK = 'Open de ontwikkelaarstools van de browser, tabblad Netwerk.';
const SJABLONEN = [
  [/^script\|/, (f, x) => ({ titel: `Scriptfout op het scherm ${x.scherm}`,
    stappen: [AANMELDEN, 'Open de ontwikkelaarstools van de browser, tabblad Console.', `Open het scherm ${x.scherm} (${f.pagina}).`],
    verwacht: 'Het scherm opent zonder niet-opgevangen fout in de console.', klaar: `De herkeuring opent ${f.pagina} en ziet geen scriptfout meer.` })],
  [/^traag$/, (f) => ({ titel: `Trage schermen: ${f.pagina}`,
    stappen: [AANMELDEN, NETWERK, 'Herlaad elk genoemd scherm en wissel er daarna naartoe vanuit een ander scherm.'],
    verwacht: 'Elk scherm is binnen 3 seconden bruikbaar, na herladen en bij wisselen.', klaar: 'De herkeuring meet voor elk scherm minder dan 3 seconden (middelste van 3 metingen).' })],
  [/^sec\|server-eol\|/, (f, x) => ({ titel: f.titel || 'Serversoftware voorbij einde ondersteuning',
    stappen: [`Vraag een API-adres op van ${x.hosts} (bijvoorbeeld met curl -I) en lees de header Server.`],
    verwacht: 'Een versie die nog beveiligingsupdates krijgt, of een bevestiging dat beveiligingsfixes teruggezet worden (backports).',
    klaar: 'De herkeuring leest een ondersteunde versie, of geen versienummer meer. Blijft de versie bewust, zet het ticket dan op de aanvaard-lijst met de reden.' })],
  [/^sec\|api-versie-headers/, (f, x) => ({ titel: 'Antwoorden van een dienst tonen software en versie',
    stappen: [`Vraag een API-adres op van ${x.hosts} (bijvoorbeeld met curl -I) en lees de antwoordheaders.`],
    verwacht: 'Geen versienummer in headers als Server en X-Powered-By.', klaar: 'De herkeuring vindt geen versienummer meer in de headers van API-antwoorden.' })],
  [/^header\|csp-report-only/, (f, x) => ({ titel: 'Content-Security-Policy staat alleen op report-only',
    stappen: [`Vraag ${x.origin}/ op en lees de antwoordheaders.`],
    verwacht: 'Een afdwingende header Content-Security-Policy, zonder brede toelatingen.', klaar: 'De herkeuring leest een header Content-Security-Policy, niet alleen de Report-Only-variant.' })],
  [/^header\|/, (f, x) => ({ titel: `Beveiligingsheader ${f.key.split('|')[1]} ontbreekt`,
    stappen: [`Vraag ${x.origin}/ op en lees de antwoordheaders.`],
    verwacht: `De header ${f.key.split('|')[1]} staat op de antwoorden van de webapp.`, klaar: 'De herkeuring leest de header.' })],
  [/^portaal\|api-geweigerd/, (f) => ({ titel: f.prioriteit === 'te beoordelen' ? 'Gegevensvragen die de server niet vindt (404)' : 'Gegevensvragen die de server weigert of niet vindt',
    stappen: [AANMELDEN, NETWERK, `Open: ${f.pagina}.`],
    verwacht: 'Elke gegevensvraag van de portal krijgt een geldig antwoord, of de portal stuurt de vraag niet.',
    klaar: 'De herkeuring ziet op deze schermen geen antwoord 4xx meer. Is het antwoord verwacht, zet het ticket dan op de aanvaard-lijst met de reden.' })],
  [/^portaal\|api-server/, (f) => ({ titel: 'Serverfout bij het opvragen van gegevens',
    stappen: [AANMELDEN, NETWERK, `Open: ${f.pagina}.`], verwacht: 'Geen antwoord 5xx op een gegevensvraag.', klaar: 'De herkeuring ziet geen antwoord 5xx meer.' })],
  [/^portaal\|namen/, () => ({ titel: 'Knoppen en velden zonder naam voor schermlezers',
    stappen: [AANMELDEN, 'Open een van de genoemde schermen.', 'Inspecteer de genoemde knoppen: ze hebben geen tekst, aria-label of title.'],
    verwacht: 'Elke knop en elk veld heeft een toegankelijke naam (WCAG 4.1.2).', klaar: 'De herkeuring telt geen knoppen of velden zonder naam meer.' })],
  [/^portaal\|taal/, () => ({ titel: 'Taal van de pagina is niet ingesteld',
    stappen: ['Open de portal en bekijk het element <html> in de ontwikkelaarstools.'],
    verwacht: 'Het attribuut lang staat op <html> en volgt de taalkeuze van de gebruiker.', klaar: 'De herkeuring leest een lang-attribuut.' })],
  [/^portaal\|token-opslag/, () => ({ titel: 'Aanmeldtoken is leesbaar voor scripts',
    stappen: [AANMELDEN, 'Open de ontwikkelaarstools, tabblad Application, en bekijk localStorage en sessionStorage.'],
    verwacht: 'Het token staat in een HttpOnly-cookie, of het is kort geldig en er is een afdwingende Content-Security-Policy.',
    klaar: 'De herkeuring vindt geen token meer in de opslag van de browser, of het ticket staat met reden op de aanvaard-lijst.' })],
  [/^sec\|cookies/, () => ({ titel: 'Sessiecookie zonder beveiligingsvlaggen',
    stappen: [AANMELDEN, 'Open de ontwikkelaarstools, tabblad Application, en bekijk de cookies.'],
    verwacht: 'Elke sessiecookie heeft de vlaggen HttpOnly en Secure.', klaar: 'De herkeuring leest beide vlaggen op elke sessiecookie.' })],
  [/zonder-aanmelden$/, (f) => ({ titel: 'Gegevens zichtbaar zonder aanmelding',
    stappen: ['Open een privévenster zonder sessie.', NETWERK, `Open ${f.pagina}.`, 'Bekijk welke gegevensvragen een antwoord 200 met gegevens krijgen.'],
    verwacht: 'Elke gegevensvraag zonder sessie krijgt 401 of 403.', klaar: 'De herkeuring ziet zonder aanmelding geen persoonsgegevens meer.' })],
  [/^test\|portaal\|schermen/, () => ({ titel: 'Schermen uit het menu openen niet',
    stappen: [AANMELDEN, 'Open de genoemde schermen via het menu.'], verwacht: 'Elk scherm opent met zijn inhoud, zonder foutmelding of leeg scherm.', klaar: 'De herkeuring opent alle schermen uit het menu zonder fout.' })],
  [/^test\|portaal\|aangemeld-blijven/, () => ({ titel: 'Sessie gaat verloren bij herladen',
    stappen: [AANMELDEN, 'Open een scherm en herlaad de pagina (F5).'], verwacht: 'De gebruiker blijft aangemeld en ziet hetzelfde scherm.', klaar: 'De herkeuring herlaadt een scherm en krijgt geen aanmeldscherm.' })],
  [/^test\|portaal\|smal-scherm/, () => ({ titel: 'Portal schuift zijwaarts op een smal scherm',
    stappen: [AANMELDEN, 'Maak het venster 390 pixels breed (of gebruik de toestelweergave van de browser).'], verwacht: 'De inhoud past in de breedte; er is geen horizontale schuifbalk.', klaar: 'De herkeuring meet op 390 pixels geen inhoud buiten beeld.' })],
  [/^test\|portaal\|live-verbinding/, () => ({ titel: 'Live verbinding geeft geen gegevens door',
    stappen: [AANMELDEN, NETWERK, 'Filter op WS en open de kaart.'], verwacht: 'De WebSocket opent en ontvangt berichten.', klaar: 'De herkeuring ziet een open verbinding die gegevens ontvangt.' })],
  [/^https-redirect/, (f, x) => ({ titel: 'Geen doorverwijzing van http naar https',
    stappen: [`Vraag ${x.origin.replace(/^https:/, 'http:')}/ op zonder de doorverwijzing te volgen.`], verwacht: 'Een permanente doorverwijzing (301 of 308) naar https.', klaar: 'De herkeuring krijgt een doorverwijzing naar https.' })],
  [/^cert\|/, () => ({ titel: 'Certificaat vervalt binnenkort of is niet te controleren',
    stappen: ['Bekijk het certificaat van de portal in de browser.'], verwacht: 'Een geldig certificaat dat automatisch verlengd wordt.', klaar: 'De herkeuring leest een certificaat dat nog minstens 30 dagen geldig is.' })],
  [/^mixed\|/, (f) => ({ titel: `Onbeveiligd geladen inhoud op ${f.pagina}`,
    stappen: [AANMELDEN, NETWERK, `Open ${f.pagina} en zoek verzoeken die met http:// beginnen.`], verwacht: 'Alle verzoeken gaan over https.', klaar: 'De herkeuring ziet geen verzoek over http meer.' })],
  [/^ontbreekt\|/, (f) => ({ titel: 'Bestanden die niet laden',
    stappen: [AANMELDEN, NETWERK, `Open ${f.pagina}.`], verwacht: 'Elk bestand van de webapp laadt met een antwoord 200.', klaar: 'De herkeuring ziet geen ontbrekende bestanden meer.' })],
];
const eersteZin = (t) => String(t || '').split(/(?<=[.!?])\s/)[0].replace(/[.:]$/, '').slice(0, 90);

function sjabloon(f, scan) {
  const originHost = new URL(scan.origin).host;
  const pagina = scan.pages.find((p) => (p.url.replace(scan.origin, '') || '/') === f.pagina);
  const x = { origin: scan.origin, scherm: pagina?.naam || f.pagina, hosts: (f.hosts && f.hosts.length ? f.hosts : hostsMetVersie(scan, originHost)).join(', ') || originHost };
  const m = SJABLONEN.find(([re]) => re.test(f.key));
  return m ? m[1](f, x) : { titel: f.titel || eersteZin(f.klant), stappen: [AANMELDEN, `Open ${f.pagina}.`], verwacht: 'Het gemelde gedrag komt niet meer voor.', klaar: 'De herkeuring meldt dit punt niet meer.' };
}

// Vaste nummers: een bevinding houdt haar nummer over alle keuringen heen. bekend = { volgende, nummers: { sleutel: 'PK-001' } }.
function nummer(findings, bekend = {}) {
  const nummers = { ...(bekend.nummers || {}) };
  let volgende = bekend.volgende || Math.max(0, ...Object.values(nummers).map((n) => Number(String(n).replace(/\D/g, '')) || 0)) + 1;
  for (const f of findings) { if (!nummers[f.key]) nummers[f.key] = `PK-${String(volgende++).padStart(3, '0')}`; f.nummer = nummers[f.key]; }
  return { volgende, nummers };
}

// Voegt per bevinding .nummer en .ticket toe. advies = functie die het advies voor een bevinding geeft.
function verrijk(findings, scan, bekend, advies = () => '') {
  const store = nummer(findings, bekend);
  for (const f of findings) {
    const s = sjabloon(f, scan);
    f.ticket = { titel: s.titel, dienst: diensten(f, scan), stappen: s.stappen, verwacht: s.verwacht, advies: [f.oorzaak && `Vermoedelijke oorzaak: ${f.oorzaak}.`, advies(f)].filter(Boolean).join(' '), klaar: s.klaar };
  }
  return store;
}

// Aanvaard-lijst (aanvaard.json naast de keuringen van één portal): bevindingen die het team als "verwacht" of
// "aanvaard" markeerde, met een reden. Ze blijven zichtbaar in het rapport, maar tellen niet mee in de score.
// Een bevinding die dezelfde dag gemeld moet worden, kan niet aanvaard worden.
function leesAanvaard(bestand) {
  if (!fs.existsSync(bestand)) return { lijst: [], fouten: [] };
  let ruw; try { ruw = JSON.parse(fs.readFileSync(bestand, 'utf8')); } catch (e) { return { lijst: [], fouten: [`aanvaard.json is geen geldige JSON (${e.message})`] }; }
  const lijst = []; const fouten = [];
  for (const [i, r] of [].concat(ruw).entries()) {
    const status = /^verwacht/i.test(r?.status || '') ? 'verwacht' : /^aanvaard/i.test(r?.status || '') ? 'aanvaard risico' : null;
    if (!r || (!r.ticket && !r.sleutel) || !status || !String(r.reden || '').trim()) { fouten.push(`aanvaard.json, regel ${i + 1}: ticket of sleutel, status ("verwacht" of "aanvaard") en reden zijn verplicht`); continue; }
    lijst.push({ ticket: r.ticket || null, sleutel: r.sleutel || null, status, reden: String(r.reden).trim().slice(0, 300), door: String(r.door || '').trim().slice(0, 80), datum: String(r.datum || '').trim().slice(0, 20) });
  }
  return { lijst, fouten };
}
function pasAanvaardToe(findings, lijst) {
  const nietGebruikt = [];
  for (const a of lijst) {
    const f = findings.find((x) => (a.ticket && x.nummer === a.ticket) || (a.sleutel && x.key === a.sleutel));
    if (!f) { nietGebruikt.push(`${a.ticket || a.sleutel}: niet (meer) gevonden in deze keuring`); continue; }
    if (f.dringend) { nietGebruikt.push(`${f.nummer}: dezelfde dag te melden, kan niet aanvaard worden`); continue; }
    f.aanvaard = { status: a.status, reden: a.reden, door: a.door, datum: a.datum };
  }
  return nietGebruikt;
}

module.exports = { dienstNaam, diensten, hostsMetVersie, sjabloon, nummer, verrijk, leesAanvaard, pasAanvaardToe };

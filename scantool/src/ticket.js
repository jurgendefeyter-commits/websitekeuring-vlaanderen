// Tickets voor een portalkeuring: elke bevinding wordt een ticket dat een ontwikkelaar kan oppakken zonder ze eerst
// zelf opnieuw te onderzoeken. Een ticket heeft een vast nummer (blijft hetzelfde bij een herkeuring), een titel,
// de dienst waar het thuishoort, stappen om het na te bootsen, wat verwacht is, en "klaar wanneer": de controle
// die de herkeuring uitvoert. Daarnaast de aanvaard-lijst: wat het team als verwacht of aanvaard risico markeerde.
const { L, W, G } = require('./taal');
const fs = require('fs');

// Dienst achter een host: het eerste deel van de naam, zonder omgevingswoorden. dev-k8s-auth.epic.blue wordt "auth-dienst".
const OMGEVING = /^(dev|test|tst|acc|uat|staging|stg|prod|prd|k8s|api|svc|www)$/i;
function dienstNaam(host, originHost) {
  if (!host || host === originHost) return 'webapp';
  const eerste = host.split('.')[0].split('-').filter((s) => !OMGEVING.test(s) && !/^\d+$/.test(s)).join('-');
  return L`${eerste || host.split('.')[0]}-dienst (${host})`;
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
  [/^script\|/, (f, x) => (f.nietOpgevangen ? { titel: f.titel,
    stappen: [AANMELDEN, L`Open de ontwikkelaarstools van de browser, tabbladen Console en Netwerk.`, L`Open het scherm ${x.scherm} (${f.pagina}) en zoek de gegevensvraag met antwoord ${f.nietOpgevangen}.`],
    verwacht: L`De portal vangt het antwoord op, bijvoorbeeld met een lege lijst of een melding, of stuurt de vraag niet.`, klaar: L`De herkeuring opent ${f.pagina} en ziet geen niet-opgevangen fout meer. Is het antwoord verwacht, zet het ticket dan op de aanvaard-lijst met de reden.` } : { titel: L`Scriptfout op het scherm ${x.scherm}`,
    stappen: [AANMELDEN, L`Open de ontwikkelaarstools van de browser, tabblad Console.`, L`Open het scherm ${x.scherm} (${f.pagina}).`],
    verwacht: L`Het scherm opent zonder niet-opgevangen fout in de console.`, klaar: L`De herkeuring opent ${f.pagina} en ziet geen scriptfout meer.` })],
  [/^traag$/, (f) => ({ titel: f.aantal === 1 ? L`Traag scherm: ${f.pagina}` : L`Trage schermen: ${f.pagina}`,
    stappen: [AANMELDEN, NETWERK, L`Herlaad elk genoemd scherm en wissel er daarna naartoe vanuit een ander scherm.`],
    verwacht: L`Elk scherm is binnen 3 seconden bruikbaar, na herladen en bij wisselen.`, klaar: L`De herkeuring meet voor elk scherm minder dan 3 seconden (middelste van 3 metingen).` })],
  [/^sec\|server-eol\|/, (f, x) => ({ titel: f.titel || L`Serversoftware voorbij einde ondersteuning`,
    stappen: [L`Vraag een API-adres op van ${x.hosts} (bijvoorbeeld met curl -I) en lees de header Server.`],
    verwacht: L`Een versie die nog beveiligingsupdates krijgt, of een bevestiging dat beveiligingsfixes teruggezet worden (backports).`,
    klaar: L`De herkeuring leest een ondersteunde versie, of geen versienummer meer. Blijft de versie bewust, zet het ticket dan op de aanvaard-lijst met de reden.` })],
  [/^sec\|api-versie-headers/, (f, x) => ({ titel: L`Antwoorden van een dienst tonen software en versie`,
    stappen: [L`Vraag een API-adres op van ${x.hosts} (bijvoorbeeld met curl -I) en lees de antwoordheaders.`],
    verwacht: L`Geen versienummer in headers als Server en X-Powered-By.`, klaar: L`De herkeuring vindt geen versienummer meer in de headers van API-antwoorden.` })],
  [/^header\|csp-report-only/, (f, x) => ({ titel: L`Content-Security-Policy staat alleen op report-only`,
    stappen: [L`Vraag ${x.origin}/ op en lees de antwoordheaders.`],
    verwacht: L`Een afdwingende header Content-Security-Policy, zonder brede toelatingen.`, klaar: L`De herkeuring leest een header Content-Security-Policy, niet alleen de Report-Only-variant.` })],
  [/^header\|/, (f, x) => ({ titel: L`Beveiligingsheader ${f.key.split('|')[1]} ontbreekt`,
    stappen: [L`Vraag ${x.origin}/ op en lees de antwoordheaders.`],
    verwacht: L`De header ${f.key.split('|')[1]} staat op de antwoorden van de webapp.`, klaar: L`De herkeuring leest de header.` })],
  [/^portaal\|api-geweigerd/, (f) => ({ titel: f.prioriteit === 'te beoordelen' ? L`Gegevensvragen die de server niet vindt (404)` : L`Gegevensvragen die de server weigert of niet vindt`,
    stappen: [AANMELDEN, NETWERK, L`Open: ${f.pagina}.`],
    verwacht: L`Elke gegevensvraag van de portal krijgt een geldig antwoord, of de portal stuurt de vraag niet.`,
    klaar: L`De herkeuring ziet op deze schermen geen antwoord 4xx meer. Is het antwoord verwacht, zet het ticket dan op de aanvaard-lijst met de reden.` })],
  [/^portaal\|api-server/, (f) => ({ titel: L`Serverfout bij het opvragen van gegevens`,
    stappen: [AANMELDEN, NETWERK, L`Open: ${f.pagina}.`], verwacht: L`Geen antwoord 5xx op een gegevensvraag.`, klaar: L`De herkeuring ziet geen antwoord 5xx meer.` })],
  [/^portaal\|namen/, () => ({ titel: L`Knoppen en velden zonder naam voor schermlezers`,
    stappen: [AANMELDEN, L`Open een van de genoemde schermen.`, L`Inspecteer de genoemde knoppen: ze hebben geen tekst, aria-label of title.`],
    verwacht: L`Elke knop en elk veld heeft een toegankelijke naam (WCAG 4.1.2).`, klaar: L`De herkeuring telt geen knoppen of velden zonder naam meer.` })],
  [/^portaal\|taal/, () => ({ titel: L`Taal van de pagina is niet ingesteld`,
    stappen: [L`Open de portal en bekijk het element <html> in de ontwikkelaarstools.`],
    verwacht: L`Het attribuut lang staat op <html> en volgt de taalkeuze van de gebruiker.`, klaar: L`De herkeuring leest een lang-attribuut.` })],
  [/^portaal\|token-opslag/, () => ({ titel: L`Aanmeldtoken is leesbaar voor scripts`,
    stappen: [AANMELDEN, L`Open de ontwikkelaarstools, tabblad Application, en bekijk localStorage en sessionStorage.`],
    verwacht: L`Het token staat in een HttpOnly-cookie, of het is kort geldig en er is een afdwingende Content-Security-Policy.`,
    klaar: L`De herkeuring vindt geen token meer in de opslag van de browser, of het ticket staat met reden op de aanvaard-lijst.` })],
  [/^sec\|cookies/, () => ({ titel: L`Sessiecookie zonder beveiligingsvlaggen`,
    stappen: [AANMELDEN, L`Open de ontwikkelaarstools, tabblad Application, en bekijk de cookies.`],
    verwacht: L`Elke sessiecookie heeft de vlaggen HttpOnly en Secure.`, klaar: L`De herkeuring leest beide vlaggen op elke sessiecookie.` })],
  [/api-zonder-sessie$/, (f, x) => ({ titel: L`API geeft gegevens zonder aanmelding`,
    stappen: [L`Vraag de genoemde adressen op zonder cookie en zonder kop Authorization (bijvoorbeeld met curl).`],
    verwacht: L`Elk adres antwoordt 401 of 403 zonder geldige sessie.`, klaar: L`De herkeuring vraagt dezelfde adressen op ${x.hosts} op zonder sessie en krijgt geen persoonsvelden meer.` })],
  [/^portaal\|api-open/, () => ({ titel: L`API-adressen antwoorden zonder aanmelding`,
    stappen: [L`Vraag de genoemde adressen op zonder cookie en zonder kop Authorization (bijvoorbeeld met curl).`],
    verwacht: L`Alleen adressen die openbaar bedoeld zijn, antwoorden zonder sessie.`, klaar: L`De herkeuring krijgt 401 of 403, of het ticket staat met reden op de aanvaard-lijst.` })],
  [/\|afmelden$/, (f) => ({ titel: f.titel || L`Sessie blijft geldig na afmelden`,
    stappen: [AANMELDEN, NETWERK, L`Kopieer een gegevensvraag als curl-opdracht.`, L`Meld af in de portal.`, L`Voer de gekopieerde opdracht meteen opnieuw uit, en nog eens na vijf minuten.`],
    verwacht: L`Na het afmelden antwoordt de server 401 of 403 op een vraag met de oude sessie.`, klaar: L`De herkeuring meldt af, herhaalt één leesvraag met de oude sessie en krijgt 401 of 403. Is een korte vertraging bedoeld, zet het ticket dan op de aanvaard-lijst met de reden.` })],
  [/^portaal\|sessie-lang/, () => ({ titel: L`Aanmeldtoken blijft lang geldig`,
    stappen: [AANMELDEN, L`Open de ontwikkelaarstools, tabblad Application, en bekijk het token in de opslag.`, L`Lees de velden iat en exp van het token.`],
    verwacht: L`Een toegangstoken dat hoogstens een uur geldig is, met een vernieuwtoken dat de server kan intrekken.`, klaar: L`De herkeuring leest een geldigheid van hoogstens 24 uur, of het ticket staat met reden op de aanvaard-lijst.` })],
  [/^portaal\|geen-tweede-stap/, () => ({ titel: L`Geen tweede aanmeldstap bij een beheerdersaccount`,
    stappen: [L`Meld aan met een beheerdersaccount en kijk of de portal om een tweede stap vraagt (code, app of sleutel).`],
    verwacht: L`Beheerders melden aan met een tweede stap.`, klaar: L`De herkeuring leest een tweede factor in de claim amr van het token, of het ticket staat met reden op de aanvaard-lijst.` })],
  [/^portaal\|geheim-in-antwoord/, () => ({ titel: L`Wachtwoord, pincode of sleutel volledig in een API-antwoord`,
    stappen: [AANMELDEN, NETWERK, L`Open een van de genoemde schermen en bekijk het antwoord van de genoemde gegevensvraag.`],
    verwacht: L`Het veld ontbreekt in het antwoord, is leeg of is afgeschermd (bijvoorbeeld ****).`, klaar: L`De herkeuring vindt in deze antwoorden geen volledige waarde meer voor deze velden.` })],
  [/^sec\|lek-versie\|/, (f) => ({ titel: f.titel,
    stappen: [L`Zoek de genoemde software en versie op in osv.dev en lees per lek of de portal het kwetsbare onderdeel gebruikt.`],
    verwacht: L`Een versie zonder bekende lekken, of per lek een onderbouwing waarom de portal niet kwetsbaar is.`, klaar: L`De herkeuring leest een versie zonder bekende lekken, of het ticket staat met reden op de aanvaard-lijst.` })],
  [/^sec\|geoserver-versie/, (f, x) => ({ titel: L`Versie van GeoServer te bevestigen`,
    stappen: [L`Lees de versie van GeoServer op ${x.hosts} in het beheerscherm of in de installatie.`],
    verwacht: L`GeoServer 2.23.6, 2.24.4, 2.25.2 of nieuwer.`, klaar: L`Het team bevestigt de versie; het ticket staat dan met de versie als reden op de aanvaard-lijst.` })],
  [/^sec\|api-cors-weerkaatst/, (f, x) => ({ titel: f.titel,
    stappen: [L`Vraag een API-adres op van ${x.hosts} met de kop Origin: https://voorbeeld.invalid en lees de kop Access-Control-Allow-Origin in het antwoord.`, L`Vraag hetzelfde adres op met alleen de aanmeldcookie, zonder de kop met het token.`],
    verwacht: L`De dienst aanvaardt de cookie niet als aanmelding, of laat vreemde herkomsten niet toe samen met Access-Control-Allow-Credentials.`, klaar: L`De herkeuring ziet bij deze diensten geen aanmeldcookie met SameSite=None meer, of geen toelating voor een vreemde herkomst. Volstaat de cookie niet als aanmelding, zet het ticket dan op de aanvaard-lijst met die reden.` })],
  [/^sec\|api-cors-open/, (f, x) => ({ titel: f.titel,
    stappen: [L`Vraag een API-adres op van ${x.hosts} met de kop Origin: https://voorbeeld.invalid en lees de kop Access-Control-Allow-Origin in het antwoord.`],
    verwacht: L`De API is bewust open voor andere domeinen, en de aanmelding loopt via een kop en niet via een cookie.`, klaar: L`Het team bevestigt dat dit bedoeld is; het ticket staat dan met die reden op de aanvaard-lijst.` })],
  [/storing-melding$/, () => ({ titel: L`Geen waarschuwing bij een storing`,
    stappen: [AANMELDEN, NETWERK, L`Zet het netwerk op Offline, of blokkeer de gegevensvragen, en ga naar een ander scherm.`],
    verwacht: L`De portal toont een duidelijke waarschuwing dat de gegevens niet geladen of verouderd zijn.`, klaar: L`De herkeuring bootst een serverfout en een netwerkstoring na en ziet telkens een waarschuwing.` })],
  [/live-herstel$/, () => ({ titel: L`Live verbinding herstelt niet vanzelf`,
    stappen: [AANMELDEN, NETWERK, L`Filter op WS, zet het netwerk tien seconden op Offline en daarna weer aan.`],
    verwacht: L`De portal opent vanzelf een nieuwe live verbinding, zonder de pagina te herladen.`, klaar: L`De herkeuring ziet binnen 30 seconden na de onderbreking een nieuwe verbinding.` })],
  [/^a11y\|focus-zichtbaar/, () => ({ titel: L`Geen zichtbare focus bij bediening met het toetsenbord`,
    stappen: [AANMELDEN, L`Open een van de genoemde schermen en druk herhaaldelijk op Tab.`],
    verwacht: L`Elk element dat de focus krijgt, toont dat duidelijk (WCAG 2.4.7).`, klaar: L`De herkeuring meet bij elk element een zichtbare verandering bij focus.` })],
  [/^a11y\|/, (f) => ({ titel: f.titel,
    stappen: [AANMELDEN, L`Open een van de genoemde schermen.`, L`Draai axe DevTools of Lighthouse op het scherm en zoek de regel ${f.key.split('|')[1]}.`],
    verwacht: L`De regel geeft geen overtredingen meer op de genoemde elementen.`, klaar: L`De herkeuring draait axe-core opnieuw en vindt de regel ${f.key.split('|')[1]} niet meer.` })],
  [/zonder-aanmelden$/, (f) => ({ titel: L`Gegevens zichtbaar zonder aanmelding`,
    stappen: [L`Open een privévenster zonder sessie.`, NETWERK, L`Open ${f.pagina}.`, L`Bekijk welke gegevensvragen een antwoord 200 met gegevens krijgen.`],
    verwacht: L`Elke gegevensvraag zonder sessie krijgt 401 of 403.`, klaar: L`De herkeuring ziet zonder aanmelding geen persoonsgegevens meer.` })],
  [/^test\|portaal\|schermen/, () => ({ titel: L`Schermen uit het menu openen niet`,
    stappen: [AANMELDEN, L`Open de genoemde schermen via het menu.`], verwacht: L`Elk scherm opent met zijn inhoud, zonder foutmelding of leeg scherm.`, klaar: L`De herkeuring opent alle schermen uit het menu zonder fout.` })],
  [/^test\|portaal\|aangemeld-blijven/, () => ({ titel: L`Sessie gaat verloren bij herladen`,
    stappen: [AANMELDEN, L`Open een scherm en herlaad de pagina (F5).`], verwacht: L`De gebruiker blijft aangemeld en ziet hetzelfde scherm.`, klaar: L`De herkeuring herlaadt een scherm en krijgt geen aanmeldscherm.` })],
  [/^test\|portaal\|smal-scherm/, () => ({ titel: L`Portal schuift zijwaarts op een smal scherm`,
    stappen: [AANMELDEN, L`Maak het venster 390 pixels breed (of gebruik de toestelweergave van de browser).`], verwacht: L`De inhoud past in de breedte; er is geen horizontale schuifbalk.`, klaar: L`De herkeuring meet op 390 pixels geen inhoud buiten beeld.` })],
  [/^test\|portaal\|live-verbinding/, () => ({ titel: L`Live verbinding geeft geen gegevens door`,
    stappen: [AANMELDEN, NETWERK, L`Filter op WS en open de kaart.`], verwacht: L`De WebSocket opent en ontvangt berichten.`, klaar: L`De herkeuring ziet een open verbinding die gegevens ontvangt.` })],
  [/^https-redirect/, (f, x) => ({ titel: L`Geen doorverwijzing van http naar https`,
    stappen: [L`Vraag ${x.origin.replace(/^https:/, 'http:')}/ op zonder de doorverwijzing te volgen.`], verwacht: L`Een permanente doorverwijzing (301 of 308) naar https.`, klaar: L`De herkeuring krijgt een doorverwijzing naar https.` })],
  [/^cert\|/, () => ({ titel: L`Certificaat vervalt binnenkort of is niet te controleren`,
    stappen: [L`Bekijk het certificaat van de portal in de browser.`], verwacht: L`Een geldig certificaat dat automatisch verlengd wordt.`, klaar: L`De herkeuring leest een certificaat dat nog minstens 30 dagen geldig is.` })],
  [/^mixed\|/, (f) => ({ titel: L`Onbeveiligd geladen inhoud op ${f.pagina}`,
    stappen: [AANMELDEN, NETWERK, L`Open ${f.pagina} en zoek verzoeken die met http:// beginnen.`], verwacht: L`Alle verzoeken gaan over https.`, klaar: L`De herkeuring ziet geen verzoek over http meer.` })],
  [/^ontbreekt\|/, (f) => ({ titel: L`Bestanden die niet laden`,
    stappen: [AANMELDEN, NETWERK, L`Open ${f.pagina}.`], verwacht: L`Elk bestand van de webapp laadt met een antwoord 200.`, klaar: L`De herkeuring ziet geen ontbrekende bestanden meer.` })],
];
const eersteZin = (t) => String(t || '').split(/(?<=[.!?])\s/)[0].replace(/[.:]$/, '').slice(0, 90);

function sjabloon(f, scan) {
  const originHost = new URL(scan.origin).host;
  const pagina = scan.pages.find((p) => (p.url.replace(scan.origin, '') || '/') === f.pagina);
  const x = { origin: scan.origin, scherm: pagina?.naam || f.pagina, hosts: (f.hosts && f.hosts.length ? f.hosts : hostsMetVersie(scan, originHost)).join(', ') || originHost };
  const m = SJABLONEN.find(([re]) => re.test(f.key));
  return m ? m[1](f, x) : { titel: f.titel || eersteZin(f.klant), stappen: [AANMELDEN, L`Open ${f.pagina}.`], verwacht: L`Het gemelde gedrag komt niet meer voor.`, klaar: L`De herkeuring meldt dit punt niet meer.` };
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
    f.ticket = { titel: s.titel, dienst: diensten(f, scan), stappen: s.stappen.map(W), verwacht: s.verwacht, advies: [f.oorzaak && L`Vermoedelijke oorzaak: ${f.oorzaak}.`, advies(f)].filter(Boolean).join(' '), klaar: s.klaar };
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
    if (!f) { nietGebruikt.push(L`${a.ticket || a.sleutel}: niet (meer) gevonden in deze keuring`); continue; }
    if (f.dringend) { nietGebruikt.push(L`${f.nummer}: dezelfde dag te melden, kan niet aanvaard worden`); continue; }
    f.aanvaard = { status: a.status, reden: a.reden, door: a.door, datum: a.datum };
  }
  return nietGebruikt;
}

module.exports = { dienstNaam, diensten, hostsMetVersie, sjabloon, nummer, verrijk, leesAanvaard, pasAanvaardToe };

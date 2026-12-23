// Normkoppeling: koppelt elke bevinding aan erkende kaders, zodat een CTO en zijn team ze kunnen opzoeken,
// inschatten en als ticket overnemen. De referenties staan alleen in het technische rapport en de bijlage.
//  - ASVS = OWASP Application Security Verification Standard 5.0. We verwijzen per onderwerp en niet per
//    sectienummer, omdat versie 5.0 de nummering herschikte; het onderwerp blijft juist opzoekbaar.
//  - API  = OWASP API Security Top 10 2023.
//  - WCAG = Web Content Accessibility Guidelines 2.2, met het niveau (A of AA).
//  - CWE  = Common Weakness Enumeration (gangbare, stabiele nummers).

// Elke regel koppelt een bevindingssleutel aan referenties. De eerste die past, telt.
const { L, W, G, huidig } = require('./taal');
const REF = [
  [/api-zonder-sessie/, { api: 'OWASP API2:2023 (Broken Authentication)', asvs: 'ASVS 5.0 – Autorisatie', cwe: 'CWE-306' }],
  [/^portaal\|api-open/, { api: 'OWASP API2:2023 (Broken Authentication)', asvs: 'ASVS 5.0 – Autorisatie', cwe: 'CWE-306' }],
  [/\|afmelden$/, { api: 'OWASP API2:2023 (Broken Authentication)', asvs: 'ASVS 5.0 – Sessiebeheer', cwe: 'CWE-613' }],
  [/^portaal\|sessie-lang/, { asvs: 'ASVS 5.0 – Sessiebeheer', cwe: 'CWE-613' }],
  [/^portaal\|geen-tweede-stap/, { asvs: 'ASVS 5.0 – Aanmelden', cwe: 'CWE-308' }],
  [/^portaal\|geheim-in-antwoord/, { api: 'OWASP API3:2023 (Broken Object Property Level Authorization)', asvs: 'ASVS 5.0 – Gegevensbescherming', cwe: 'CWE-201' }],
  [/^sec\|(lek-versie|geoserver-versie)/, { api: 'OWASP A06:2021 (Kwetsbare en verouderde componenten)', asvs: 'ASVS 5.0 – Afhankelijkheden', cwe: 'CWE-1395' }],
  [/^sec\|api-cors-(weerkaatst|open)/, { api: 'OWASP API8:2023 (Security Misconfiguration)', asvs: 'ASVS 5.0 – API en webdiensten', cwe: 'CWE-942' }],
  [/storing-melding$/, { asvs: 'ASVS 5.0 – Logging en foutafhandeling', cwe: 'CWE-392' }],
  [/zonder-aanmelden/, { api: 'OWASP API1:2023 (Broken Object Level Authorization)', asvs: 'ASVS 5.0 – Autorisatie', cwe: 'CWE-284, CWE-639' }],
  [/^portaal\|token-opslag/, { api: 'OWASP API2:2023 (Broken Authentication)', asvs: 'ASVS 5.0 – Sessiebeheer', cwe: 'CWE-522' }],
  [/^sec\|cookies/, { asvs: 'ASVS 5.0 – Sessiebeheer', cwe: 'CWE-1004, CWE-614' }],
  [/^header\|content-security-policy/, { asvs: 'ASVS 5.0 – Configuratie', cwe: 'CWE-693, CWE-1021' }],
  [/^header\|csp-report-only/, { asvs: 'ASVS 5.0 – Configuratie', cwe: 'CWE-693, CWE-1021' }],
  [/^sec\|server-eol/, { api: 'OWASP A06:2021 (Kwetsbare en verouderde componenten)', asvs: 'ASVS 5.0 – Afhankelijkheden', cwe: 'CWE-1104' }],
  [/^header\|strict-transport-security/, { asvs: 'ASVS 5.0 – Communicatie', cwe: 'CWE-319' }],
  [/^header\|x-content-type-options/, { asvs: 'ASVS 5.0 – Configuratie', cwe: 'CWE-693' }],
  [/^header\|x-frame-options/, { asvs: 'ASVS 5.0 – Configuratie', cwe: 'CWE-1021' }],
  [/^header\|referrer-policy/, { asvs: 'ASVS 5.0 – Configuratie', cwe: 'CWE-200' }],
  [/^https-redirect/, { asvs: 'ASVS 5.0 – Communicatie', cwe: 'CWE-319' }],
  [/^sec\|api-versie-headers/, { api: 'OWASP API8:2023 (Security Misconfiguration)', asvs: 'ASVS 5.0 – Configuratie', cwe: 'CWE-200' }],
  [/^portaal\|api-server/, { cwe: 'CWE-544' }],
  [/^portaal\|namen/, { wcag: 'WCAG 2.2 – 4.1.2 Naam, rol, waarde (niveau A)' }],
  [/^portaal\|taal/, { wcag: 'WCAG 2.2 – 3.1.1 Taal van de pagina (niveau A)' }],
];

// De referenties van één bevinding, als lijst van losse strings (leeg als er geen koppeling bekend is).
function normVoor(f) {
  if (f.wcagRef) return [f.wcagRef]; // toegankelijkheid: het succescriterium komt uit de meting zelf
  const m = REF.find(([re]) => re.test(f.key || ''));
  const r = m ? m[1] : {};
  return [r.asvs, r.api, r.wcag, r.cwe].filter(Boolean).map(W);
}

// Ernst in woorden: geeft het cijfer (Very High/High/…) een leesbare reden. Afgestemd op het soort bevinding,
// zodat toegankelijkheid of traagheid niet in misbruik-termen wordt beschreven.
function reden(f) {
  const cat = (f.categorie || '').toLowerCase();
  // Contrast, klikdoelen en de zichtbare focus raken ook gebruikers zonder schermlezer.
  if (/^a11y\|(focus-zichtbaar|scrollable-region-focusable|aria-hidden-focus)$/.test(f.key || '')) return L`hindert wie met het toetsenbord werkt`;
  if (/^a11y\|(color-contrast|target-size|meta-viewport)/.test(f.key || '')) return L`maakt lezen of klikken moeilijker, ook zonder hulpmiddel`;
  if (/toegankelijk/.test(cat)) return (f.dringend || f.prioriteit === 'hoog')
    ? L`blokkeert gebruikers met een schermlezer of toetsenbord`
    : f.breed ? L`hindert gebruikers met een schermlezer of toetsenbord × komt op de meeste schermen voor`
      : L`hindert gebruikers met een schermlezer of toetsenbord`;
  if (/snelheid/.test(cat)) return L`vertraagt het dagelijks gebruik`;
  if (/browserfout|pagina|werking|gegevens/.test(cat) && !f.dringend && f.prioriteit !== 'hoog')
    return f.prioriteit === 'middel' ? L`matige impact op de werking × komt in de praktijk voor` : L`kleine impact op de werking`;
  const impact = f.dringend ? L`grote impact (toegang tot gegevens of veiligheid van mensen)`
    : f.prioriteit === 'hoog' ? L`grote impact op gebruikers of gegevens`
      : f.prioriteit === 'middel' ? L`matige impact`
        : L`kleine impact (hardening)`;
  const kans = f.dringend ? L`zonder voorkennis te misbruiken`
    : f.zekerheid === 'aanwijzing' ? L`vermoeden, nog niet bevestigd`
      : (f.prioriteit === 'laag' || f.prioriteit === 'te beoordelen') ? L`weinig waarschijnlijk misbruikt`
        : L`realistisch te misbruiken`;
  return `${impact} × ${kans}`;
}

// Voegt .norm (lijst) en .reden (string) toe aan elke bevinding. Wijzigt de lijst ter plaatse en geeft ze terug.
function verrijk(findings) {
  for (const f of findings) { f.norm = normVoor(f); f.reden = reden(f); }
  return findings;
}

// Machine-leesbare bijlage voor een issue-tracker: één rij per bevinding. Bij een portalkeuring is elke rij een ticket,
// met nummer, titel, dienst, stappen en "klaar wanneer"; bij een bevinding zonder ticket blijven die kolommen leeg.
function csvBijlage(findings, origin) {
  const veld = (v) => `"${String(v ?? '').replace(/"/g, '""').replace(/\s+/g, ' ').trim()}"`;
  const en = huidig() === 'en'; const { prio } = require('./prio');
  const kop = en ? ['number', 'title', 'priority', 'urgent', 'certainty', 'category', 'service', 'screen', 'finding', 'steps', 'expected', 'for_developers', 'advice', 'done_when', 'severity_reason', 'references', 'status', 'accepted', 'key'] : ['nummer', 'titel', 'prioriteit', 'dringend', 'zekerheid', 'categorie', 'dienst', 'pagina', 'melding', 'stappen', 'verwacht', 'voor_webdeveloper', 'advies', 'klaar_wanneer', 'ernst_reden', 'normreferenties', 'status', 'aanvaard', 'sleutel'];
  const rij = (f) => { const t = f.ticket || {};
    return [f.nummer, t.titel, en ? prio(f.prioriteit, f.dringend).naam : f.prioriteit, en ? (f.dringend ? 'yes' : 'no') : f.dringend ? 'ja' : 'nee', W(f.zekerheid || 'vastgesteld'), W(f.categorie), (t.dienst || []).join(' | '),
      f.pagina, f.titel ? `${f.titel}: ${f.klant}` : f.klant, (t.stappen || []).map((x, i) => `${i + 1}. ${x}`).join(' '), t.verwacht, f.webbouwer, t.advies, t.klaar, f.reden || reden(f),
      (f.norm && f.norm.length ? f.norm : normVoor(f)).join(' | '), W(f.status || ''), f.aanvaard ? `${W(f.aanvaard.status)}: ${f.aanvaard.reden}${f.aanvaard.door ? ` (${f.aanvaard.door}${f.aanvaard.datum ? `, ${f.aanvaard.datum}` : ''})` : ''}` : f.buiten ? L`niet ondersteund: schermlezers` : '', f.key]; };
  return [kop, ...findings.map(rij)].map((r) => r.map(veld).join(',')).join('\r\n') + '\r\n';
}

// Dekkingstabel van een portalkeuring: per hoofdstuk van OWASP ASVS 5.0 wat de keuring bekeek, en wat niet.
// Zo ziet een CTO in één blik wat "geen bevindingen" wel en niet betekent. Stand: gecontroleerd, deels, niet of n.v.t.
function dekking(scan, findings = [], tests = []) {
  const p = scan.portaal || {}; const cert = scan.cert && !scan.cert.viaProxy && !scan.cert.error; const https = scan.origin.startsWith('https');
  const ws = p.websocket?.geopend > 0; const subs = scan.pages.filter((x) => x.sub).length; const meer = scan.pages.length - subs;
  // Pakket C: wat de diepere controles toevoegen. Zonder die gegevens (een oudere scan) blijft de tabel zoals ze was.
  const d = p.diep || {}; const a = d.actief?.stand === 'uitgevoerd' ? d.actief : null; const af = a?.afmelden?.stand === 'gedaan';
  const tokens = d.sessie?.tokens || []; const st = d.storing && !d.storing.fout ? d.storing : null; const opgezocht = (d.osv || []).filter((x) => x.stand === 'opgezocht');
  const axe = scan.pages.filter((x) => x.axe?.regels).length; const focus = scan.pages.filter((x) => x.focus?.elementen).length; const geheim = !!p.diep;
  const rij = (hoofdstuk, onderwerp, stand, wel, niet) => ({ hoofdstuk, onderwerp, stand, wel, niet });
  return [
    rij('V1', L`Codering en opschoning van invoer`, 'niet', '', L`Vraagt invoer sturen naar de portal. De keuring vult niets in.`),
    rij('V2', L`Validatie en bedrijfslogica`, 'niet', '', L`Er wordt niets aangemaakt, gewijzigd of verzonden.`),
    rij('V3', L`Beveiliging in de browser`, 'deels', L`Beveiligingsheaders, Content-Security-Policy, vlaggen van sessiecookies, onbeveiligd geladen inhoud.`, L`Of de Content-Security-Policy in de praktijk elk script tegenhoudt.`),
    rij('V4', L`API en webdiensten`, 'deels', L`De gegevensvragen die de portal zelf stuurde op ${meer} schermen: foutcodes, versie-informatie en welke herkomst de API toelaat${a ? L`, ook met één leesvraag met een vreemde herkomst per dienst` : ''}.`, L`Afwijkende verzoeken, andere nummers of rollen. Adressen die de portal op deze schermen niet aanriep.`),
    rij('V5', L`Bestanden`, 'niet', '', L`Geen uploads of downloads.`),
    rij('V6', L`Aanmelden`, 'deels', L`Of zonder sessie het aanmeldscherm verschijnt${tokens.some((t) => t.amr) ? L`; welke aanmeldmethodes in het token staan` : ''}.`, L`Wachtwoordregels, ${tokens.some((t) => t.amr) ? '' : L`tweede stap, `}rem op pogingen en foutmeldingen bij het aanmelden.`),
    rij('V7', L`Sessiebeheer`, 'deels', L`Of de sessie na herladen blijft; vlaggen van sessiecookies; een token in de opslag van de browser${d.sessie ? L`; hoe lang tokens en cookies geldig blijven` : ''}${af ? L`; of de server de oude sessie weigert na afmelden` : ''}.`, af ? L`Vervaltijd bij inactiviteit en gelijktijdige sessies.` : L`Afmelden, vervaltijd en of de server een oude sessie weigert.`),
    rij('V8', L`Rechten (autorisatie)`, 'deels', L`Of er zonder aanmelding persoonsgegevens binnenkomen (steekproef van ${(p.zonder || []).length} schermen${a ? L`, en ${a.zonder.getest.length} API-adressen elk één keer gevraagd zonder sessie` : ''}).`, L`Rollen onderling en de scheiding tussen klanten: dat vraagt een tweede testaccount.`),
    rij('V9', 'Tokens', tokens.length ? 'deels' : 'niet', tokens.length ? L`Geldigheidsduur en uitgever van de tokens, zonder de waarde te bewaren.` : '', tokens.length ? L`Ondertekening en verdere inhoud van tokens.` : L`Inhoud, geldigheid en ondertekening van tokens. De keuring leest nooit de waarde van een token.`),
    rij('V10', L`OAuth en OIDC`, 'niet', '', L`Niet onderzocht.`),
    rij('V11', L`Cryptografie`, 'niet', '', L`Niet zichtbaar van buitenaf.`),
    rij('V12', L`Beveiligde verbinding`, https ? (cert ? 'gecontroleerd' : 'deels') : 'niet', https ? L`Doorverwijzing van http naar https, HSTS${cert ? L` en het certificaat` : ''}.` : '', https ? (cert ? L`Versies en sleutels van TLS.` : L`Het certificaat was niet te lezen vanaf deze meetplaats. Versies en sleutels van TLS.`) : L`De portal gebruikt geen https.`),
    rij('V13', L`Configuratie`, 'deels', L`Versie-informatie in antwoorden en serversoftware voorbij het einde van de ondersteuning${opgezocht.length ? L`; bekende lekken opgezocht voor ${opgezocht.map((x) => `${x.naam} ${x.versie}`).join(', ')}` : ''}.`, L`${opgezocht.length ? L`Software waarvan de versie niet zichtbaar is.` : L`Bekende lekken per versie zijn niet opgezocht.`} Instellingen op de server zelf.`),
    rij('V14', L`Gegevensbescherming`, 'deels', L`Namen en gegevens uit de portal zijn niet bewaard; alleen veldnamen${geheim ? L`. Of een wachtwoord, pincode of sleutel volledig in een antwoord staat` : ''}.`, L`Welke velden een rol te veel krijgt, en hoe lang de browser gegevens bewaart.`),
    rij('V15', L`Veilige code en architectuur`, 'niet', '', L`Vraagt inzage in de code.`),
    rij('V16', L`Logging en foutafhandeling`, 'deels', L`Serverfouten (5xx), geweigerde gegevensvragen en niet-opgevangen scriptfouten${st ? L`; wat de gebruiker ziet bij een serverfout en zonder netwerk (nagebootst in de browser)` : ''}.`, st ? L`Wat de server logt.` : L`Wat de server logt, en hoe de portal reageert als een dienst uitvalt.`),
    rij('V17', 'WebRTC', 'niet', '', L`Niet onderzocht.`),
    rij('', L`Werking van de schermen`, 'gecontroleerd', L`${meer} schermen uit het menu geopend${subs ? L`, met ${subs} ${subs === 1 ? 'tabblad of detailscherm' : 'tabbladen en detailschermen'}` : ''}${ws ? L`; de live verbinding opende en ontving gegevens` : ''}${st?.herstel?.hadWs ? L`, en is getest op herstel na een onderbreking` : ''}.`, subs ? L`Verdere rijen van een tabel, dialoogvensters en alles wat iets wijzigt.` : L`Schermen achter een rij in een tabel, dialoogvensters en alles wat iets wijzigt.`),
    rij('', L`Snelheid`, 'gecontroleerd', scan.pages.some((x) => x.wisselMs != null) ? L`Openen na herladen en wisselen binnen de portal, met de traagste gegevensvragen.` : L`Openen na een volledige herlaadbeurt.`, L`Vanaf één meetplaats; de snelheid van een echt alarm is niet gemeten.`),
    rij('', L`Toegankelijkheid (WCAG 2.2)`, 'deels', axe ? L`axe-core op ${axe} schermen (niveau A en AA, met klikdoelen van 24 pixels)${focus ? L` en een toetsenbordronde voor zichtbare focus op ${focus} schermen` : ''}. Knoppen en velden zonder naam (4.1.2) en de taal van de pagina (3.1.1).` : L`Knoppen en velden zonder naam (4.1.2) en de taal van de pagina (3.1.1).`, axe ? L`Wat alleen met de hand te beoordelen is: bediening met een schermlezer, een zinvolle volgorde, begrijpelijke foutmeldingen.` : L`Contrast, toetsenbordbediening, zichtbare focus en klikdoelen.`),
  ];
}

module.exports = { normVoor, reden, verrijk, csvBijlage, dekking };

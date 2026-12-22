// Normkoppeling: koppelt elke bevinding aan erkende kaders, zodat een CTO en zijn team ze kunnen opzoeken,
// inschatten en als ticket overnemen. De referenties staan alleen in het technische rapport en de bijlage.
//  - ASVS = OWASP Application Security Verification Standard 5.0. We verwijzen per onderwerp en niet per
//    sectienummer, omdat versie 5.0 de nummering herschikte; het onderwerp blijft juist opzoekbaar.
//  - API  = OWASP API Security Top 10 2023.
//  - WCAG = Web Content Accessibility Guidelines 2.2, met het niveau (A of AA).
//  - CWE  = Common Weakness Enumeration (gangbare, stabiele nummers).

// Elke regel koppelt een bevindingssleutel aan referenties. De eerste die past, telt.
const REF = [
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
  const m = REF.find(([re]) => re.test(f.key || ''));
  const r = m ? m[1] : {};
  return [r.asvs, r.api, r.wcag, r.cwe].filter(Boolean);
}

// Ernst in woorden: geeft het cijfer (Very High/High/…) een leesbare reden. Afgestemd op het soort bevinding,
// zodat toegankelijkheid of traagheid niet in misbruik-termen wordt beschreven.
function reden(f) {
  const cat = (f.categorie || '').toLowerCase();
  if (/toegankelijk/.test(cat)) return (f.dringend || f.prioriteit === 'hoog')
    ? 'blokkeert gebruikers met een schermlezer of toetsenbord'
    : 'hindert gebruikers met een schermlezer of toetsenbord';
  if (/snelheid/.test(cat)) return 'vertraagt het dagelijks gebruik';
  if (/browserfout|pagina|werking|gegevens/.test(cat) && !f.dringend && f.prioriteit !== 'hoog')
    return f.prioriteit === 'middel' ? 'matige impact op de werking × komt in de praktijk voor' : 'kleine impact op de werking';
  const impact = f.dringend ? 'grote impact (toegang tot gegevens of veiligheid van mensen)'
    : f.prioriteit === 'hoog' ? 'grote impact op gebruikers of gegevens'
      : f.prioriteit === 'middel' ? 'matige impact'
        : 'kleine impact (hardening)';
  const kans = f.dringend ? 'zonder voorkennis te misbruiken'
    : f.zekerheid === 'aanwijzing' ? 'vermoeden, nog niet bevestigd'
      : (f.prioriteit === 'laag' || f.prioriteit === 'te beoordelen') ? 'weinig waarschijnlijk misbruikt'
        : 'realistisch te misbruiken';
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
  const kop = ['nummer', 'titel', 'prioriteit', 'dringend', 'zekerheid', 'categorie', 'dienst', 'pagina', 'melding', 'stappen', 'verwacht', 'voor_webdeveloper', 'advies', 'klaar_wanneer', 'ernst_reden', 'normreferenties', 'status', 'aanvaard', 'sleutel'];
  const rij = (f) => { const t = f.ticket || {};
    return [f.nummer, t.titel, f.prioriteit, f.dringend ? 'ja' : 'nee', f.zekerheid || 'vastgesteld', f.categorie, (t.dienst || []).join(' | '),
      f.pagina, f.titel ? `${f.titel}: ${f.klant}` : f.klant, (t.stappen || []).map((x, i) => `${i + 1}. ${x}`).join(' '), t.verwacht, f.webbouwer, t.advies, t.klaar, f.reden || reden(f),
      (f.norm && f.norm.length ? f.norm : normVoor(f)).join(' | '), f.status || '', f.aanvaard ? `${f.aanvaard.status}: ${f.aanvaard.reden}${f.aanvaard.door ? ` (${f.aanvaard.door}${f.aanvaard.datum ? `, ${f.aanvaard.datum}` : ''})` : ''}` : '', f.key]; };
  return [kop, ...findings.map(rij)].map((r) => r.map(veld).join(',')).join('\r\n') + '\r\n';
}

// Dekkingstabel van een portalkeuring: per hoofdstuk van OWASP ASVS 5.0 wat de keuring bekeek, en wat niet.
// Zo ziet een CTO in één blik wat "geen bevindingen" wel en niet betekent. Stand: gecontroleerd, deels, niet of n.v.t.
function dekking(scan, findings = [], tests = []) {
  const p = scan.portaal || {}; const cert = scan.cert && !scan.cert.viaProxy && !scan.cert.error; const https = scan.origin.startsWith('https');
  const ws = p.websocket?.geopend > 0; const meer = scan.pages.length;
  const rij = (hoofdstuk, onderwerp, stand, wel, niet) => ({ hoofdstuk, onderwerp, stand, wel, niet });
  return [
    rij('V1', 'Codering en opschoning van invoer', 'niet', '', 'Vraagt invoer sturen naar de portal. De keuring vult niets in.'),
    rij('V2', 'Validatie en bedrijfslogica', 'niet', '', 'Er wordt niets aangemaakt, gewijzigd of verzonden.'),
    rij('V3', 'Beveiliging in de browser', 'deels', 'Beveiligingsheaders, Content-Security-Policy, vlaggen van sessiecookies, onbeveiligd geladen inhoud.', 'Of de Content-Security-Policy in de praktijk elk script tegenhoudt.'),
    rij('V4', 'API en webdiensten', 'deels', `De gegevensvragen die de portal zelf stuurde op ${meer} schermen: foutcodes, versie-informatie en welke herkomst de API toelaat.`, 'Afwijkende verzoeken, andere nummers of rollen. Adressen die de portal op deze schermen niet aanriep.'),
    rij('V5', 'Bestanden', 'niet', '', 'Geen uploads of downloads.'),
    rij('V6', 'Aanmelden', 'deels', 'Of zonder sessie het aanmeldscherm verschijnt.', 'Wachtwoordregels, tweede stap, rem op pogingen en foutmeldingen bij het aanmelden.'),
    rij('V7', 'Sessiebeheer', 'deels', 'Of de sessie na herladen blijft; vlaggen van sessiecookies; een token in de opslag van de browser.', 'Afmelden, vervaltijd en of de server een oude sessie weigert.'),
    rij('V8', 'Rechten (autorisatie)', 'deels', `Of er zonder aanmelding persoonsgegevens binnenkomen (steekproef van ${(p.zonder || []).length} schermen).`, 'Rollen onderling en de scheiding tussen klanten: dat vraagt een tweede testaccount.'),
    rij('V9', 'Tokens', 'niet', '', 'Inhoud, geldigheid en ondertekening van tokens. De keuring leest nooit de waarde van een token.'),
    rij('V10', 'OAuth en OIDC', 'niet', '', 'Niet onderzocht.'),
    rij('V11', 'Cryptografie', 'niet', '', 'Niet zichtbaar van buitenaf.'),
    rij('V12', 'Beveiligde verbinding', https ? (cert ? 'gecontroleerd' : 'deels') : 'niet', https ? `Doorverwijzing van http naar https, HSTS${cert ? ' en het certificaat' : ''}.` : '', https ? (cert ? 'Versies en sleutels van TLS.' : 'Het certificaat was niet te lezen vanaf deze meetplaats. Versies en sleutels van TLS.') : 'De portal gebruikt geen https.'),
    rij('V13', 'Configuratie', 'deels', 'Versie-informatie in antwoorden en serversoftware voorbij het einde van de ondersteuning.', 'Bekende lekken per versie zijn niet opgezocht. Instellingen op de server zelf.'),
    rij('V14', 'Gegevensbescherming', 'deels', 'Namen en gegevens uit de portal zijn niet bewaard; alleen veldnamen.', 'Welke velden een rol te veel krijgt, en hoe lang de browser gegevens bewaart.'),
    rij('V15', 'Veilige code en architectuur', 'niet', '', 'Vraagt inzage in de code.'),
    rij('V16', 'Logging en foutafhandeling', 'deels', 'Serverfouten (5xx), geweigerde gegevensvragen en niet-opgevangen scriptfouten.', 'Wat de server logt, en hoe de portal reageert als een dienst uitvalt.'),
    rij('V17', 'WebRTC', 'niet', '', 'Niet onderzocht.'),
    rij('', 'Werking van de schermen', 'gecontroleerd', `${meer} schermen uit het menu geopend${ws ? '; de live verbinding opende en ontving gegevens' : ''}.`, 'Schermen achter een rij in een tabel, dialoogvensters en alles wat iets wijzigt.'),
    rij('', 'Snelheid', 'gecontroleerd', scan.pages.some((x) => x.wisselMs != null) ? 'Openen na herladen en wisselen binnen de portal, met de traagste gegevensvragen.' : 'Openen na een volledige herlaadbeurt.', 'Vanaf één meetplaats; de snelheid van een echt alarm is niet gemeten.'),
    rij('', 'Toegankelijkheid (WCAG 2.2)', 'deels', 'Knoppen en velden zonder naam (4.1.2) en de taal van de pagina (3.1.1).', 'Contrast, toetsenbordbediening, zichtbare focus en klikdoelen.'),
  ];
}

module.exports = { normVoor, reden, verrijk, csvBijlage, dekking };

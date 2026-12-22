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

// Machine-leesbare bijlage voor een issue-tracker: één rij per bevinding, met de normreferenties en de ernstreden.
function csvBijlage(findings, origin) {
  const veld = (v) => `"${String(v ?? '').replace(/"/g, '""').replace(/\s+/g, ' ').trim()}"`;
  const kop = ['prioriteit', 'dringend', 'zekerheid', 'categorie', 'pagina', 'melding', 'voor_webdeveloper', 'ernst_reden', 'normreferenties', 'status', 'sleutel'];
  const rij = (f) => [f.prioriteit, f.dringend ? 'ja' : 'nee', f.zekerheid || 'vastgesteld', f.categorie,
    f.pagina, f.titel ? `${f.titel}: ${f.klant}` : f.klant, f.webbouwer, f.reden || reden(f),
    (f.norm && f.norm.length ? f.norm : normVoor(f)).join(' | '), f.status || '', f.key];
  return [kop, ...findings.map(rij)].map((r) => r.map(veld).join(',')).join('\r\n') + '\r\n';
}

module.exports = { normVoor, reden, verrijk, csvBijlage };

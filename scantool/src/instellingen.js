// Instellingen van één portal, naast haar keuringen (instellingen.json). Nu één keuze: ondersteunt de portal schermlezers?
// Zegt de eigenaar bewust nee, dan staan de punten die alleen voor schermlezers gelden apart in het rapport en tellen ze
// niet mee in de score. Contrast, klikdoelen en bediening met het toetsenbord blijven meetellen: die raken elke gebruiker.
const fs = require('fs'); const path = require('path');

const NIET = 'niet ondersteund'; const WEL = 'ondersteund';
const bestand = (hostDir) => path.join(hostDir, 'instellingen.json');
function lees(hostDir) { try { const j = JSON.parse(fs.readFileSync(bestand(hostDir), 'utf8')); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; } catch { return {}; } }
function bewaar(hostDir, wijziging) { fs.mkdirSync(hostDir, { recursive: true }); const j = { ...lees(hostDir), ...wijziging }; fs.writeFileSync(bestand(hostDir), JSON.stringify(j, null, 2)); return j; }
// --zonder-schermlezers of --met-schermlezers op de opdrachtregel: true, false of undefined (niet gekozen).
const uitVlag = (args) => (args.includes('--zonder-schermlezers') ? false : args.includes('--met-schermlezers') ? true : undefined);

// De regels van axe-core die enkel hulpsoftware raken: namen, rollen en attributen die een ziende gebruiker niet merkt.
const AXE_SCHERMLEZER = /^(aria-(?!hidden-focus$).*|.*-(name|alt)|label|list|listitem|definition-list|dlitem|duplicate-id-aria|html-(has-lang|lang-valid|xml-lang-mismatch)|valid-lang|frame-title|td-headers-attr|td-has-header|th-has-data-cells|scope-attr-valid|presentation-role-conflict|empty-heading|empty-table-header)$/;
const alleenSchermlezer = (key) => /^portaal\|(namen|taal)$/.test(key) || (key.startsWith('a11y|') && AXE_SCHERMLEZER.test(key.slice(5)));

module.exports = { lees, bewaar, uitVlag, alleenSchermlezer, NIET, WEL };

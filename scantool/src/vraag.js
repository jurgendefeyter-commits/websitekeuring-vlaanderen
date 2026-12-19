// Eenvoudige vragen in de terminal. Werkt in PowerShell, Terminal en met een doorgegeven invoer (pipe).
// Regels die binnenkomen voor er een vraag openstaat, worden bewaard (belangrijk bij een pipe).
const readline = require('readline');

let rl = null; const wachtrij = []; let wachter = null; let dicht = false;

function start() {
  if (rl) return;
  dicht = false;
  rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
  rl.on('line', (l) => { if (wachter) { const w = wachter; wachter = null; w(l); } else wachtrij.push(l); });
  rl.on('SIGINT', () => { process.stdout.write('\nGestopt.\n'); process.exit(130); });
  rl.on('close', () => { dicht = true; rl = null; if (wachter) { const w = wachter; wachter = null; w(null); } });
}

// Stelt een vraag en geeft het antwoord (zonder spaties rond). null als de invoer gesloten is.
async function vraag(tekst, standaard = '') {
  start();
  process.stdout.write(tekst);
  if (wachtrij.length) { const l = wachtrij.shift(); if (!process.stdin.isTTY) process.stdout.write(l + '\n'); return l.trim() || standaard; }
  if (dicht) return null;
  const l = await new Promise((r) => { wachter = r; });
  if (l === null) { process.stdout.write('\n'); return null; }
  if (!process.stdin.isTTY) process.stdout.write(l + '\n');
  return l.trim() || standaard;
}

async function jaNee(tekst, standaard = true) {
  const a = await vraag(`${tekst} ${standaard ? '(J/n)' : '(j/N)'} `);
  if (a === null || a === '') return standaard;
  return /^j|^y/i.test(a);
}

// Voor een lange taak met eigen uitvoer (Playwright): de terminal even vrijgeven.
function pauze() { if (rl && process.stdin.isTTY) { rl.close(); rl = null; } }
function stop() { if (rl) { rl.close(); rl = null; } }

module.exports = { vraag, jaNee, pauze, stop, interactief: () => !!process.stdin.isTTY || process.env.KEURING_INTERACTIEF === '1' };

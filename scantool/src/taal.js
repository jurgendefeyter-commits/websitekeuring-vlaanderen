// Taal van de rapporten. De teksten staan in het Nederlands in de code; L`...` geeft dezelfde tekst terug, of de Engelse
// vertaling uit engels.js wanneer het Engelse rapport wordt opgemaakt. Zonder vertaling blijft de tekst Nederlands en
// komt hij in de lijst gemist(), zodat de keurder het ziet.
let taal = 'nl'; const mis = new Set(); let cat = null;
const C = () => (cat = cat || require('./engels'));
const sleutel = (delen) => delen.join('{}');

// Een waarde uit de scan of uit een vaste lijst (bv. "niet bereikbaar"): alleen vertaald als ze letterlijk in de woordenlijst staat.
function W(x) {
  if (taal === 'nl' || typeof x !== 'string') return x;
  const c = C(); if (Object.prototype.hasOwnProperty.call(c.W, x)) return c.W[x];
  for (const [re, en] of c.P) if (re.test(x)) return x.replace(re, en);
  return x;
}
// Engelse sjabloon invullen: {0} is de eerste waarde, {0|s} een meervouds-s, {0|is|are} enkelvoud of meervoud.
function vul(en, waarden) {
  let volg = 0;
  return en.replace(/\{(\d*)(?:\|([^{}|]*)(?:\|([^{}]*))?)?\}/g, (_, n, a, b) => {
    const v = waarden[n === '' ? volg++ : Number(n)];
    if (a === undefined) return String(W(v) ?? '');
    const een = Number(v) === 1; return b === undefined ? (een ? '' : a) : (een ? a : b);
  });
}
function L(delen, ...waarden) {
  if (taal === 'nl') { let s = delen[0]; for (let i = 0; i < waarden.length; i++) s += String(waarden[i]) + delen[i + 1]; return s; }
  const k = sleutel(delen); const c = C();
  if (!Object.prototype.hasOwnProperty.call(c.S, k)) { mis.add(k); let s = delen[0]; for (let i = 0; i < waarden.length; i++) s += String(W(waarden[i])) + delen[i + 1]; return s; }
  return vul(c.S[k], waarden);
}
// Tekst die al bij de scan in het Nederlands gemaakt en bewaard is (de meldingen van de securitycontroles): terug te
// vertalen met de sjablonen in engels.js (R). Wat tussen de vaste woorden staat (een versie, een adres), blijft behouden.
let patronen = null; const veilig = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function V(x) {
  if (taal === 'nl' || typeof x !== 'string' || !x) return x;
  const w = W(x); if (w !== x) return w;
  patronen = patronen || Object.entries(C().R).sort((a, b) => b[0].length - a[0].length).map(([k, en]) => [new RegExp(`^${k.split('{}').map(veilig).join('([\\s\\S]*?)')}$`), en]);
  for (const [re, en] of patronen) { const m = x.match(re); if (m) return vul(en, m.slice(1).map(V)); }
  const delen = x.split(/( \| |; )/); if (delen.length > 1) return delen.map((d, i) => (i % 2 ? d : V(d))).join('');
  return x;
}
// Een grote paginasjabloon: elk vast stuk apart vertaald (engels.js, H), de ingevoegde stukken blijven zoals ze zijn.
const stuk = (d) => { const c = C(); return Object.prototype.hasOwnProperty.call(c.H, d) ? c.H[d] : d; };
function H(delen, ...waarden) {
  const en = taal !== 'nl'; let s = en ? stuk(delen[0]) : delen[0];
  for (let i = 0; i < waarden.length; i++) s += String(en ? W(waarden[i]) : waarden[i]) + (en ? stuk(delen[i + 1]) : delen[i + 1]);
  return s;
}
// Een getal met een komma (Nederlands) of een punt (Engels).
const G = (s) => (taal === 'nl' ? String(s) : String(s).replace(/(\d),(\d)/g, '$1.$2'));
const zet = (t) => { taal = t === 'en' ? 'en' : 'nl'; };
// Iets uitvoeren in een andere taal en daarna de vorige taal terugzetten (ook bij een fout).
async function inTaal(t, fn) { const vorig = taal; zet(t); try { return await fn(); } finally { taal = vorig; } }
module.exports = { L, W, G, H, V, zet, inTaal, huidig: () => taal, gemist: () => [...mis], sleutel };

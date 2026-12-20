// Prioriteit zoals de rapporten ze tonen (op vraag van Jurgen in het Engels): Very High, High, Medium, Low.
// Intern blijven de sleutels hoog, middel, laag en te beoordelen.
// Very High = wat dezelfde dag aan de eigenaar gemeld moet worden (bv. een geheime sleutel leesbaar in de code).
// "Te beoordelen" (bv. een ontbrekende aanbevolen header) toont als Low.
const PRIO = {
  'very high': { naam: 'Very High', fg: '#ffffff', bg: '#9b1c1c' },
  hoog: { naam: 'High', fg: '#9b1c1c', bg: '#fde2e1' },
  middel: { naam: 'Medium', fg: '#8a4b00', bg: '#fdefd8' },
  laag: { naam: 'Low', fg: '#1f4f7a', bg: '#e6eef7' },
  'te beoordelen': { naam: 'Low', fg: '#1f4f7a', bg: '#e6eef7' },
};
const prio = (p, dringend = false) => (dringend ? PRIO['very high'] : PRIO[p] || { naam: p, fg: '#4a5160', bg: '#eceef2' });
module.exports = { prio, PRIO };

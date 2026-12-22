// Shared between the browser form and the server so both read a free-form
// request the same way. The original text is always stored separately and
// never rewritten by this parser.
export const requestLimits = {
  text: 5000,
  instructions: 1000,
  items: 100,
  qty: 99,
  name: 120,
  store: 100,
  detail: 80,
  note: 200,
};

const instructionStart = /^(please|note|notes|instruction|instructions|special instructions?|reminder|make sure)\b/i;
const bullet = /^[-*•·]\s+/;
const numbered = /^\d+[.)]\s+/;
// Product names that start with a number, not a quantity: "7 Up", "3 in 1 coffee".
const numberedName = /^(?:7[\s-]*up|\d+\s*in\s*1)\b/i;

export function parseRequestText(text = '') {
  const items = [];
  const instructions = [];
  for (const raw of String(text).split(/\r?\n/)) {
    let line = raw.trim();
    if (!line) continue;
    line = line.replace(bullet, '');
    const numberedLine = line.match(numbered);
    if (numberedLine) line = line.slice(numberedLine[0].length).trim();
    if (!line) continue;
    // A heading such as "Please buy the following:" introduces the list.
    if (/:$/.test(line)) continue;
    const quantity = !numberedName.test(line) && line.match(/^(\d{1,2})\s*(?:x|×)?\s+(.+)$/i);
    if (quantity) {
      const qty = Math.max(1, Math.min(requestLimits.qty, Number(quantity[1])));
      const name = quantity[2].trim();
      if (name) items.push({ name, qty });
      continue;
    }
    if (instructionStart.test(line)) {
      instructions.push(line);
      continue;
    }
    items.push({ name: line, qty: 1 });
  }
  return { items, instructions: instructions.join('\n') };
}

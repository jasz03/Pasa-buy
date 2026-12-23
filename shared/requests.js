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
// Photos of the store's menu that one rider may send in one booking, and the size of each as base64 text.
export const menuPhotos = { count: 10, size: 400_000 };

// What the customer asked for, at the positions of the original list: the changed list when there is one.
export function askedItems({ request, wanted }) {
  if (!wanted) return request.items;
  return request.items.map((item, from) => {
    const own = wanted.items.find(i => i.from === from);
    if (!own) return item;
    // The brand and size of the original belong to that product only.
    return own.name === item.name ? { ...item, qty: own.qty } : { name: own.name, qty: own.qty };
  });
}

const instructionStart = /^(please|note|notes|instruction|instructions|special instructions?|reminder|make sure)\b/i;
const bullet = /^[-*•·]\s+/;
const numbered = /^\d+[.)]\s+/;
// Product names that start with a number, not a quantity: "7 Up", "3 in 1 coffee".
const numberedName = /^(?:7[\s-]*up|\d+\s*in\s*1)\b/i;

// "2 burgers", "2x burgers", "2pcs burgers"; then "burgers 2pcs", "burgers x2", "burgers 2x".
const leadingQty = /^([1-9]\d?)\s*(?:x|×|pcs?\.?|pieces?)?\s+(?:of\s+)?(.+)$/i;
const trailingQty = /^(.*[^\s,(-])[\s,(-]+(?:([1-9]\d?)\s*(?:x|×|pcs?\.?|pieces?)|(?:x|×)\s*([1-9]\d?))\)?$/i;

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
    const first = !numberedName.test(line) && line.match(leadingQty);
    const last = !first && line.match(trailingQty);
    if (first || last) {
      items.push(first ? { name: first[2], qty: Number(first[1]) } : { name: last[1], qty: Number(last[2] ?? last[3]) });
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

export const blankItem = () => ({
  name: '', qty: 1, store: '', brand: '', size: '', flavor: '', instructions: '', alternatives: '',
});
const details = ['store', 'brand', 'size', 'flavor', 'instructions', 'alternatives'];
const customised = row => row.touched?.length > 0 || row.hidden || details.some(key => row[key]);

// True when one name was typed or corrected into the other, not replaced by another product.
function sameLine(a, b) {
  const max = Math.min(a.length, b.length);
  let start = 0, end = 0;
  while (start < max && a[start] === b[start]) start++;
  while (end < max - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return start + end === max || (start + end) * 2 >= Math.max(a.length, b.length);
}

// Update the item rows from the request text without losing what the customer changed by hand.
// `source` is the parsed name a row came from (none for rows added by hand), `touched` lists the
// fields edited by hand, and `hidden` marks a removed row so typing does not bring it back.
export function mergeItems(rows, parsed) {
  const next = rows.map(row => ({ row, line: -1 }));
  const free = new Set(parsed.keys());
  const link = test => {
    for (const entry of next) {
      if (entry.line >= 0 || entry.row.source === undefined) continue;
      for (const i of free) {
        if (!test(entry.row.source, parsed[i].name)) continue;
        entry.line = i;
        free.delete(i);
        break;
      }
    }
  };
  link((a, b) => a === b);
  link(sameLine);
  const kept = next.flatMap(({ row, line }) => {
    if (line >= 0) {
      const { name, qty } = parsed[line];
      const touched = row.touched ?? [];
      return { line, row: {
        ...row, source: name, hidden: row.hidden && row.source === name,
        name: touched.includes('name') ? row.name : name, qty: touched.includes('qty') ? row.qty : qty,
      } };
    }
    if (row.source === undefined) return { line, row };
    // Its text line is gone: keep the row only if the customer worked on it.
    return customised(row) && !row.hidden ? { line, row: { ...row, source: undefined } } : [];
  });
  for (const i of free) {
    const row = { ...blankItem(), ...parsed[i], source: parsed[i].name };
    const blank = kept.findIndex(e => e.row.source === undefined && !String(e.row.name).trim() &&
      !details.some(key => e.row[key]));
    if (blank >= 0) { kept[blank] = { line: i, row }; continue; }
    const after = kept.findLastIndex(e => e.line >= 0 && e.line < i);
    kept.splice(after + 1 || (kept.some(e => e.line > i) ? 0 : kept.length), 0, { line: i, row });
  }
  return kept.map(e => e.row);
}

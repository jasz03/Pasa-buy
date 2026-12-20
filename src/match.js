const tokens = (s) =>
  s
    .toLowerCase()
    .replace(/\b(coffees|burgers|pizzas|buckets|drinks|meals)\b/g, (m) => m.slice(0, -1))
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
export function match(input, menu) {
  const requests = input
    .split(/[,\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((text) => {
      const [, count, term] = text.match(/^(?:(\d+)\s*(?:x\s*)?)?(.*)$/i)
      return {
        text,
        qty: Number(count ?? 1),
        words: tokens(
          term.replace(/^(?:orders? of |buckets? of )/i, (p) =>
            p.startsWith('bucket') ? 'bucket ' : ''
          )
        ),
      }
    })
  const shops = new Map(),
    missing = []
  requests.forEach(({ text, qty, words }, index) => {
    let found = false
    for (const item of menu) {
      const terms = tokens(item.name + ' ' + item.category)
      if (
        !item.available ||
        !words.length ||
        qty < 1 ||
        qty > 50 ||
        !words.every((w) => terms.some((t) => t.startsWith(w)))
      )
        continue
      found = true
      if (!shops.has(item.shop))
        shops.set(item.shop, { shop: item.shop, options: new Map(), covered: new Set() })
      const group = shops.get(item.shop)
      group.covered.add(index)
      const prev = group.options.get(item.id)
      group.options.set(item.id, { ...item, qty: (prev?.qty || 0) + qty })
    }
    if (!found) missing.push(text)
  })
  return {
    missing,
    count: requests.length,
    groups: Array.from(shops.values(), (g) => ({
      shop: g.shop,
      coverage: g.covered.size,
      items: [...g.options.values()].sort((a, b) => a.price - b.price),
    })).sort((a, b) => b.coverage - a.coverage || a.items[0].price - b.items[0].price),
  }
}

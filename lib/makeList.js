// Rush hour: everything still to make, added up, so the kitchen makes it in batches.
// "8 Tea (3 less sugar, 1 strong) · 4 Coffee · 2 Samosa"
export function makeList(orders) {
  const by = new Map();
  for (const o of orders) for (const i of o.items || []) {
    if (!(i.qty > 0)) continue;
    const row = by.get(i.name) || { name: i.name, qty: 0, notes: new Map() };
    row.qty += i.qty;
    const key = (i.notes || []).join(", ");
    if (key) row.notes.set(key, (row.notes.get(key) || 0) + i.qty);
    by.set(i.name, row);
  }
  return [...by.values()].sort((a, b) => b.qty - a.qty);
}


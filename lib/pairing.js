import { isRestricted } from "@/lib/restricted";

// Cart suggestion that goes with what's in the cart: tea → a snack, a snack or tiffin → tea, a cold drink → a snack.
const DRINK = /\b(tea|chai|coffee|milk|boost|horlicks|bournvita|badam|lemon tea|green tea)\b/i;
const COLD = /\b(juice|shake|lassi|soda|lime|mojito|buttermilk|majjiga|cool ?drink|falooda|smoothie|cooler|water)\b/i;
const SNACK = /\b(biscuits?|samosa|bun|puff|osmania|rusk|cake|vada|bajji|mirchi|pakod?a|bonda|cookie|chips|maggi|sandwich|toast|bread|egg|omelette|pastry|muffin|khari|namkeen|kachori|cutlet|roll)\b/i;
const TIFFIN = /\b(idli|dosa|upma|poori|puri|pongal|uttapam|pesarattu|meals|biryani|rice|parotta|chapati|roti|noodles|fried rice)\b/i;
const kind = (i) => { const s = `${i.en || i.name} ${i.enCat || i.category}`; return DRINK.test(s) ? "drink" : COLD.test(s) ? "cold" : TIFFIN.test(s) ? "tiffin" : SNACK.test(s) ? "snack" : "other"; };
const WANT = { drink: ["snack"], cold: ["snack"], snack: ["drink", "cold"], tiffin: ["drink", "cold"], other: ["drink", "snack"] };

export function pairFor(cartItems, items, ok) {
  if (!cartItems.length) return null;
  const have = new Set(cartItems.map(kind));
  const want = [...new Set([...have].flatMap((k) => WANT[k]))].filter((k) => !have.has(k) || k === "snack");
  const pool = items.filter((i) => ok(i) && !isRestricted(i.en || i.name, i.enCat || i.category));
  for (const w of want) {
    const pick = pool.filter((i) => kind(i) === w).sort((a, b) => a.price - b.price)[0];
    if (pick) return pick;
  }
  return null; // nothing that goes with it: better no suggestion than a random one
}

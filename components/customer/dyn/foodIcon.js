// A food emoji from the item's English name, for items without a photo.
const ICONS = [
  [["coffee"], "☕"], [["tea", "chai"], "🍵"], [["juice", "shake", "lassi", "soda", "water", "beverage", "drink", "milk"], "🥤"],
  [["biryani", "rice", "meals", "pulao", "thali", "curry", "dal"], "🍛"], [["burger"], "🍔"], [["pizza"], "🍕"], [["sandwich"], "🥪"],
  [["noodle", "chowmein", "maggi"], "🍜"], [["dosa", "idli", "vada", "uttapam", "upma", "pongal", "poori", "puri"], "🥞"],
  [["samosa", "puff", "momo", "roll", "frankie"], "🥟"], [["chicken", "kebab", "tandoori", "65", "mutton", "fish"], "🍗"],
  [["mirchi", "bajji", "pakoda", "pakora", "bonda", "punugulu"], "🌶️"], [["fries"], "🍟"], [["cake", "pastry", "brownie", "sweet", "dessert", "ice cream", "kulfi", "gulab"], "🍰"], [["egg", "omelette"], "🍳"],
  [["biscuit", "cookie"], "🍪"], [["cigar"], "🚬"],
];
export function foodIcon(item) {
  const s = `${item.en ?? item.name} ${item.enCat ?? item.category}`.toLowerCase();
  return ICONS.find(([words]) => words.some((w) => s.includes(w)))?.[1] || "🍽️";
}

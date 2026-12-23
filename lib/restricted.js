// Things that can't be sold online in India (tobacco, alcohol, medicines). Our Terms say these can only be
// "buy at counter", so the app enforces it: they show on the menu, but can't be ordered or paid for by QR.
const WORDS = /\b(cigarettes?|cigars?|ciggy|smokes?|tobacco|gutk?ha|pan ?masala|beedis?|bidis?|hookah|shisha|vapes?|e-?cig\w*|zarda|khaini|mawa|alcohol|liquor|beers?|wines?|whisk(e)?y|vodka|rum|brandy|gin|toddy|kallu|medicines?|tablets?|paracetamol|dolo|crocin|vicks action|condoms?|gold flake|classic milds?|marlboro|navy cut)\b/i;
export const isRestricted = (name = "", category = "") => WORDS.test(`${name} ${category}`);

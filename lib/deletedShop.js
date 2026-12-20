// A shop whose data was deleted (admin "Delete data"): kept only for its invoices and signed agreement.
export const isDeletedShop = (s) => !!s && s.suspended === true && s.name === "Deleted shop" && /^Data deleted on/.test(s.admin_note || "");
// The shop's old name, saved in the note when its data was deleted (so it can still be found).
export const deletedWas = (s) => (String(s?.admin_note || "").match(/was "(.+)"$/) || [])[1] || "";

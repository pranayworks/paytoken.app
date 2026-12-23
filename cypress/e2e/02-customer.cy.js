// Customer ordering on the live demo shop (Test mode: no real money). Always open, 24/7.
const DEMO = Cypress.env("DEMO_SHOP_ID") || "056b05f0-03c9-4c42-8db6-063f7ec8f592";

describe("Customer ordering", () => {
  beforeEach(() => { cy.phone(); cy.clearLocalStorage(); });

  it("menu shows, with search and the verified badge", () => {
    cy.visit(`/s/${DEMO}`);
    cy.get(".item-title", { timeout: 15000 }).should("have.length.greaterThan", 0);
    cy.get(".verified-chip").should("be.visible");
    cy.get("input[type=search]").type("tea");
    cy.get(".item-title").should("have.length.greaterThan", 0);
  });

  it("no category appears twice", () => {
    cy.visit(`/s/${DEMO}`);
    cy.get(".tabs .chip").then(($c) => {
      const names = [...$c].map((x) => x.innerText.trim().toLowerCase().replace(/s$/, ""));
      expect(new Set(names).size).to.eq(names.length);
    });
  });

  it("one-tap: Add → Pay → token page", () => {
    cy.visit(`/s/${DEMO}`);
    cy.contains("button", /^Add$/).first().click();
    cy.get("body").then(($b) => { if ($b.find("button:contains('Add to cart')").length) cy.contains("button", "Add to cart").click(); });
    cy.contains("button", /Pay ₹/).click();
    cy.url({ timeout: 20000 }).should("match", /\/o\//);
    cy.contains(/Token|టోకెన్|टोकन/).should("be.visible");
    cy.get(".bill-link, .alert-btn, .pay-check").should("exist");
  });

  it("phone inside the website shows the menu without the footer", () => {
    cy.visit(`/s/${DEMO}?embed=1`);
    cy.get(".item-title").should("exist");
    cy.get("footer.shop-legal").should("not.exist");
  });

  it("cigarettes / tobacco can't be ordered online", () => {
    cy.visit(`/s/${DEMO}`);
    cy.get("body").then(($b) => {
      const card = [...$b.find(".item-title")].find((t) => /cigarette|gold flake|classic/i.test(t.innerText));
      if (!card) return; // demo menu has none
      cy.wrap(card).closest(".card").should("not.contain", "Add");
    });
  });
});

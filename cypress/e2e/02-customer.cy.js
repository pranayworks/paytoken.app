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

  it("one-tap: \"Pay ₹\" on an item → token page", () => {
    cy.visit(`/s/${DEMO}`);
    cy.contains("button", /Pay ₹/).first().click();
    cy.url({ timeout: 20000 }).should("match", /\/o\//);
    cy.contains(/Token|టోకెన్|टोकन/).should("be.visible");
    cy.get(".bill-link, .alert-btn, .pay-check").should("exist");
  });

  it("phone inside the website shows the menu without the footer", () => {
    cy.visit(`/s/${DEMO}?embed=1`);
    cy.get(".item-title").should("exist");
    cy.get("footer.shop-legal").should("not.exist");
  });

});

// Shop owner screens (needs a test owner: CYPRESS_OWNER_EMAIL, CYPRESS_OWNER_PASSWORD, CYPRESS_SHOP_ID).
const SHOP = Cypress.env("SHOP_ID");
const ready = () => Cypress.env("OWNER_EMAIL") && SHOP;

describe("Owner portal", () => {
  before(function () { if (!ready()) this.skip(); });
  beforeEach(() => { cy.laptop(); cy.ownerLogin(); });

  ["", "/kot", "/menu", "/report", "/qr", "/staff", "/settings", "/attendance"].forEach((p) => {
    it(`dashboard${p || " overview"} opens without errors`, () => {
      cy.visit(`/dashboard/${SHOP}${p}`);
      cy.get("main").should("be.visible");
      cy.contains(/Something went wrong|This page could not be found/).should("not.exist");
    });
  });

  it("menu: search, counts and bulk add box", () => {
    cy.visit(`/dashboard/${SHOP}/menu`);
    cy.get(".menu-count").should("have.length.at.least", 3);
    cy.contains("button", "Add many items at once").click();
    cy.get("textarea").type("Test bulk tea, 11, Tea");
    cy.contains("1 items ready").should("be.visible");
    cy.contains("button", "Cancel").click();
  });

  it("staff page offers the Co-owner role", () => {
    cy.visit(`/dashboard/${SHOP}/staff`);
    cy.get("select").first().find("option").should("contain", "Co-owner");
  });

  it("live orders shows the money-cut finder", () => {
    cy.visit(`/dashboard/${SHOP}/kot`);
    cy.contains("Money cut but no token").should("be.visible");
  });
});

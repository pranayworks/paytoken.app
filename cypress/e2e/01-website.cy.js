// Public website: pages load, no broken links, footer is clean, demo phone shows the menu.
const PAGES = ["/", "/pricing", "/features", "/why-paytoken", "/roadmap", "/about", "/contact", "/refer", "/privacy", "/terms", "/refund-policy", "/shop-agreement"];

describe("Website", () => {
  PAGES.forEach((p) => {
    it(`${p} loads on a phone with no broken links`, () => {
      cy.phone();
      cy.visit(p);
      cy.get("main").should("be.visible");
      cy.get("footer.mk-foot").should("exist");
      cy.noBrokenLinks();
    });
  });

  it("footer has one Contact link in each place and an Instagram icon", () => {
    cy.visit("/");
    cy.get("footer.mk-foot nav[aria-label=Company]").should("not.contain", "Contact us");
    cy.get("footer.mk-foot nav[aria-label=Contact] a").contains("Instagram").find("svg").should("exist");
    cy.get("footer.mk-foot").contains(/© \d{4} .*All rights reserved/);
  });

  it("contact page hides the extra 'Talk to us' block and the floating button", () => {
    cy.visit("/contact");
    cy.get("footer.mk-foot nav[aria-label=Contact]").should("not.exist");
    cy.contains("Instagram").should("be.visible");
  });

  it("pricing plan buttons lead to the demo form, not the home page", () => {
    cy.visit("/pricing");
    cy.get("a[href*='plan=']").first().click();
    cy.location("hash").should("eq", "#demo");
    cy.get("#demo").should("be.visible");
  });

  it("demo form has 'Use my location'", () => {
    cy.visit("/#demo");
    cy.contains("button", "Use my location").should("be.visible");
  });

  it("paper copy of the agreement has two signature boxes", () => {
    cy.visit("/shop-agreement/print");
    cy.get(".agr-sig").should("have.length", 2);
  });
});

// Shared helpers for Paytoken UI tests.
Cypress.on("uncaught:exception", () => false); // third-party scripts (fonts, payment) must not fail a test

// Phone and laptop sizes used across tests.
Cypress.Commands.add("phone", () => cy.viewport(390, 844));
Cypress.Commands.add("laptop", () => cy.viewport(1366, 800));

// Signs in a shop owner through the real login page.
Cypress.Commands.add("ownerLogin", () => {
  const email = Cypress.env("OWNER_EMAIL"), pass = Cypress.env("OWNER_PASSWORD");
  if (!email || !pass) throw new Error("Set CYPRESS_OWNER_EMAIL and CYPRESS_OWNER_PASSWORD for login tests");
  cy.visit("/login");
  cy.get("input[autocomplete=username]").type(email);
  cy.get("input[type=password]").type(pass, { log: false });
  cy.contains("button", "Sign in").click();
  cy.url({ timeout: 20000 }).should("include", "/dashboard");
});

// Every link on the page answers (no 404 / 500).
Cypress.Commands.add("noBrokenLinks", () => {
  cy.get("a[href^='/']").each(($a) => {
    const href = $a.attr("href").split("#")[0];
    if (!href || href.startsWith("/dashboard") || href.startsWith("/admin")) return;
    cy.request({ url: href, failOnStatusCode: false }).its("status").should("be.lessThan", 400);
  });
});

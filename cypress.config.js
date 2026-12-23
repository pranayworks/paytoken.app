// Cypress UI tests for Paytoken. Run:  npx cypress@13 open   (or: npx cypress@13 run)
// Point it at any copy of the site with CYPRESS_BASE_URL (default: the live site).
// Login tests need CYPRESS_OWNER_EMAIL / CYPRESS_OWNER_PASSWORD (a test shop owner) and CYPRESS_SHOP_ID.
const { defineConfig } = require("cypress");

module.exports = defineConfig({
  e2e: {
    baseUrl: process.env.CYPRESS_BASE_URL || "https://paytoken-app.vercel.app",
    specPattern: "cypress/e2e/**/*.cy.js",
    supportFile: "cypress/support/e2e.js",
    viewportWidth: 390,
    viewportHeight: 844,
    defaultCommandTimeout: 10000,
    video: false,
    retries: { runMode: 1, openMode: 0 },
  },
});

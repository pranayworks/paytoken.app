# Paytoken UI tests (Cypress, JavaScript)

Run against the live site (default) or any copy:

```bash
npx cypress@13 open                                  # pick tests in a browser window
npx cypress@13 run                                   # run all, headless
CYPRESS_BASE_URL=http://localhost:3000 npx cypress@13 run
```

Owner tests need a **test** shop owner (never a real client):

```bash
CYPRESS_OWNER_EMAIL=test.owner@example.com CYPRESS_OWNER_PASSWORD=... CYPRESS_SHOP_ID=<shop uuid> npx cypress@13 run
```

| File | What it checks |
|---|---|
| `01-website.cy.js` | Every public page loads on a phone, no broken links, footer, contact page, pricing → demo form, agreement print |
| `02-customer.cy.js` | Demo shop menu, search, no duplicate categories, one-tap order to token page, embed view, tobacco blocked |
| `03-owner.cy.js` | Every owner page opens, menu tools, Co-owner role, money-cut finder |

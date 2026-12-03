// README addition: How to run tests

## Running Tests

1. Ensure you have Node.js installed (https://nodejs.org/).
2. Install Mocha globally if not already installed:
   npm install -g mocha
3. In this folder, run:
   mocha *.test.js

This will run all test files and report results in the terminal.

You can add more tests by creating new `.test.js` files.

## Vault and FCIM + VIF dashboards

The dashboards in `vault_dashboard/` and `fcim_dashboard/` use Node's built-in test runner (Node.js 18 or later), not Mocha. In either folder, run:

   node --test

Tests that need refreshed Vault data are skipped on computers that don't have it.

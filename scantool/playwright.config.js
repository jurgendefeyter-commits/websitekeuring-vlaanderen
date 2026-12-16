const { defineConfig } = require('@playwright/test');
const runDir = process.env.KEURING_RUN_DIR || 'runs/los';
module.exports = defineConfig({
  testDir: 'tests',
  workers: 1,
  retries: 0,
  timeout: 120000,
  expect: { timeout: 5000 },
  outputDir: `${runDir}/playwright`,
  reporter: [['list'], ['json', { outputFile: `${runDir}/testresultaten.json` }]],
  use: { actionTimeout: 10000, navigationTimeout: 30000, userAgent: 'Websitekeuring-demo/0.1 (+toestemming eigenaar)', screenshot: 'only-on-failure', ignoreHTTPSErrors: true, locale: 'nl-BE' },
});

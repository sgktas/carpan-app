import {defineConfig} from '@playwright/test';

/** Browser checks against the real client with recorded answers: no server, no wallet, no money. */
// The built client is served, so a page needs a handful of requests instead of thousands. `npm run e2e` builds it first.
const port=Number(process.env.E2E_PORT||5183);
export default defineConfig({
  testDir:'e2e',
  outputDir:'.local/e2e',
  snapshotPathTemplate:'.local/gorsel-taban/{arg}{ext}',
  fullyParallel:true,
  workers:4,
  timeout:30_000,
  expect:{timeout:10_000,toHaveScreenshot:{maxDiffPixelRatio:.002,animations:'disabled'}},
  reporter:[['line']],
  use:{actionTimeout:8_000,baseURL:`http://127.0.0.1:${port}`,channel:'chrome',timezoneId:'UTC',locale:'tr-TR',contextOptions:{reducedMotion:'reduce'},serviceWorkers:'block'},
  webServer:{command:`npx vite preview --outDir .local/e2e-dist --host 127.0.0.1 --port ${port} --strictPort`,url:`http://127.0.0.1:${port}`,reuseExistingServer:false,timeout:20_000},
});

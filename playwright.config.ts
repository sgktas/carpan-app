import {defineConfig} from '@playwright/test';

/** Browser checks against the real client with recorded answers: no server, no wallet, no money. */
// The built client is served, so a page needs a handful of requests instead of thousands. `npm run e2e` builds it first.
const port=Number(process.env.E2E_PORT||5183);
export default defineConfig({
  testDir:'e2e',
  outputDir:'.local/e2e',
  // E2E_SHOTS names another folder, to take a new set beside the approved one.
  snapshotPathTemplate:`.local/${process.env.E2E_SHOTS||'gorsel-taban'}/{arg}{ext}`,
  fullyParallel:true,
  workers:4,
  // Generous, so a busy computer slows the checks instead of failing them.
  timeout:90_000,
  expect:{timeout:20_000,toHaveScreenshot:{maxDiffPixelRatio:.002,animations:'disabled'}},
  reporter:[['line']],
  use:{actionTimeout:15_000,baseURL:`http://127.0.0.1:${port}`,channel:'chrome',timezoneId:'UTC',locale:'tr-TR',contextOptions:{reducedMotion:'reduce'},serviceWorkers:'block'},
  webServer:{command:`npx vite preview --outDir .local/e2e-dist --host 127.0.0.1 --port ${port} --strictPort`,url:`http://127.0.0.1:${port}`,reuseExistingServer:false,timeout:20_000},
});

// Lane E (plane2/graph-text-legend) Playwright config: the stock config's
// port 4178 is contended on this machine, so the lane runs on 4179 with
// only this spec file. Same server, setup and timeouts as the stock one.
import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4179";

export default defineConfig({
  testDir: "./tests/ui",
  testMatch: "graph-text2.spec.ts",
  timeout: 60000,
  globalSetup: "./tests/ui/global-setup.ts",
  forbidOnly: !!process.env.CI,
  retries: 0,
  use: {
    baseURL,
    browserName: "chromium",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run web -- --host 127.0.0.1 --port 4179 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
});

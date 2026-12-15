// Lane C (Plane Round 5) copy of playwright.navigator.config.ts on a
// unique port, for tests/ui/ux-remainders5.spec.ts.
import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4197";

export default defineConfig({
  testDir: "./tests/ui",
  testMatch: "ux-remainders5.spec.ts",
  timeout: 120000,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  use: {
    baseURL,
    browserName: "chromium",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run web -- --host 127.0.0.1 --port 4197 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
});

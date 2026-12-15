// Lane B (Plane Round 2) copy of playwright.config.ts on a unique port:
// 4178 is contended by the parallel 2.3.0 gate on this machine.
import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4189";

export default defineConfig({
  testDir: "./tests/ui",
  testMatch: "navigator-zoom2.spec.ts",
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
    command: "npm run web -- --host 127.0.0.1 --port 4189 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
});

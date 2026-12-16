import { defineConfig } from "@playwright/test";

// Lane H (plane3) copy of playwright.config.ts on its own port (4183 —
// 4178 is contended by parallel lanes), matching only this lane's spec.
const baseURL = "http://127.0.0.1:4183";

export default defineConfig({
  testDir: "./tests/ui",
  testMatch: "**/remainders3.spec.ts",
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
    command: "npm run web -- --host 127.0.0.1 --port 4183 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
});

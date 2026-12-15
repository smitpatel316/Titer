import { defineConfig } from "@playwright/test";

// Lane G copy of playwright.config.ts on a unique port (4189; 4178 is
// contended) without the gallery/grid warm-up this lane does not need.
const baseURL = "http://127.0.0.1:4189";

export default defineConfig({
  testDir: "./tests/ui",
  timeout: 90000,
  forbidOnly: !!process.env.CI,
  retries: 0,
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

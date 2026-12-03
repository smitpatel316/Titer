import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4178";

export default defineConfig({
  testDir: "./tests/ui",
  // The fixture mounts the real panel, whose module graph (stats index +
  // webR) is slow to transform on a cold Vite server on this box.
  timeout: 60000,
  // Warm the server before the suite (tests/ui/global-setup.ts): the first
  // fixture load pays the slow transform once, up front, instead of inside
  // a spec's expect timeout under full-suite load.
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
    command: "npm run web -- --host 127.0.0.1 --port 4178 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
});

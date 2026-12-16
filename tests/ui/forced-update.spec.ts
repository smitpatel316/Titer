// P0 E2E (Dec 16 2026 XPS evidence): a Windows install below the
// channel floor, forced dialog closed with the X — Titer must quit,
// not keep running. Headless, mocked bridge (forced-update-fixture).
import { expect, test } from "./fixtures";

// A Windows webview UA: currentPlatform() reads "windows", isMacOs false.
test.use({
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
});

interface Call {
  command: string;
  args?: { label?: string; title?: string; message?: string; buttons?: unknown };
}

const callsOf = (page: import("@playwright/test").Page) =>
  page.evaluate(() => (window as unknown as { __updateCalls: Call[] }).__updateCalls);

test("forced update dialog closed on Windows quits Titer", async ({ page }) => {
  // Cold Vite transform of the native module graph (webR et al.) can
  // outrun the default timeout under suite load, like the gallery
  // fixture's raised polls.
  test.setTimeout(180000);
  await page.goto("/tests/ui/forced-update.html?mode=forced", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("update-done")).toHaveText("true", { timeout: 30000 });
  const calls = await callsOf(page);
  const dialog = calls.find((c) => c.command === "dialog_message" && c.args?.label === "askToUpdate");
  expect(dialog, "the forced offer dialog was shown").toBeTruthy();
  // Single button, no Later — and the copy states the X consequence.
  expect(dialog?.args?.buttons).toEqual({ OkCustom: "Download from GitHub" });
  expect(dialog?.args?.message).toContain("This version can no longer run");
  expect(dialog?.args?.message).toContain("Closing this dialog will quit Titer");
  expect(dialog?.args?.message).not.toContain("Applications folder");
  expect(calls.some((c) => c.command === "quit_app"), "closing the forced dialog quits").toBe(true);
  expect(calls.some((c) => c.command === "download_update")).toBe(false);
  expect(calls.some((c) => c.command === "open_link")).toBe(false);
});

test("optional update dismissed on Windows keeps Titer running", async ({ page }) => {
  test.setTimeout(180000);
  await page.goto("/tests/ui/forced-update.html?mode=optional", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("update-done")).toHaveText("true", { timeout: 30000 });
  const calls = await callsOf(page);
  const dialog = calls.find((c) => c.command === "dialog_message" && c.args?.label === "askToUpdate");
  expect(dialog?.args?.buttons).toEqual({ OkCancelCustom: ["Download from GitHub", "Later"] });
  expect(calls.some((c) => c.command === "quit_app"), "Later never quits").toBe(false);
});

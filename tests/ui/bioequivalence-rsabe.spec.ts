import { expect, test } from "./fixtures";
test("BioequivalenceRsabeDialog switches tabs, validates s_WR, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bioequivalence-rsabe.html");
  await expect(page.getByTestId("rsabe-output")).toContainText("PASS", { timeout: 25_000 });
  await page.getByTestId("rsabe-swr").fill("-1");
  await expect(page.getByTestId("rsabe-error")).toBeVisible();
  await page.getByTestId("rsabe-tab-ema-widened-limits").click();
  await expect(page.getByTestId("rsabe-output")).toContainText("%");
  await page.getByTestId("rsabe-tab-cvwr-sample-size").click();
  await expect(page.getByTestId("rsabe-output")).toContainText("N=");
  await page.getByTestId("rsabe-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("BE Sample Size (2×2 Proxy),Value");
});
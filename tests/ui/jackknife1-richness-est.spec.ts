import { expect, test } from "./fixtures";
test("Jackknife1RichnessEstPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/jackknife1-richness-est.html");
  await expect(page.getByTestId("jk1-output")).toContainText("Jack1=6.80", { timeout: 25_000 });
  await page.getByTestId("jk1-input").fill("0 0");
  await expect(page.getByTestId("jk1-error")).toBeVisible();
  await page.getByTestId("jk1-input").fill("1 1 2 5 10");
  await expect(page.getByTestId("jk1-output")).toContainText("Comp=");
  await page.getByTestId("jk1-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Jackknife-1 Metric,Value,Notes");
});

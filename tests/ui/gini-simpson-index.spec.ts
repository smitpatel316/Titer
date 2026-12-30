import { expect, test } from "./fixtures";
test("GiniSimpsonIndexPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/gini-simpson-index.html");
  await expect(page.getByTestId("gs-output")).toContainText("GS=0.7500", { timeout: 25_000 });
  await page.getByTestId("gs-input").fill("0 0");
  await expect(page.getByTestId("gs-error")).toBeVisible();
  await page.getByTestId("gs-input").fill("25 25 25 25");
  await expect(page.getByTestId("gs-output")).toContainText("Inv=4.00");
  await page.getByTestId("gs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Gini-Simpson Metric,Value,Notes");
});

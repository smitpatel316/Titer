import { expect, test } from "./fixtures";
test("WilsonNewcombeDiffPanel computes hybrid score CI, validates counts, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/wilson-newcombe-diff.html");
  await expect(page.getByTestId("wn-output")).toContainText("Δ=", { timeout: 25_000 });
  await page.getByTestId("wn-x1").fill("99");
  await expect(page.getByTestId("wn-error")).toBeVisible();
  await page.getByTestId("wn-x1").fill("42");
  await page.getByTestId("wn-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,95% Score CI / p");
});
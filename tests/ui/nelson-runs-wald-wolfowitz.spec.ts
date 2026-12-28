import { expect, test } from "./fixtures";
test("NelsonRunsWaldWolfowitzPanel computes R/T/eta, validates length, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/nelson-runs-wald-wolfowitz.html");
  await expect(page.getByTestId("runs-output")).toContainText("η=", { timeout: 25_000 });
  await page.getByTestId("runs-input").fill("1,2,3");
  await expect(page.getByTestId("runs-error")).toBeVisible();
  await page.getByTestId("runs-input").fill("10,8,11,7,12,6,13,5");
  await page.getByTestId("runs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Randomness Test,Statistic,p-value / Note");
});
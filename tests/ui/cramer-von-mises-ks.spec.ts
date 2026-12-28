import { expect, test } from "./fixtures";
test("CramerVonMisesKsPanel computes T & V, validates samples, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cramer-von-mises-ks.html");
  await expect(page.getByTestId("cvm-output")).toContainText("T=", { timeout: 25_000 });
  await page.getByTestId("cvm-input").fill("A: NaN, 1, 2\nB: 3, 4, 5");
  await expect(page.getByTestId("cvm-error")).toBeVisible();
  await page.getByTestId("cvm-input").fill("A: 1.1, 1.4, 1.9, 2.1, 2.4\nB: 2.3, 2.7, 3.1, 3.6, 4.0");
  await page.getByTestId("cvm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Test,Statistic,Asymptotic p");
});
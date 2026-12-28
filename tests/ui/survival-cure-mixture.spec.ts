import { expect, test } from "./fixtures";
test("SurvivalCureMixturePanel computes cure fraction, switches dist, validates rows, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/survival-cure-mixture.html");
  await expect(page.getByTestId("cure-output")).toContainText("Cure π:", { timeout: 25_000 });
  await page.getByTestId("cure-dist").selectOption("exponential");
  await expect(page.getByTestId("cure-output")).toContainText("AIC:");
  await page.getByTestId("cure-input").fill("1,2\n2,1\n3,1\n4,0\n5,0\n6,0");
  await expect(page.getByTestId("cure-error")).toBeVisible();
  await page.getByTestId("cure-input").fill("time,event\n2,1\n4,1\n6,1\n8,1\n12,0\n18,0\n24,0\n30,0");
  await page.getByTestId("cure-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value,Note");
});
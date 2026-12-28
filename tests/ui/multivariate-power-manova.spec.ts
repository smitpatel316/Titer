import { expect, test } from "./fixtures";
test("MultivariatePowerManovaPanel switches tabs, validates eig, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/multivariate-power-manova.html");
  await expect(page.getByTestId("manova-output")).toContainText("Λ:", { timeout: 25_000 });
  await page.getByTestId("manova-tab-manova-power").click();
  await expect(page.getByTestId("manova-output")).toContainText("Power:");
  await page.getByTestId("manova-tab-wilks-pillai-f").click();
  await page.getByTestId("manova-eig").fill("-0.5, 0.2");
  await expect(page.getByTestId("manova-error")).toBeVisible();
  await page.getByTestId("manova-eig").fill("0.45, 0.12");
  await page.getByTestId("manova-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});
import { expect, test } from "./fixtures";

test("CohenFAnovaEffectPanel converts eta^2 and F to Cohen f, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cohen-f-anova-effect.html");
  await expect(page.getByTestId("cohen-f-anova-effect-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("cf-output")).toContainText("f=");
  await page.getByTestId("cf-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Input mode").selectOption("from-f-stat");
  await expect(page.getByTestId("cf-output")).toContainText("eta^2=");
  await page.getByLabel("F statistic").fill("-2");
  await expect(page.getByTestId("cf-error")).toBeVisible();
});

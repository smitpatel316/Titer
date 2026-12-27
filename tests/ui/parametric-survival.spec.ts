import { expect, test } from "./fixtures";

test("ParametricSurvivalPanel fits Weibull MLE and emits model table", async ({ page }) => {
  await page.goto("/tests/ui/parametric-survival.html");
  await expect(page.getByTestId("ps-trend")).toContainText("Increasing", { timeout: 25_000 });
  const shapeText = await page.getByTestId("ps-shape").textContent();
  expect(Number(shapeText)).toBeGreaterThan(1.5);

  await page.getByTestId("ps-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Model,Shape (k),Scale (λ),Median,95% CI Low,95% CI High,AIC,Milestone S(t),LR p vs Exp,Shape SE,Scale SE",
  );
});

import { expect, test } from "./fixtures";

test("PlsRegressionPanel computes R2Y/Q2/VIP, validates input, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/pls-regression-suite.html");
  const r2y = Number(((await page.getByTestId("pls-r2y").textContent({ timeout: 25_000 })) ?? "").replace("%", ""));
  expect(r2y).toBeGreaterThan(95);

  await page.getByTestId("pls-comp-input").fill("");
  await expect(page.getByTestId("pls-error")).toBeVisible();

  await page.getByTestId("pls-comp-input").fill("1");
  await page.getByTestId("pls-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Variable,Coef (β),VIP Score,Importance");
});

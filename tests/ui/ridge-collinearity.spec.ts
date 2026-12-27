import { expect, test } from "./fixtures";

test("RidgeCollinearityPanel flags high VIF, accepts manual lambda, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/ridge-collinearity.html");
  const vifHigh = Number(await page.getByTestId("rc-max-vif").textContent({ timeout: 25_000 }));
  expect(vifHigh).toBeGreaterThan(20);

  await page.getByTestId("rc-lambda-input").fill("5");
  await expect(page.getByTestId("rc-lambda")).toHaveText("5.000");

  await page
    .getByTestId("rc-data-input")
    .fill("0, 1, 1\n6, 1, -1\n-4, -1, 1\n2, -1, -1\n5, 2, 0\n-3, -2, 0\n-5, 0, 2\n7, 0, -2");
  const vifLow = Number(await page.getByTestId("rc-max-vif").textContent());
  expect(vifLow).toBeLessThan(2);

  await page.getByTestId("rc-data-input").fill("");
  await expect(page.getByTestId("rc-error")).toBeVisible();

  await page
    .getByTestId("rc-data-input")
    .fill("0, 1, 1\n6, 1, -1\n-4, -1, 1\n2, -1, -1\n5, 2, 0\n-3, -2, 0\n-5, 0, 2\n7, 0, -2");
  await page.getByTestId("rc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Feature,Ridge Coef,OLS Coef,VIF,Tolerance");
});

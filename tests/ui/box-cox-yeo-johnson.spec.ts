import { expect, test } from "./fixtures";

test("BoxCoxPanel estimates lambda, switches to Yeo-Johnson, validates errors, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/box-cox-yeo-johnson.html");
  const lam = Number((await page.getByTestId("bc-lambda").textContent({ timeout: 25_000 })) ?? "9");
  expect(Math.abs(lam)).toBeLessThan(0.25);
  await expect(page.getByTestId("bc-rec")).toHaveText("0");

  await page.getByTestId("bc-data-input").fill("-3, 0, 1, 2, 4, 8, 16");
  await expect(page.getByTestId("bc-error")).toBeVisible();

  await page.getByTestId("bc-method-select").selectOption("yeo-johnson");
  await expect(page.getByTestId("bc-lambda")).toBeVisible();

  await page.getByTestId("bc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Index,Raw Value,Transformed (λ̂)");
});

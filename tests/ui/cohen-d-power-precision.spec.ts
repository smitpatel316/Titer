import { expect, test } from "./fixtures";
test("CohenDPowerPrecisionPanel switches modes, validates SD, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cohen-d-power-precision.html");
  await expect(page.getByTestId("prec-output")).toContainText("n =", { timeout: 25_000 });
  await page.getByTestId("prec-mode-ci-width-prop").click();
  await expect(page.getByTestId("prec-output")).toContainText("n =");
  await page.getByTestId("prec-mode-type-s-m-error").click();
  await expect(page.getByTestId("prec-output")).toContainText("Type M:");
  await page.getByTestId("prec-mode-ci-width-mean").click();
  await page.getByTestId("prec-sd").fill("0");
  await expect(page.getByTestId("prec-error")).toBeVisible();
  await page.getByTestId("prec-sd").fill("10");
  await page.getByTestId("prec-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});

import { expect, test } from "./fixtures";

test("AutocorrelationPanel detects positive/negative autocorrelation and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/autocorrelation-suite.html");
  await expect(page.getByTestId("ac-verdict")).toHaveText("Positive autocorrelation", {
    timeout: 25_000,
  });
  const dwPos = Number(await page.getByTestId("ac-dw").textContent());
  expect(dwPos).toBeLessThan(1.0);

  await page.getByTestId("ac-series-input").fill("-2, 2, -2, 2, -2, 2, -2, 2, -2, 2");
  await expect(page.getByTestId("ac-verdict")).toHaveText("Negative autocorrelation");
  const dwNeg = Number(await page.getByTestId("ac-dw").textContent());
  expect(dwNeg).toBeGreaterThan(3.0);

  await page.getByTestId("ac-series-input").fill("");
  await expect(page.getByTestId("ac-error")).toBeVisible();

  await page.getByTestId("ac-series-input").fill("-2, 2, -2, 2, -2, 2, -2, 2, -2, 2");
  await page.getByTestId("ac-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Lag,ACF,PACF,95% Band,Flag");
});

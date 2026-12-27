import { expect, test } from "./fixtures";

test("WlsHeteroscedasticityPanel compares 1/X^2 vs OLS MARE and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/wls-heteroscedasticity.html");
  const mareWlsText = await page.getByTestId("wls-mare").textContent({ timeout: 25_000 });
  const mareWls = Number(mareWlsText?.replace("%", ""));
  expect(mareWls).toBeLessThan(5);

  await page.getByTestId("wls-weight-select").selectOption("ols");
  const mareOlsText = await page.getByTestId("wls-mare").textContent();
  const mareOls = Number(mareOlsText?.replace("%", ""));
  expect(mareOls).toBeGreaterThan(mareWls * 5);

  await page.getByTestId("wls-data-input").fill("");
  await expect(page.getByTestId("wls-error")).toBeVisible();

  await page
    .getByTestId("wls-data-input")
    .fill("1, 10.2\n5, 51.0\n10, 98.5\n50, 512.0\n100, 965.0\n500, 5210.0\n1000, 10450.0");
  await page.getByTestId("wls-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Estimate,SE,CI Low,CI High,Notes");
});

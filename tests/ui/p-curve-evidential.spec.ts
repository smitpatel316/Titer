import { expect, test } from "./fixtures";

test("PCurveEvidentialPanel computes Stouffer & binomial tests, validates bounds, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/p-curve-evidential.html");
  await expect(page.getByTestId("pcurve-verdict")).toHaveText("Evidential value", { timeout: 25_000 });

  await page.getByTestId("pcurve-input").fill("0.01, 0.02, 0.03");
  await expect(page.getByTestId("pcurve-error")).toBeVisible();

  await page.getByTestId("pcurve-input").fill("0.041, 0.043, 0.045, 0.046, 0.048, 0.049");
  await expect(page.getByTestId("pcurve-verdict")).toHaveText("Insufficient / absent");
  await page.getByTestId("pcurve-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Test / Bin,Statistic,p-value / Share");
});

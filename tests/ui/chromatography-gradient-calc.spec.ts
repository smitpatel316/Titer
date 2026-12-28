import { expect, test } from "./fixtures";

test("ChromatographyGradientDialog scales gradients, computes dwell & mobile phase, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/chromatography-gradient-calc.html");
  await expect(page.getByTestId("grad-f2")).toContainText("mL/min", { timeout: 25_000 });

  await page.getByTestId("grad-f1").fill("0");
  await expect(page.getByTestId("grad-error")).toBeVisible();
  await page.getByTestId("grad-f1").fill("1.0");

  await page.getByTestId("grad-tab-dwell").click();
  await expect(page.getByTestId("grad-td")).toHaveText("0.50 min");

  await page.getByTestId("grad-tab-mobile-phase").click();
  await expect(page.getByTestId("grad-orgvol")).toHaveText("500 mL");
  await page.getByTestId("grad-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Component / Property,Value,Units");
});

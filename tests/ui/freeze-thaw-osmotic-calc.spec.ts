import { expect, test } from "./fixtures";

test("FreezeThawOsmoticDialog computes CPA osmolality, stepwise wash, recovery, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/freeze-thaw-osmotic-calc.html");
  await expect(page.getByTestId("ft-m")).toHaveText("1.408 M", { timeout: 25_000 });

  await page.getByTestId("ft-pct").fill("0");
  await expect(page.getByTestId("ft-error")).toBeVisible();
  await page.getByTestId("ft-pct").fill("10");

  await page.getByTestId("ft-tab-dilution").click();
  await expect(page.getByTestId("ft-steps")).toHaveText("4 steps");

  await page.getByTestId("ft-tab-recovery").click();
  await expect(page.getByTestId("ft-viab")).toHaveText("90.0%");
  await page.getByTestId("ft-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});

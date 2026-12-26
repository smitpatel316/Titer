import { expect, test } from "./fixtures";

test("VolcanoSummaryPanel adjusts hit counts across methods and exports significant hits", async ({ page }) => {
  await page.goto("/tests/ui/multiple-testing.html");
  await expect(page.getByTestId("mt-up")).toHaveText("Up: 2", { timeout: 25_000 });
  await expect(page.getByTestId("mt-down")).toHaveText("Down: 1");

  await page.getByTestId("mt-method-bonferroni").click();
  await expect(page.getByTestId("mt-up")).toHaveText("Up: 1");
  await expect(page.getByTestId("mt-down")).toHaveText("Down: 0");

  await page.getByTestId("mt-export").click();
  await expect(page.locator("#exported")).toHaveText("G1");
});

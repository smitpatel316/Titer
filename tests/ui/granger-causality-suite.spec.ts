import { expect, test } from "./fixtures";

test("GrangerCausalityPanel detects X -> Y, validates lag, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/granger-causality-suite.html");
  await expect(page.getByTestId("gc-verdict")).toHaveText("X → Y", { timeout: 25_000 });

  await page.getByTestId("gc-lag-input").fill("9");
  await expect(page.getByTestId("gc-error")).toBeVisible();

  await page.getByTestId("gc-lag-input").fill("1");
  await page.getByTestId("gc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Direction,F-stat,df,p-value");
});

import { expect, test } from "./fixtures";

test("ClsiEp06LinearityPanel tests linearity, validates ADL, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep06-linearity.html");
  await expect(page.getByTestId("ep06-verdict")).toHaveText("Linear", { timeout: 25_000 });

  await page.getByTestId("ep06-adl").fill("0");
  await expect(page.getByTestId("ep06-error")).toBeVisible();
  await page.getByTestId("ep06-adl").fill("10");

  await page.getByTestId("ep06-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Threshold / Detail");
});

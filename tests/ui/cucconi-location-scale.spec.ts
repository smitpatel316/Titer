import { expect, test } from "./fixtures";
test("CucconiLocationScalePanel computes C & p, validates groups, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cucconi-location-scale.html");
  await expect(page.getByTestId("cuc-output")).toContainText("C=", { timeout: 25_000 });
  await page.getByTestId("cuc-input").fill("invalid");
  await expect(page.getByTestId("cuc-error")).toBeVisible();
  await page.getByTestId("cuc-input").fill("1 2 3 4 5 6\n10 11 12 13 14 15");
  await expect(page.getByTestId("cuc-output")).toContainText("p=");
  await page.getByTestId("cuc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Cucconi Test Metric,Value,Note");
});

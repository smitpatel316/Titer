import { expect, test } from "./fixtures";
test("DoseProportionalityPkDialog switches tabs, validates rows, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/dose-proportionality-pk.html");
  await expect(page.getByTestId("dpk-output")).toContainText("PROPORTIONAL", { timeout: 25_000 });
  await page.getByTestId("dpk-input").fill("-1,10\n2,20\n3,30");
  await expect(page.getByTestId("dpk-error")).toBeVisible();
  await page.getByTestId("dpk-tab-mm-saturable-cl").click();
  await expect(page.getByTestId("dpk-output")).toContainText("CL(C)=");
  await page.getByTestId("dpk-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value");
});
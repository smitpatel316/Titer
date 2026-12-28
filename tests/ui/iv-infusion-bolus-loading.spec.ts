import { expect, test } from "./fixtures";
test("IvInfusionBolusLoadingDialog switches tabs, validates rate, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/iv-infusion-bolus-loading.html");
  await expect(page.getByTestId("iv-output")).toContainText("C_ss: 20.0 mg/L", { timeout: 25_000 });
  await page.getByTestId("iv-tab-bolus-plus-infusion").click();
  await expect(page.getByTestId("iv-output")).toContainText("Bolus: 1000 mg");
  await page.getByTestId("iv-tab-post-infusion-decay").click();
  await expect(page.getByTestId("iv-output")).toContainText("AUC_0→∞:");
  await page.getByTestId("iv-tab-infusion-profile").click();
  await page.getByTestId("iv-rate").fill("-10");
  await expect(page.getByTestId("iv-error")).toBeVisible();
  await page.getByTestId("iv-rate").fill("100");
  await page.getByTestId("iv-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});
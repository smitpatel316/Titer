import { expect, test } from "./fixtures";
test("PediatricBsaDosingDialog switches tabs, validates weight, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pediatric-bsa-dosing.html");
  await expect(page.getByTestId("pbd-output")).toContainText("BSA=", { timeout: 25_000 });
  await page.getByTestId("pbd-wt").fill("-10");
  await expect(page.getByTestId("pbd-error")).toBeVisible();
  await page.getByTestId("pbd-tab-calvert-carboplatin").click();
  await expect(page.getByTestId("pbd-output")).toContainText("Carboplatin=");
  await page.getByTestId("pbd-tab-pediatric-maturation").click();
  await expect(page.getByTestId("pbd-output")).toContainText("CL_ped=");
  await page.getByTestId("pbd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});
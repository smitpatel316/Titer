import { expect, test } from "./fixtures";
test("PkBiliaryEnterohepaticDialog switches tabs, validates fractions, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pk-biliary-enterohepatic.html");
  await expect(page.getByTestId("ehr-output")).toContainText("AUC_factor=", { timeout: 25_000 });
  await page.getByTestId("ehr-fb").fill("2");
  await expect(page.getByTestId("ehr-error")).toBeVisible();
  await page.getByTestId("ehr-tab-biliary-clearance").click();
  await expect(page.getByTestId("ehr-output")).toContainText("CL_bile=2.00");
  await page.getByTestId("ehr-tab-secondary-peak-recirc").click();
  await expect(page.getByTestId("ehr-output")).toContainText("Ratio=0.25");
  await page.getByTestId("ehr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Secondary Peak Recirculation,Value");
});

import { expect, test } from "./fixtures";

test("SuraminPkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/suramin-pk-dosing.html");
  await expect(page.getByTestId("sur-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("sur-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("sur-tab-sur-renal-gate").click();
  await expect(page.getByTestId("sur-output")).toContainText("PROCEED");
  await page.getByLabel("Pre-dose urine proteinuria grade").selectOption("2plus");
  await expect(page.getByTestId("sur-output")).toContainText("HOLD");
  await page.getByTestId("sur-tab-sur-oncho-gate").click();
  await page.getByLabel("Morning serum cortisol (ug/dL)").fill("-5");
  await expect(page.getByTestId("sur-error")).toBeVisible();
});

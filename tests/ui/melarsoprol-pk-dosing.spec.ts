import { expect, test } from "./fixtures";

test("MelarsoprolPkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/melarsoprol-pk-dosing.html");
  await expect(page.getByTestId("mel-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("mel-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("mel-tab-mel-steroid-plan").click();
  await expect(page.getByTestId("mel-output")).toContainText("Days1-9=40mg");
  await page.getByTestId("mel-tab-mel-enceph-gate").click();
  await page.getByLabel("Reactive encephalopathy signs").selectOption("yes");
  await expect(page.getByTestId("mel-output")).toContainText("EMERGENCY HOLD");
  await page.getByTestId("mel-tab-mel-10d-dose").click();
  await page.getByLabel("Weight (kg)").fill("0");
  await expect(page.getByTestId("mel-error")).toBeVisible();
});

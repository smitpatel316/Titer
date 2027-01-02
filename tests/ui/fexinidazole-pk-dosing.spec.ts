import { expect, test } from "./fixtures";

test("FexinidazolePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/fexinidazole-pk-dosing.html");
  await expect(page.getByTestId("fex-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("fex-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("fex-tab-fex-qtc-csf-gate").click();
  await page.getByLabel("Baseline QTcF (ms)").fill("485");
  await expect(page.getByTestId("fex-output")).toContainText("CONTRAINDICATED");
  await page.getByTestId("fex-tab-fex-tier-dose").click();
  await page.getByLabel("Weight (kg)").fill("15");
  await expect(page.getByTestId("fex-error")).toBeVisible();
});

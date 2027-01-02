import { expect, test } from "./fixtures";

test("DiethylcarbamazinePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/diethylcarbamazine-pk-dosing.html");
  await expect(page.getByTestId("dec-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("dec-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("dec-tab-dec-loaloa-gate").click();
  await page.getByLabel("Loa loa density (mf/mL)").fill("12000");
  await expect(page.getByTestId("dec-output")).toContainText("CONTRAINDICATED");
  await page.getByTestId("dec-tab-dec-oncho-urine-gate").click();
  await page.getByLabel("Urine pH").fill("12");
  await expect(page.getByTestId("dec-error")).toBeVisible();
});

import { expect, test } from "./fixtures";

test("EflornithinePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/eflornithine-pk-dosing.html");
  await expect(page.getByTestId("efl-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("efl-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("efl-tab-efl-renal-gate").click();
  await page.getByLabel("Creatinine clearance (mL/min)").fill("40");
  await expect(page.getByTestId("efl-output")).toContainText("No label renal dose");
  await page.getByTestId("efl-tab-efl-heme-neuro-gate").click();
  await page.getByLabel("ANC (cells/uL)").fill("-10");
  await expect(page.getByTestId("efl-error")).toBeVisible();
});

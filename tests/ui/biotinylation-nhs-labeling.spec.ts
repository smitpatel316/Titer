import { expect, test } from "./fixtures";
test("BiotinylationNhsLabelingDialog switches tabs, validates mass, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/biotinylation-nhs-labeling.html");
  await expect(page.getByTestId("nhs-output")).toContainText("Vol=", { timeout: 25_000 });
  await page.getByTestId("nhs-mg").fill("-1");
  await expect(page.getByTestId("nhs-error")).toBeVisible();
  await page.getByTestId("nhs-tab-haba-biotin-dol").click();
  await expect(page.getByTestId("nhs-output")).toContainText("DOL=");
  await page.getByTestId("nhs-tab-dye-dol-a280").click();
  await expect(page.getByTestId("nhs-output")).toContainText("DyeDOL=");
  await page.getByTestId("nhs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Dye DOL (A280/Amax),Value");
});
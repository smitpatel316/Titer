import { expect, test } from "./fixtures";
test("SangerSequencingPrepDialog switches tabs, validates bp, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/sanger-sequencing-prep.html");
  await expect(page.getByTestId("sgr-output")).toContainText("DNA=400", { timeout: 25_000 });
  await page.getByTestId("sgr-bp").fill("-100");
  await expect(page.getByTestId("sgr-error")).toBeVisible();
  await page.getByTestId("sgr-tab-bigdye-dilution").click();
  await expect(page.getByTestId("sgr-output")).toContainText("BigDye=");
  await page.getByTestId("sgr-tab-sanger-tiling").click();
  await expect(page.getByTestId("sgr-output")).toContainText("Primers=4");
  await page.getByTestId("sgr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Tiling Plan,Value");
});
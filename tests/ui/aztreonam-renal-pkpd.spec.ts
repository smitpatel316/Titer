import { expect, test } from "./fixtures";
test("AztreonamRenalPkpdDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/aztreonam-renal-pkpd.html");
  await expect(page.getByTestId("azt-output")).toContainText("fT>MIC=", { timeout: 25_000 });
  await page.getByTestId("azt-crcl").fill("0");
  await expect(page.getByTestId("azt-error")).toBeVisible();
  await page.getByTestId("azt-crcl").fill("70");
  await page.getByTestId("azt-tab-aztreonam-renal-dose").click();
  await expect(page.getByTestId("azt-output")).toContainText("2 g q8h");
  await page.getByTestId("azt-tab-aztreonam-infusion-mix").click();
  await expect(page.getByTestId("azt-output")).toContainText("Rate=25.0 mL/hr");
  await page.getByTestId("azt-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Aztreonam Prep & Pump,Value");
});

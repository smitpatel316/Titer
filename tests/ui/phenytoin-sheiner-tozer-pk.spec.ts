import { expect, test } from "./fixtures";
test("PhenytoinSheinerTozerPkDialog switches tabs, validates total, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/phenytoin-sheiner-tozer-pk.html");
  await expect(page.getByTestId("pht-output")).toContainText("Corrected=20.0", { timeout: 25_000 });
  await page.getByTestId("pht-total").fill("-5");
  await expect(page.getByTestId("pht-error")).toBeVisible();
  await page.getByTestId("pht-total").fill("10");
  await page.getByTestId("pht-tab-winter-tozer-renal").click();
  await expect(page.getByTestId("pht-output")).toContainText("ESRD=33.3");
  await page.getByTestId("pht-tab-phenytoin-free-fraction").click();
  await expect(page.getByTestId("pht-output")).toContainText("Free=15.0%");
  await page.getByTestId("pht-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Phenytoin Free Fraction,Value");
});

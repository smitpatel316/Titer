import { expect, test } from "./fixtures";
test("ColistinCbaPkDosingDialog switches tabs, validates weight, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/colistin-cba-pk-dosing.html");
  await expect(page.getByTestId("col-output")).toContainText("Load=280 mg", { timeout: 25_000 });
  await page.getByTestId("col-wt").fill("0");
  await expect(page.getByTestId("col-error")).toBeVisible();
  await page.getByTestId("col-wt").fill("70");
  await page.getByTestId("col-tab-colistin-maint-crcl").click();
  await expect(page.getByTestId("col-output")).toContainText("Daily=240 mg");
  await page.getByTestId("col-tab-colistin-mu-convert").click();
  await expect(page.getByTestId("col-output")).toContainText("CBA=297 mg");
  await page.getByTestId("col-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Colistin Unit Conversion,Value");
});

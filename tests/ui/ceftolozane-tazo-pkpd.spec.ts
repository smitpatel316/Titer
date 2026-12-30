import { expect, test } from "./fixtures";
test("CeftolozaneTazoPkpdDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ceftolozane-tazo-pkpd.html");
  await expect(page.getByTestId("ctz-output")).toContainText("fT>MIC=", { timeout: 25_000 });
  await page.getByTestId("ctz-crcl").fill("0");
  await expect(page.getByTestId("ctz-error")).toBeVisible();
  await page.getByTestId("ctz-crcl").fill("70");
  await page.getByTestId("ctz-tab-ceftolo-renal-dose").click();
  await expect(page.getByTestId("ctz-output")).toContainText("3 g q8h");
  await page.getByTestId("ctz-tab-ceftolo-infusion-rate").click();
  await expect(page.getByTestId("ctz-output")).toContainText("Rate=100 mL/hr");
  await page.getByTestId("ctz-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("C/T Pump Rate,Value");
});

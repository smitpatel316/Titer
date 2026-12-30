import { expect, test } from "./fixtures";
test("AminoglycosideHartfordPkDialog switches tabs, validates CrCl, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/aminoglycoside-hartford-pk.html");
  await expect(page.getByTestId("agpk-output")).toContainText("490 mg q24h", { timeout: 25_000 });
  await page.getByTestId("agpk-crcl").fill("10");
  await expect(page.getByTestId("agpk-error")).toBeVisible();
  await page.getByTestId("agpk-tab-aminoglycoside-ke-vd").click();
  await expect(page.getByTestId("agpk-output")).toContainText("t1/2=3.00 hr");
  await page.getByTestId("agpk-tab-peak-trough-predict").click();
  await expect(page.getByTestId("agpk-output")).toContainText("Peak=");
  await page.getByTestId("agpk-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Steady-State Peak / Trough,Value");
});

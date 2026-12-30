import { expect, test } from "./fixtures";
test("ErtapenemRenalPkpdDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ertapenem-renal-pkpd.html");
  await expect(page.getByTestId("ert-output")).toContainText("fT>MIC=", { timeout: 25_000 });
  await page.getByTestId("ert-crcl").fill("0");
  await expect(page.getByTestId("ert-error")).toBeVisible();
  await page.getByTestId("ert-crcl").fill("60");
  await page.getByTestId("ert-tab-ertapenem-renal-dose").click();
  await expect(page.getByTestId("ert-output")).toContainText("1 g q24h");
  await page.getByTestId("ert-tab-ertapenem-albumin-fu").click();
  await expect(page.getByTestId("ert-output")).toContainText("fu=0.128");
  await page.getByTestId("ert-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Ertapenem Albumin-Adj fu,Value");
});

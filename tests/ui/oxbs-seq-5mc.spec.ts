import { expect, test } from "./fixtures";
test("OxbsSeq5mcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/oxbs-seq-5mc.html");
  await expect(page.getByTestId("oxbs-output")).toContainText("KRuO4=11.0 µL", { timeout: 25_000 });
  await page.getByTestId("oxbs-n").fill("0");
  await expect(page.getByTestId("oxbs-error")).toBeVisible();
  await page.getByTestId("oxbs-n").fill("10");
  await page.getByTestId("oxbs-tab-oxbs-5hmc-subtract").click();
  await expect(page.getByTestId("oxbs-output")).toContainText("5hmC=25.0%");
  await page.getByTestId("oxbs-tab-oxbs-efficiency-qc").click();
  await expect(page.getByTestId("oxbs-output")).toContainText("QC=PASS");
  await page.getByTestId("oxbs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("oxBS-seq Oxidation QC,Value");
});

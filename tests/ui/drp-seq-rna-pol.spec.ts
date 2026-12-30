import { expect, test } from "./fixtures";
test("DrpSeqRnaPolDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/drp-seq-rna-pol.html");
  await expect(page.getByTestId("drb-output")).toContainText("v=3.00 kb/m", { timeout: 25_000 });
  await page.getByTestId("drb-dist").fill("0");
  await expect(page.getByTestId("drb-error")).toBeVisible();
  await page.getByTestId("drb-dist").fill("60");
  await page.getByTestId("drb-tab-drb-treatment-mix").click();
  await expect(page.getByTestId("drb-output")).toContainText("DRB=10 µL");
  await page.getByTestId("drb-tab-drb-washout-window").click();
  await expect(page.getByTestId("drb-output")).toContainText("Wave=45 kb");
  await page.getByTestId("drb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("DRB Washout Wave,Value");
});

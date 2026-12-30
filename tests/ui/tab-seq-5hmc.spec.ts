import { expect, test } from "./fixtures";
test("TabSeq5hmcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tab-seq-5hmc.html");
  await expect(page.getByTestId("tab-output")).toContainText("BGT=11.0 µL", { timeout: 25_000 });
  await page.getByTestId("tab-n").fill("0");
  await expect(page.getByTestId("tab-error")).toBeVisible();
  await page.getByTestId("tab-n").fill("10");
  await page.getByTestId("tab-tab-tabseq-tet-ox-mix").click();
  await expect(page.getByTestId("tab-output")).toContainText("TET1=55.0 µL");
  await page.getByTestId("tab-tab-tabseq-protection-qc").click();
  await expect(page.getByTestId("tab-output")).toContainText("QC=PASS");
  await page.getByTestId("tab-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("TAB-seq 5hmC QC,Value");
});

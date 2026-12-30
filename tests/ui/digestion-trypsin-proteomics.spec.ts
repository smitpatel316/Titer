import { expect, test } from "./fixtures";
test("DigestionTrypsinProteomicsDialog switches tabs, validates mass, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/digestion-trypsin-proteomics.html");
  await expect(page.getByTestId("tryp-output")).toContainText("Trypsin=", { timeout: 25_000 });
  await page.getByTestId("tryp-ug").fill("-10");
  await expect(page.getByTestId("tryp-error")).toBeVisible();
  await page.getByTestId("tryp-tab-dtt-iaa-alkylation").click();
  await expect(page.getByTestId("tryp-output")).toContainText("DTT=");
  await page.getByTestId("tryp-tab-c18-stage-tip-load").click();
  await expect(page.getByTestId("tryp-output")).toContainText("Disks=");
  await page.getByTestId("tryp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("C18 StageTip Capacity,Value");
});

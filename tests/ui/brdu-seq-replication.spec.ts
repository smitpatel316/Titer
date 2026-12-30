import { expect, test } from "./fixtures";
test("BrduSeqReplicationDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/brdu-seq-replication.html");
  await expect(page.getByTestId("brdu-output")).toContainText("E/L=2.00", { timeout: 25_000 });
  await page.getByTestId("brdu-early").fill("0");
  await expect(page.getByTestId("brdu-error")).toBeVisible();
  await page.getByTestId("brdu-early").fill("400");
  await page.getByTestId("brdu-tab-repliseq-pulse-label").click();
  await expect(page.getByTestId("brdu-output")).toContainText("Vol=100 µL");
  await page.getByTestId("brdu-tab-repliseq-sphase-fractions").click();
  await expect(page.getByTestId("brdu-output")).toContainText("Cells=");
  await page.getByTestId("brdu-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("S-phase FACS Budget,Value");
});

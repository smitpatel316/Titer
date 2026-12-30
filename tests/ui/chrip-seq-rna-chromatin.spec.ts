import { expect, test } from "./fixtures";
test("ChripSeqRnaChromatinDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/chrip-seq-rna-chromatin.html");
  await expect(page.getByTestId("chp-output")).toContainText("Probes=20", { timeout: 25_000 });
  await page.getByTestId("chp-len").fill("5");
  await expect(page.getByTestId("chp-error")).toBeVisible();
  await page.getByTestId("chp-len").fill("2000");
  await page.getByTestId("chp-tab-chirp-even-odd-qc").click();
  await expect(page.getByTestId("chp-output")).toContainText("J=42.9%");
  await page.getByTestId("chp-tab-chirp-crosslink-mix").click();
  await expect(page.getByTestId("chp-output")).toContainText("Stock=");
  await page.getByTestId("chp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Glutaraldehyde Crosslink,Volume");
});

import { expect, test } from "./fixtures";

test("OneSeqOfftargetQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/one-seq-offtarget-qc.html");
  await expect(page.getByTestId("one-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("one-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("one-tab-one-score-qc").click();
  await expect(page.getByTestId("one-output")).toContainText("0.0500");
  await page.getByTestId("one-tab-one-library-qc").click();
  await expect(page.getByTestId("one-output")).toContainText("3.00x");
  await page.getByLabel("Detected oligo targets").fill("99999");
  await expect(page.getByTestId("one-error")).toBeVisible();
});

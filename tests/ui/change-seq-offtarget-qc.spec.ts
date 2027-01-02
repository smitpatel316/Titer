import { expect, test } from "./fixtures";

test("ChangeSeqOfftargetQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/change-seq-offtarget-qc.html");
  await expect(page.getByTestId("chg-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("chg-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("chg-tab-chg-cleavage-qc").click();
  await expect(page.getByTestId("chg-output")).toContainText("85.00%");
  await page.getByTestId("chg-tab-chg-junction-qc").click();
  await expect(page.getByTestId("chg-output")).toContainText("75.0%");
  await page.getByLabel("Unique cleavage reads").fill("999999");
  await expect(page.getByTestId("chg-error")).toBeVisible();
});

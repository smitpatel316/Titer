import { expect, test } from "./fixtures";

test("EndSeqDsbQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/end-seq-dsb-qc.html");
  await expect(page.getByTestId("end-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("end-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("end-tab-end-resection-qc").click();
  await expect(page.getByTestId("end-output")).toContainText("30.0x");
  await page.getByTestId("end-tab-end-strand-qc").click();
  await expect(page.getByTestId("end-output")).toContainText("PASS");
  await page.getByLabel("Max asymmetry (pp)").fill("0");
  await expect(page.getByTestId("end-error")).toBeVisible();
});

import { expect, test } from "./fixtures";

test("TagSeqOfftargetQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tag-seq-offtarget-qc.html");
  await expect(page.getByTestId("tag-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("tag-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("tag-tab-tag-spec-qc").click();
  await expect(page.getByTestId("tag-output")).toContainText("93.33%");
  await page.getByTestId("tag-tab-tag-strand-qc").click();
  await expect(page.getByTestId("tag-output")).toContainText("PASS");
  await page.getByLabel("Max deviation from 50% (pp)").fill("-1");
  await expect(page.getByTestId("tag-error")).toBeVisible();
});

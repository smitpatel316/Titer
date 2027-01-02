import { expect, test } from "./fixtures";

test("RhampseqEditQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/rhampseq-edit-qc.html");
  await expect(page.getByTestId("rhamp-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("rhamp-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("rhamp-tab-rhamp-edit-qc").click();
  await expect(page.getByTestId("rhamp-output")).toContainText("2.05%");
  await page.getByTestId("rhamp-tab-rhamp-uniformity-qc").click();
  await expect(page.getByTestId("rhamp-output")).toContainText("94.0%");
  await page.getByLabel("Targets at least 0.2x median").fill("150");
  await expect(page.getByTestId("rhamp-error")).toBeVisible();
});

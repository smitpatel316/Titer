import { expect, test } from "./fixtures";

test("T7e1MismatchQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/t7e1-mismatch-qc.html");
  await expect(page.getByTestId("t7e1-output")).toContainText("20.00%", { timeout: 25_000 });
  await page.getByTestId("t7e1-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("t7e1-tab-t7e1-digest-mix").click();
  await expect(page.getByTestId("t7e1-output")).toContainText("66.0U");
  await page.getByTestId("t7e1-tab-t7e1-wt-qc").click();
  await page.getByLabel("Cut position (bp)").fill("595");
  await expect(page.getByTestId("t7e1-error")).toBeVisible();
});

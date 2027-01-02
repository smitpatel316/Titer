import { expect, test } from "./fixtures";

test("ThreeCQpcrLoopQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/three-c-qpcr-loop-qc.html");
  await expect(page.getByTestId("c3-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("c3-output")).toContainText("PASS");
  await page.getByTestId("c3-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("c3-tab-3c-bac-norm").click();
  await expect(page.getByTestId("c3-output")).toContainText("NormFreq=");
  await page.getByTestId("c3-tab-3c-loop-fold").click();
  await expect(page.getByTestId("c3-output")).toContainText("PASS");
  await page.getByLabel("Peak crosslinking freq").fill("-1");
  await expect(page.getByTestId("c3-error")).toBeVisible();
});

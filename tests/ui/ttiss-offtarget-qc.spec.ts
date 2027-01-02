import { expect, test } from "./fixtures";

test("TtissOfftargetQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ttiss-offtarget-qc.html");
  await expect(page.getByTestId("ttiss-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("ttiss-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("ttiss-tab-ttiss-guide-spec").click();
  await expect(page.getByTestId("ttiss-output")).toContainText("90.00%");
  await page.getByTestId("ttiss-tab-ttiss-balance-qc").click();
  await expect(page.getByTestId("ttiss-output")).toContainText("5.00x");
  await page.getByLabel("Detected guides in pool").fill("50");
  await expect(page.getByTestId("ttiss-error")).toBeVisible();
});

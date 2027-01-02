import { expect, test } from "./fixtures";

test("TschuprowTContingencyPanel computes T, V, C*, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tschuprow-t-contingency.html");
  await expect(page.getByTestId("tschuprow-t-contingency-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("ttc-output")).toContainText("T=");
  await page.getByTestId("ttc-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Contingency table counts").fill("0 0\n10 20");
  await expect(page.getByTestId("ttc-error")).toBeVisible();
});

import { expect, test } from "./fixtures";

test("TheilUUncertaintyPanel computes U(Y|X) and U(X|Y), validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/theil-u-uncertainty.html");
  await expect(page.getByTestId("theil-u-uncertainty-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("tu-output")).toContainText("U(Y|X)=");
  await page.getByTestId("tu-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Contingency count matrix").fill("0 0\n10 20");
  await expect(page.getByTestId("tu-error")).toBeVisible();
});

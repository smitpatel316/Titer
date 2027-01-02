import { expect, test } from "./fixtures";

test("FreemanThetaOrdinalPanel computes theta, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/freeman-theta-ordinal.html");
  await expect(page.getByTestId("freeman-theta-ordinal-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("fto-output")).toContainText("theta=");
  await page.getByTestId("fto-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Nominal by ordinal count matrix").fill("0 0\n10 20");
  await expect(page.getByTestId("fto-error")).toBeVisible();
});

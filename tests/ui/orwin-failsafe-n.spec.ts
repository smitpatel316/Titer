import { expect, test } from "./fixtures";

test("OrwinFailsafeNPanel computes Orwin N_fs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/orwin-failsafe-n.html");
  await expect(page.getByTestId("orwin-failsafe-n-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("ofn-output")).toContainText("N_fs=");
  await page.getByTestId("ofn-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Orwin fail-safe N parameters").fill("18 0.55 0 0");
  await expect(page.getByTestId("ofn-error")).toBeVisible();
});

import { expect, test } from "./fixtures";

test("KelleyTrueScorePanel computes regressed true score, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/kelley-true-score.html");
  await expect(page.getByTestId("kelley-true-score-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("kts-output")).toContainText("T_hat=");
  await page.getByTestId("kts-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Observed score mean SD reliability").fill("118 100 15 1.5");
  await expect(page.getByTestId("kts-error")).toBeVisible();
});

import { expect, test } from "./fixtures";

test("FBetaPrecisionRecallPanel computes F_beta/F1/PPV/TPR, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/f-beta-precision-recall.html");
  await expect(page.getByTestId("fb-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("fb-output")).toContainText("F_2.0=");
  await page.getByTestId("fb-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Beta weight").fill("0");
  await expect(page.getByTestId("fb-error")).toBeVisible();
});

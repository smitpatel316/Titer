import { expect, test } from "./fixtures";

test("LordBinomialSemPanel computes conditional SEM, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/lord-binomial-sem.html");
  await expect(page.getByTestId("lord-binomial-sem-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("lbs-output")).toContainText("SEM(X)=");
  await page.getByTestId("lbs-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Raw score and item count").fill("60 50");
  await expect(page.getByTestId("lbs-error")).toBeVisible();
});

import { expect, test } from "./fixtures";

test("CongerMultiKappaPanel computes Conger & Fleiss kappa, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/conger-multi-kappa.html");
  await expect(page.getByTestId("conger-multi-kappa-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("cmk-output")).toContainText("k_Conger=");
  await page.getByTestId("cmk-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Subject by rater rating matrix").fill("A A\nA A");
  await expect(page.getByTestId("cmk-error")).toBeVisible();
});

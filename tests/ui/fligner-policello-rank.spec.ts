import { expect, test } from "./fixtures";
test("FlignerPolicelloRankPanel computes U_FP & p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/fligner-policello-rank.html");
  await expect(page.getByTestId("fp-output")).toContainText("U_FP=", { timeout: 25_000 });
  await page.getByTestId("fp-input").fill("1 2 3\n4 5 6");
  await expect(page.getByTestId("fp-error")).toBeVisible();
  await page.getByTestId("fp-input").fill("1 2 3 4 6 7\n5 8 9 10 11 12");
  await expect(page.getByTestId("fp-output")).toContainText("p=");
  await page.getByTestId("fp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Fligner-Policello Metric,Value,Note");
});

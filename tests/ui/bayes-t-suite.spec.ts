import { expect, test } from "./fixtures";

test("BayesTPanel computes JZS BF10, evidence grade, and switches prior scale", async ({ page }) => {
  await page.goto("/tests/ui/bayes-t-suite.html");
  await expect(page.getByTestId("bt-grade")).toHaveText("Extreme H1", { timeout: 25_000 });
  await expect(page.getByTestId("bt-post")).toHaveText("100.0%");

  await page.getByTestId("bt-prior").selectOption("1");
  await expect(page.getByTestId("bt-grade")).toHaveText("Extreme H1");
});

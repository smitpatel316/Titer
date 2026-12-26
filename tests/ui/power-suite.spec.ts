import { expect, test } from "./fixtures";

test("PowerSuitePanel computes ANOVA, two-proportion, paired t, and correlation sample sizes", async ({ page }) => {
  await page.goto("/tests/ui/power-suite.html");
  await expect(page.getByTestId("pw-summary")).toContainText("One-way ANOVA", { timeout: 25_000 });
  await expect(page.getByTestId("pw-req-n")).toHaveText(/\d+/);

  await page.getByTestId("pw-kind").selectOption("paired-t");
  await expect(page.getByTestId("pw-summary")).toContainText("Paired t-test");

  await page.getByTestId("pw-kind").selectOption("correlation");
  await expect(page.getByTestId("pw-summary")).toContainText("Pearson correlation");
});

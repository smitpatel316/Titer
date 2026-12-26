import { expect, test } from "./fixtures";

test("DiagnosticAccuracyPanel updates Bayes PPV on prevalence change and rejects negative counts", async ({ page }) => {
  await page.goto("/tests/ui/diagnostic-accuracy.html");
  await expect(page.getByTestId("dx-sens")).toHaveText("85.0%", { timeout: 25_000 });
  await expect(page.getByTestId("dx-spec")).toHaveText("90.0%");
  await expect(page.getByTestId("dx-youden")).toHaveText("0.750");
  await expect(page.getByTestId("dx-ppv-adj")).toHaveText("89.5%");

  await page.getByTestId("dx-prevalence").fill("5");
  await expect(page.getByTestId("dx-ppv-adj")).toHaveText("30.9%");

  await page.getByTestId("dx-tp").fill("-5");
  await expect(page.getByTestId("dx-error")).toContainText("non-negative integers");
});

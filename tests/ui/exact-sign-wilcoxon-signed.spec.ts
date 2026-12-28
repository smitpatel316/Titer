import { expect, test } from "./fixtures";
test("ExactSignWilcoxonSignedPanel computes W/HL, validates zero diffs, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/exact-sign-wilcoxon-signed.html");
  await expect(page.getByTestId("wilcox-output")).toContainText("W:", { timeout: 25_000 });
  await page.getByTestId("wilcox-input").fill("5,5\n6,6\n7,7");
  await expect(page.getByTestId("wilcox-error")).toBeVisible();
  await page.getByTestId("wilcox-input").fill("10,13\n12,15\n9,14\n11,12\n14,19");
  await page.getByTestId("wilcox-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});
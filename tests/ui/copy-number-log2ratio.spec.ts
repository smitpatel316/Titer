import { expect, test } from "./fixtures";
test("CopyNumberLog2Panel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/copy-number-log2ratio.html");
  await expect(page.getByTestId("cnlog2-output")).toContainText('weighted log2=', { timeout: 25_000 });
  await page.getByTestId("cnlog2-input").fill('1.4,abc');
  await expect(page.getByTestId("cnlog2-error")).toBeVisible();
  await page.getByTestId("cnlog2-input").fill('1.4,500\n0.05,2000\n-1.2,300');
  await page.getByTestId("cnlog2-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Copy-number log2 ratio segments,Value');
});

import { expect, test } from "./fixtures";
test("A260PurityPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/a260-purity-ratios.html");
  await expect(page.getByTestId("a260purity-output")).toContainText('A260/A280=', { timeout: 25_000 });
  await page.getByTestId("a260purity-input").fill('0.9,abc,0.45');
  await expect(page.getByTestId("a260purity-error")).toBeVisible();
  await page.getByTestId("a260purity-input").fill('0.9,0.5,0.45');
  await page.getByTestId("a260purity-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('A260 purity ratios,Value');
});

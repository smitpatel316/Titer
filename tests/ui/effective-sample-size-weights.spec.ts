import { expect, test } from "./fixtures";
test("EffectiveSampleSizePanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/effective-sample-size-weights.html");
  await expect(page.getByTestId("essw-output")).toContainText('ESS=', { timeout: 25_000 });
  await page.getByTestId("essw-input").fill('3\nabc');
  await expect(page.getByTestId("essw-error")).toBeVisible();
  await page.getByTestId("essw-input").fill('3\n1\n1\n1');
  await page.getByTestId("essw-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Effective sample size (weights),Value');
});

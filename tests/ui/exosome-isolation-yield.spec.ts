import { expect, test } from "./fixtures";
test("ExosomeIsolationYieldDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/exosome-isolation-yield.html");
  await expect(page.getByTestId("exosome-output")).toContainText('particles/mL', { timeout: 25_000 });
  await page.getByTestId("exosome-input-0").fill('-1');
  await expect(page.getByTestId("exosome-error")).toBeVisible();
  await page.getByTestId("exosome-input-0").fill("1000000000");
  await page.getByTestId("exosome-tab-recovery").click();
  await expect(page.getByTestId("exosome-output")).toContainText('Recovery=');
  await page.getByTestId("exosome-tab-purity").click();
  await expect(page.getByTestId("exosome-output")).toContainText('particles/ug');
  await page.getByTestId("exosome-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Exosome purity ratio,Value');
});

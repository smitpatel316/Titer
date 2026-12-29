import { expect, test } from "./fixtures";
test("LiverFibrosisDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/liver-fibrosis-scores.html");
  await expect(page.getByTestId("fibrosis-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("fibrosis-input-0").fill('-1');
  await expect(page.getByTestId("fibrosis-error")).toBeVisible();
  await page.getByTestId("fibrosis-input-0").fill("1.2");
  await page.getByTestId("fibrosis-tab-apri").click();
  await expect(page.getByTestId("fibrosis-output")).toContainText('Band:');
  await page.getByTestId("fibrosis-tab-nfs").click();
  await expect(page.getByTestId("fibrosis-output")).toContainText('Band:');
  await page.getByTestId("fibrosis-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('NAFLD fibrosis score band,Value');
});

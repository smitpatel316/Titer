import { expect, test } from "./fixtures";
test("QsofaSirsDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/qsofa-sirs-sepsis.html");
  await expect(page.getByTestId("sepsisbands-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("sepsisbands-input-0").fill('4');
  await expect(page.getByTestId("sepsisbands-error")).toBeVisible();
  await page.getByTestId("sepsisbands-input-0").fill("2");
  await page.getByTestId("sepsisbands-tab-sirs").click();
  await expect(page.getByTestId("sepsisbands-output")).toContainText('Band:');
  await page.getByTestId("sepsisbands-tab-sofa").click();
  await expect(page.getByTestId("sepsisbands-output")).toContainText('Band:');
  await page.getByTestId("sepsisbands-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('SOFA total band,Value');
});

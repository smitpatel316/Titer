import { expect, test } from "./fixtures";
test("RumackMatthewDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/acetaminophen-rumack-matthew.html");
  await expect(page.getByTestId("rumack-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("rumack-input-0").fill('-1');
  await expect(page.getByTestId("rumack-error")).toBeVisible();
  await page.getByTestId("rumack-input-0").fill("200");
  await page.getByTestId("rumack-tab-8h").click();
  await expect(page.getByTestId("rumack-output")).toContainText('Band:');
  await page.getByTestId("rumack-tab-12h").click();
  await expect(page.getByTestId("rumack-output")).toContainText('Band:');
  await page.getByTestId("rumack-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Rumack-Matthew at 12 h,Value');
});

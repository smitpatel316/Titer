import { expect, test } from "./fixtures";
test("PhqGadDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/phq9-gad7-severity.html");
  await expect(page.getByTestId("phqgad-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("phqgad-input-0").fill('28');
  await expect(page.getByTestId("phqgad-error")).toBeVisible();
  await page.getByTestId("phqgad-input-0").fill("12");
  await page.getByTestId("phqgad-tab-gad7").click();
  await expect(page.getByTestId("phqgad-output")).toContainText('Band:');
  await page.getByTestId("phqgad-tab-phq2").click();
  await expect(page.getByTestId("phqgad-output")).toContainText('Band:');
  await page.getByTestId("phqgad-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('PHQ-2 screen,Value');
});

import { expect, test } from "./fixtures";
test("GlucoseLactatePanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/glucose-lactate-flux.html");
  await expect(page.getByTestId("gluclactate-output")).toContainText('yield=', { timeout: 25_000 });
  await page.getByTestId("gluclactate-input").fill('abc,8');
  await expect(page.getByTestId("gluclactate-error")).toBeVisible();
  await page.getByTestId("gluclactate-input").fill('5,8');
  await page.getByTestId("gluclactate-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Glucose-lactate flux,Value');
});

import { expect, test } from "./fixtures";
test("PhotostabilityDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/photostability-ich-q1b.html");
  await expect(page.getByTestId("photoq1b-output")).toContainText('of target', { timeout: 25_000 });
  await page.getByTestId("photoq1b-input-0").fill('-1');
  await expect(page.getByTestId("photoq1b-error")).toBeVisible();
  await page.getByTestId("photoq1b-input-0").fill("600000");
  await page.getByTestId("photoq1b-tab-uv").click();
  await expect(page.getByTestId("photoq1b-output")).toContainText('of target');
  await page.getByTestId("photoq1b-tab-time").click();
  await expect(page.getByTestId("photoq1b-output")).toContainText('hours');
  await page.getByTestId("photoq1b-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Time to Q1B visible exposure,Value');
});

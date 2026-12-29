import { expect, test } from "./fixtures";
test("DagostinoPearsonPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/dagostino-pearson-omnibus.html");
  await expect(page.getByTestId("dagostino-output")).toContainText('K2=', { timeout: 25_000 });
  await page.getByTestId("dagostino-input").fill('0.1,abc');
  await expect(page.getByTestId("dagostino-error")).toBeVisible();
  await page.getByTestId("dagostino-input").fill('-2 -1.5 -1 -0.5 -0.25 0 0.25 0.5 1 1.5 2 -1.8 -0.8 0.8 1.8 -0.3 0.3 -1.2 1.2 0.1');
  await page.getByTestId("dagostino-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("D'Agostino-Pearson omnibus,Value");
});

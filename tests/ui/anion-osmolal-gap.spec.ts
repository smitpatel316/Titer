import { expect, test } from "./fixtures";
test("AnionOsmolalGapDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/anion-osmolal-gap.html");
  await expect(page.getByTestId("aniongap-output")).toContainText('AG=', { timeout: 25_000 });
  await page.getByTestId("aniongap-input-0").fill('0');
  await expect(page.getByTestId("aniongap-error")).toBeVisible();
  await page.getByTestId("aniongap-input-0").fill("140");
  await page.getByTestId("aniongap-tab-calculated-osmolality").click();
  await expect(page.getByTestId("aniongap-output")).toContainText('Calc osm=');
  await page.getByTestId("aniongap-tab-osmolal-gap").click();
  await expect(page.getByTestId("aniongap-output")).toContainText('Gap=');
  await page.getByTestId("aniongap-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Osmolal gap,Value');
});

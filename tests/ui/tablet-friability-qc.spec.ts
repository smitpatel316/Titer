import { expect, test } from "./fixtures";
test("TabletFriabilityDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tablet-friability-qc.html");
  await expect(page.getByTestId("friab-output")).toContainText('Loss=', { timeout: 25_000 });
  await page.getByTestId("friab-input-0").fill('-1');
  await expect(page.getByTestId("friab-error")).toBeVisible();
  await page.getByTestId("friab-input-0").fill("6.45");
  await page.getByTestId("friab-tab-tensile-strength").click();
  await expect(page.getByTestId("friab-output")).toContainText('Tensile=');
  await page.getByTestId("friab-tab-weight-deviation").click();
  await expect(page.getByTestId("friab-output")).toContainText('Deviation=');
  await page.getByTestId("friab-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Tablet weight deviation,Value');
});

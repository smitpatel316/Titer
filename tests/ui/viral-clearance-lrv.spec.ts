import { expect, test } from "./fixtures";
test("ViralClearanceLrvDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/viral-clearance-lrv.html");
  await expect(page.getByTestId("virallrv-output")).toContainText('LRV=', { timeout: 25_000 });
  await page.getByTestId("virallrv-input-0").fill('abc');
  await expect(page.getByTestId("virallrv-error")).toBeVisible();
  await page.getByTestId("virallrv-input-0").fill("2");
  await page.getByTestId("virallrv-tab-max-post").click();
  await expect(page.getByTestId("virallrv-output")).toContainText('Max post=');
  await page.getByTestId("virallrv-tab-spike").click();
  await expect(page.getByTestId("virallrv-output")).toContainText('log10/mL');
  await page.getByTestId("virallrv-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Viral clearance spike dilution,Value');
});

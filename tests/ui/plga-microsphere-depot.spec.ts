import { expect, test } from "./fixtures";
test("PlgaMicrosphereDepotDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/plga-microsphere-depot.html");
  await expect(page.getByTestId("plga-output")).toContainText('EE=', { timeout: 25_000 });
  await page.getByTestId("plga-input-0").fill('0');
  await expect(page.getByTestId("plga-error")).toBeVisible();
  await page.getByTestId("plga-input-0").fill("8");
  await page.getByTestId("plga-tab-higuchi-release").click();
  await expect(page.getByTestId("plga-output")).toContainText('Released=');
  await page.getByTestId("plga-tab-depot-dose").click();
  await expect(page.getByTestId("plga-output")).toContainText('Microspheres=');
  await page.getByTestId("plga-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('PLGA depot dose,Value');
});

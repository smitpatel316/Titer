import { expect, test } from "./fixtures";
test("CleanroomIsoDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cleanroom-iso-class.html");
  await expect(page.getByTestId("cleanroom-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("cleanroom-input-0").fill('-1');
  await expect(page.getByTestId("cleanroom-error")).toBeVisible();
  await page.getByTestId("cleanroom-input-0").fill("3520");
  await page.getByTestId("cleanroom-tab-iso5").click();
  await expect(page.getByTestId("cleanroom-output")).toContainText('Band:');
  await page.getByTestId("cleanroom-tab-gmp").click();
  await expect(page.getByTestId("cleanroom-output")).toContainText('Grade:');
  await page.getByTestId("cleanroom-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('EU GMP grade (viable count),Value');
});

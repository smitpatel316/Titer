import { expect, test } from "./fixtures";
test("SupercoilPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/plasmid-supercoil-fraction.html");
  await expect(page.getByTestId("supercoil-output")).toContainText('supercoiled=', { timeout: 25_000 });
  await page.getByTestId("supercoil-input").fill('80,abc,5');
  await expect(page.getByTestId("supercoil-error")).toBeVisible();
  await page.getByTestId("supercoil-input").fill('80,15,5');
  await page.getByTestId("supercoil-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Plasmid supercoil fraction,Value');
});

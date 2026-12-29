import { expect, test } from "./fixtures";
test("SeahorseOcrPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/seahorse-ocr-bioenergetics.html");
  await expect(page.getByTestId("seahorse-output")).toContainText('basal=', { timeout: 25_000 });
  await page.getByTestId("seahorse-input").fill('100\nabc\n180\n10');
  await expect(page.getByTestId("seahorse-error")).toBeVisible();
  await page.getByTestId("seahorse-input").fill('100\n40\n180\n10');
  await page.getByTestId("seahorse-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Seahorse OCR bioenergetics,Value');
});

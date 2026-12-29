import { expect, test } from "./fixtures";
test("CliffDeltaPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cliff-delta-vargha.html");
  await expect(page.getByTestId("cliff-output")).toContainText('delta=', { timeout: 25_000 });
  await page.getByTestId("cliff-input").fill('5,abc\n1,2');
  await expect(page.getByTestId("cliff-error")).toBeVisible();
  await page.getByTestId("cliff-input").fill('5,6,7\n1,2,3');
  await page.getByTestId("cliff-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Cliff's delta / Vargha-Delaney A,Value");
});

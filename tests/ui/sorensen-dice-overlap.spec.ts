import { expect, test } from "./fixtures";
test("SorensenDiceOverlapPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/sorensen-dice-overlap.html");
  await expect(page.getByTestId("sd-output")).toContainText("Q=0.500", { timeout: 25_000 });
  await page.getByTestId("sd-input").fill("0 0\n1 2");
  await expect(page.getByTestId("sd-error")).toBeVisible();
  await page.getByTestId("sd-input").fill("10 20 0 10\n10 10 20 0");
  await expect(page.getByTestId("sd-output")).toContainText("B=0.667");
  await page.getByTestId("sd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Sorensen-Dice Metric,Value,Notes");
});

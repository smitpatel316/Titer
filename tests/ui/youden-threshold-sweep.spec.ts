import { expect, test } from "./fixtures";

test("YoudenThresholdPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/youden-threshold-sweep.html");
  await expect(page.getByTestId("yd-j")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("yd-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("yd-pos-input").fill("1, 2");
  await expect(page.getByTestId("yd-error")).toBeVisible();
});

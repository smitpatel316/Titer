import { expect, test } from "./fixtures";

test("RidgeTraceVifPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ridge-trace-vif.html");
  await expect(page.getByTestId("ridge-max-vif")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("ridge-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("ridge-y-input").fill("1, 2");
  await expect(page.getByTestId("ridge-error")).toBeVisible();
});

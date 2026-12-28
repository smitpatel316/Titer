import { expect, test } from "./fixtures";

test("BlandAltmanPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bland-altman-proportional.html");
  await expect(page.getByTestId("ba-bias")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("ba-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("ba-pairs-input").fill("1, 2");
  await expect(page.getByTestId("ba-error")).toBeVisible();
});

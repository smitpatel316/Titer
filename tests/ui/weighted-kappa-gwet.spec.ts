import { expect, test } from "./fixtures";

test("WeightedKappaGwetPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/weighted-kappa-gwet.html");
  await expect(page.getByTestId("wkg-kappa")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("wkg-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("wkg-table-input").fill("1, x\n2, 3");
  await expect(page.getByTestId("wkg-error")).toBeVisible();
});

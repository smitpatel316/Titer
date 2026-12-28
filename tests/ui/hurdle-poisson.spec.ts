import { expect, test } from "./fixtures";

test("HurdlePoissonPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/hurdle-poisson.html");
  await expect(page.getByTestId("hurdle-pi0")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("hurdle-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("hurdle-counts-input").fill("0, 0, 0, 0, 0");
  await expect(page.getByTestId("hurdle-error")).toBeVisible();
});

import { expect, test } from "./fixtures";

test("ViabilityIc50Dialog computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/viability-ic50-calc.html");
  await expect(page.getByTestId("viab-ic50")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("viab-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("viab-points").fill("1, x");
  await expect(page.getByTestId("viab-error")).toBeVisible();
});

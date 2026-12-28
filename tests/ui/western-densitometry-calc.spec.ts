import { expect, test } from "./fixtures";

test("WesternDensitometryDialog computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/western-densitometry-calc.html");
  await expect(page.getByTestId("dens-fold-treat-a")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("dens-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("dens-bg").fill("2000");
  await expect(page.getByTestId("dens-error")).toBeVisible();
});

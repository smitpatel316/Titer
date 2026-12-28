import { expect, test } from "./fixtures";

test("Elisa4plBackcalcDialog computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/elisa-4pl-backcalc-calc.html");
  await expect(page.getByTestId("elisa4pl-first")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("elisa4pl-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("elisa4pl-ec50").fill("0");
  await expect(page.getByTestId("elisa4pl-error")).toBeVisible();
});

import { expect, test } from "./fixtures";

test("QpcrEfficiencyDialog computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/qpcr-efficiency-calc.html");
  await expect(page.getByTestId("qpcr-eff")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("qpcr-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("qpcr-standards").fill("1, x");
  await expect(page.getByTestId("qpcr-error")).toBeVisible();
});

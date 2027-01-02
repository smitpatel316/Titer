import { expect, test } from "./fixtures";

test("CohenWChiEffectPanel computes w and lambda, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cohen-w-chi-effect.html");
  await expect(page.getByTestId("cohen-w-chi-effect-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("cw-output")).toContainText("w=");
  await page.getByTestId("cw-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Sample size N").fill("0");
  await expect(page.getByTestId("cw-error")).toBeVisible();
});

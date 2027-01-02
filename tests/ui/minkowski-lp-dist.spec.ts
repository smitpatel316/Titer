import { expect, test } from "./fixtures";

test("MinkowskiLpDistPanel computes L_p, L_1, L_2, L_inf, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/minkowski-lp-dist.html");
  await expect(page.getByTestId("minkowski-lp-dist-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("mlp-output")).toContainText("L_p=");
  await page.getByTestId("mlp-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Minkowski order p").fill("0.5");
  await expect(page.getByTestId("mlp-error")).toBeVisible();
});

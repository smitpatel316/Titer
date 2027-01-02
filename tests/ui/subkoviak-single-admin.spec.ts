import { expect, test } from "./fixtures";

test("SubkoviakSingleAdminPanel computes p_0 and kappa_S, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/subkoviak-single-admin.html");
  await expect(page.getByTestId("subkoviak-single-admin-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("ssa-output")).toContainText("kappa_S=");
  await page.getByTestId("ssa-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Mastery cut score").fill("99");
  await expect(page.getByTestId("ssa-error")).toBeVisible();
});

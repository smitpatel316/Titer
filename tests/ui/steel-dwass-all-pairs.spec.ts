import { expect, test } from "./fixtures";
test("SteelDwassAllPairsPanel computes all-pairs Holm p, validates groups, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/steel-dwass-all-pairs.html");
  await expect(page.getByTestId("sdw-output")).toContainText("Pairs=3", { timeout: 25_000 });
  await page.getByTestId("sdw-input").fill("1 2 3\n4 5 6");
  await expect(page.getByTestId("sdw-error")).toBeVisible();
  await page.getByTestId("sdw-input").fill("1 2 3 4 5\n6 7 8 9 10\n20 21 22 23 24");
  await expect(page.getByTestId("sdw-output")).toContainText("min p_adj=");
  await page.getByTestId("sdw-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Pair (i vs j),Z / q Statistic,p_raw / p_adj (Holm)");
});

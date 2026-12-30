import { expect, test } from "./fixtures";
test("KendallTauAExactPanel computes tau-a/z/p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/kendall-tau-a-exact.html");
  await expect(page.getByTestId("kta-output")).toContainText("τa=1.00", { timeout: 25_000 });
  await page.getByTestId("kta-input").fill("1 2\n2 4");
  await expect(page.getByTestId("kta-error")).toBeVisible();
  await page.getByTestId("kta-input").fill("1 2\n2 4\n3 5\n4 7\n5 9\n6 11\n7 13\n8 15");
  await expect(page.getByTestId("kta-output")).toContainText("z=3.46");
  await page.getByTestId("kta-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Kendall τ-a Metric,Value,Note");
});

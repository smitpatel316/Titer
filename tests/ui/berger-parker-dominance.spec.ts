import { expect, test } from "./fixtures";
test("BergerParkerDominancePanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/berger-parker-dominance.html");
  await expect(page.getByTestId("bp-output")).toContainText("d=0.500", { timeout: 25_000 });
  await page.getByTestId("bp-input").fill("0 0");
  await expect(page.getByTestId("bp-error")).toBeVisible();
  await page.getByTestId("bp-input").fill("50 20 15 10 5");
  await expect(page.getByTestId("bp-output")).toContainText("1/d=2.00");
  await page.getByTestId("bp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Berger-Parker Metric,Value,Notes");
});

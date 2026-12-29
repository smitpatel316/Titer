import { expect, test } from "./fixtures";
test("MendelianRandomizationPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mendelian-randomization-ivw.html");
  await expect(page.getByTestId("mr-output")).toContainText('IVW=', { timeout: 25_000 });
  await page.getByTestId("mr-input").fill('0.1,abc,0.02');
  await expect(page.getByTestId("mr-error")).toBeVisible();
  await page.getByTestId("mr-input").fill('0.1,0.05,0.02\n0.2,0.1,0.03\n0.3,0.15,0.04');
  await page.getByTestId("mr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Mendelian randomization (IVW / Egger / weighted median),Value');
});

import { expect, test } from "./fixtures";

test("CircularStatsPanel handles 0/360 wrap-around and emits table", async ({ page }) => {
  await page.goto("/tests/ui/circular-stats.html");
  await expect(page.getByTestId("cs-mean")).toHaveText("0.0°", { timeout: 25_000 });
  const rbar = Number(await page.getByTestId("cs-rbar").textContent());
  expect(rbar).toBeGreaterThan(0.99);

  await page.getByTestId("cs-create-table").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Notes");
});

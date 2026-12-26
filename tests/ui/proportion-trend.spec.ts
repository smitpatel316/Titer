import { expect, test } from "./fixtures";

test("ProportionTrendPanel computes proportion CIs and switches to Cochran-Armitage trend", async ({ page }) => {
  await page.goto("/tests/ui/proportion-trend.html");
  await expect(page.getByTestId("pt-phat")).toHaveText("75.0%", { timeout: 25_000 });
  await expect(page.getByTestId("pt-wilson")).toContainText("%");

  await page.getByTestId("pt-tab-trend").click();
  await expect(page.getByTestId("pt-dir")).toHaveText("increasing");
  await expect(page.getByTestId("pt-trend-p")).toHaveText("< 0.0001");
});

import { expect, test } from "./fixtures";

test("GrowthKineticsPanel computes doubling time, switches to decay half-life, and rejects 0 count", async ({ page }) => {
  await page.goto("/tests/ui/growth-kinetics.html");
  await expect(page.getByTestId("gk-time-metric")).toHaveText("24.00", { timeout: 25_000 });
  await expect(page.getByTestId("gk-direction")).toHaveText("Exponential Growth");

  await page.getByTestId("gk-input").fill("0, 100\n12, 50\n24, 25\n36, 12.5");
  await expect(page.getByTestId("gk-direction")).toHaveText("Exponential Decay");
  await expect(page.getByTestId("gk-time-metric")).toHaveText("12.00");

  await page.getByTestId("gk-input").fill("0, 0\n12, 50\n24, 100");
  await expect(page.getByTestId("gk-error")).toContainText("strictly positive");
});

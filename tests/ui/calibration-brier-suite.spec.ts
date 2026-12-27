import { expect, test } from "./fixtures";

const BAD_CSV = [
  "y, p",
  "0, 0.95", "0, 0.92", "0, 0.90", "0, 0.85", "0, 0.82",
  "0, 0.78", "1, 0.75", "0, 0.70", "0, 0.65", "0, 0.58",
  "1, 0.50", "1, 0.42", "1, 0.35", "0, 0.28", "1, 0.22",
  "1, 0.18", "1, 0.14", "1, 0.10", "1, 0.07", "1, 0.04",
].join("\n");

test("CalibrationBrierPanel distinguishes well-calibrated vs miscalibrated models and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/calibration-brier-suite.html");
  await expect(page.getByTestId("cal-status")).toHaveText("Well-calibrated", { timeout: 25_000 });
  const bss = Number(await page.getByTestId("cal-bss").textContent());
  expect(bss).toBeGreaterThan(0.2);

  await page.getByTestId("cal-data-input").fill(BAD_CSV);
  await expect(page.getByTestId("cal-status")).toHaveText("Miscalibrated");

  await page.getByTestId("cal-bins-input").fill("");
  await expect(page.getByTestId("cal-error")).toBeVisible();

  await page.getByTestId("cal-bins-input").fill("5");
  await page.getByTestId("cal-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});

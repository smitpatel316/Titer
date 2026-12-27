import { expect, test } from "./fixtures";

const LINEAR_CSV = [
  "X, Y",
  "1, 7.15",
  "2, 8.85",
  "3, 11.10",
  "4, 12.90",
  "5, 15.12",
  "6, 16.88",
  "7, 19.14",
  "8, 20.86",
  "9, 23.10",
  "10, 24.90",
  "11, 27.12",
  "12, 28.88",
].join("\n");

test("SegmentedRegressionPanel finds breakpoint, switches to linear, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/segmented-regression.html");
  await expect(page.getByTestId("seg-model")).toHaveText("Segmented", { timeout: 25_000 });
  const bp = Number(await page.getByTestId("seg-breakpoint").textContent());
  expect(bp).toBeCloseTo(6.0, 0);
  const s1 = Number(await page.getByTestId("seg-slope1").textContent());
  expect(s1).toBeCloseTo(0.5, 0);
  const s2 = Number(await page.getByTestId("seg-slope2").textContent());
  expect(s2).toBeCloseTo(3.5, 0);

  await page.getByTestId("seg-data-input").fill(LINEAR_CSV);
  await expect(page.getByTestId("seg-model")).toHaveText("Linear");

  await page.getByTestId("seg-data-input").fill("");
  await expect(page.getByTestId("seg-error")).toBeVisible();

  await page.getByTestId("seg-data-input").fill(LINEAR_CSV);
  await page.getByTestId("seg-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Estimate,Notes");
});

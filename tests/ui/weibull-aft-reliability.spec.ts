import { expect, test } from "./fixtures";

test("WeibullAftPanel estimates shape/scale/B10, validates errors, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/weibull-aft-reliability.html");
  const k = Number((await page.getByTestId("wb-shape").textContent({ timeout: 25_000 })) ?? "0");
  expect(k).toBeGreaterThan(1.8);
  await expect(page.getByTestId("wb-regime")).toHaveText("Wear-Out (Increasing)");

  await page.getByTestId("wb-data-input").fill("-5, 1\n10, 1\n20, 1\n30, 1\n40, 1");
  await expect(page.getByTestId("wb-error")).toBeVisible();

  await page
    .getByTestId("wb-data-input")
    .fill("18, 1\n24, 1\n27, 1\n31, 1\n33, 0\n36, 1\n40, 1\n45, 1");
  await page.getByTestId("wb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,Notes");
});

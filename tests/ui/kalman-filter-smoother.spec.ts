import { expect, test } from "./fixtures";

test("KalmanFilterPanel smooths series, verifies variance reduction, validates Q/R, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/kalman-filter-smoother.html");
  const pSmooth = Number((await page.getByTestId("kf-psmooth").textContent({ timeout: 25_000 })) ?? "99");
  const pFilt = Number((await page.getByTestId("kf-pfilt").textContent()) ?? "0");
  expect(pSmooth).toBeLessThan(pFilt);

  await page.getByTestId("kf-q").fill("0");
  await expect(page.getByTestId("kf-error")).toBeVisible();

  await page.getByTestId("kf-q").fill("0.25");
  await page.getByTestId("kf-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("t,Observed,Filtered,Smoothed,SD Smooth");
});

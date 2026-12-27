import { expect, test } from "./fixtures";

test("SeasonalTrendPanel decomposes additive/multiplicative series, validates errors, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/seasonal-trend-decomposition.html");
  const fs = Number((await page.getByTestId("std-fs").textContent({ timeout: 25_000 })) ?? "0");
  expect(fs).toBeGreaterThan(0.95);

  await page.getByTestId("std-period-input").fill("1");
  await expect(page.getByTestId("std-error")).toBeVisible();

  await page.getByTestId("std-period-input").fill("4");
  await page.getByTestId("std-mode-select").selectOption("multiplicative");
  await expect(page.getByTestId("std-fs")).toBeVisible();

  await page.getByTestId("std-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Index,Observed,Trend,Seasonal,Residual");
});

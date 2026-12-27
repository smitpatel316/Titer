import { expect, test } from "./fixtures";

test("OrderedTrendPanel edits JT and Page L tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ordered-trend-suite.html");
  const zPos = Number(await page.getByTestId("ot-z").textContent({ timeout: 25_000 }));
  expect(zPos).toBeGreaterThan(3);

  await page
    .getByTestId("ot-jt-input")
    .fill("High: 6.1, 6.5, 5.9, 6.4, 6.2\nMid: 4.5, 4.9, 4.2, 4.7, 4.6\nLow: 2.1, 2.4, 2.0, 2.5, 2.2");
  const zNeg = Number(await page.getByTestId("ot-z").textContent());
  expect(zNeg).toBeLessThan(-3);

  await page.getByTestId("ot-tab-page").click();
  const zPage = Number(await page.getByTestId("ot-z").textContent());
  expect(zPage).toBeGreaterThan(3);

  await page.getByTestId("ot-page-input").fill("5, 5, 5\n5, 5, 5\n5, 5, 5");
  await expect(page.getByTestId("ot-z")).toHaveText("0.000");

  await page.getByTestId("ot-page-input").fill("");
  await expect(page.getByTestId("ot-error")).toBeVisible();

  await page.getByTestId("ot-page-input").fill("1, 2, 3\n4, 5, 6\n7, 8, 9");
  await page.getByTestId("ot-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});

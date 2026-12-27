import { expect, test } from "./fixtures";

test("DelongRocComparePanel compares paired AUCs, validates labels, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/delong-roc-compare.html");
  const aucA = Number((await page.getByTestId("dl-auca").textContent({ timeout: 25_000 })) ?? "0");
  expect(aucA).toBeGreaterThan(0.9);

  await page.getByTestId("dl-data-input").fill("2, 0.5, 0.6");
  await expect(page.getByTestId("dl-error")).toBeVisible();

  await page
    .getByTestId("dl-data-input")
    .fill("0,0.1,0.5\n0,0.2,0.4\n0,0.3,0.6\n0,0.15,0.55\n1,0.9,0.5\n1,0.8,0.4\n1,0.85,0.6\n1,0.75,0.45");
  await page.getByTestId("dl-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,Notes");
});

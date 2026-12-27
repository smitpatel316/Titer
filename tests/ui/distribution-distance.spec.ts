import { expect, test } from "./fixtures";

test("DistributionDistancePanel updates AD, CvM, and W1 live and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/distribution-distance.html");
  const w1 = Number(await page.getByTestId("dd-w1").textContent({ timeout: 25_000 }));
  expect(w1).toBeGreaterThan(5);
  const p = Number(await page.getByTestId("dd-ad-p").textContent());
  expect(p).toBeLessThan(0.05);

  await page.getByTestId("dd-b-input").fill("10.1, 10.8, 11.4, 12.0, 12.6, 13.2");
  await expect(page.getByTestId("dd-w1")).toHaveText("0.000");
  await expect(page.getByTestId("dd-cvm")).toHaveText("0.0000");

  await page.getByTestId("dd-b-input").fill("");
  await expect(page.getByTestId("dd-error")).toBeVisible();

  await page.getByTestId("dd-b-input").fill("10.1, 10.8, 11.4, 12.0, 12.6, 13.2");
  await page.getByTestId("dd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});

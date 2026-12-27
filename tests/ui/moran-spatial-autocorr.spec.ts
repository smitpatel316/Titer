import { expect, test } from "./fixtures";

test("MoranSpatialPanel detects spatial clustering, validates coordinates, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/moran-spatial-autocorr.html");
  await expect(page.getByTestId("moran-pattern")).toHaveText("Clustered", { timeout: 25_000 });

  await page.getByTestId("moran-power").fill("0");
  await expect(page.getByTestId("moran-error")).toBeVisible();

  await page.getByTestId("moran-power").fill("2");
  await page.getByTestId("moran-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});

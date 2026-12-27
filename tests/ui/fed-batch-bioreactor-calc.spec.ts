import { expect, test } from "./fixtures";

test("FedBatchBioreactorDialog computes exp feed, IVCD/qP, osmolality, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/fed-batch-bioreactor-calc.html");
  await expect(page.getByTestId("fb-f0")).toHaveText("10.0 mL/h", { timeout: 25_000 });

  await page.getByTestId("fb-x0").fill("0");
  await expect(page.getByTestId("fb-error")).toBeVisible();
  await page.getByTestId("fb-x0").fill("2");

  await page.getByTestId("fb-tab-qp").click();
  await expect(page.getByTestId("fb-ivcd")).toHaveText("77.5");

  await page.getByTestId("fb-tab-osm").click();
  await expect(page.getByTestId("fb-osm")).toContainText("416.7 mOsm/kg");
  await page.getByTestId("fb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});

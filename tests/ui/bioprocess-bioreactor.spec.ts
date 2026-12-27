import { expect, test } from "./fixtures";

test("BioprocessBioreactorDialog edits all 3 tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bioprocess-bioreactor.html");
  await expect(page.getByTestId("bio-td")).toHaveText("24.00 h", { timeout: 25_000 });
  await expect(page.getByTestId("bio-doublings")).toHaveText("3.00");

  await page.getByTestId("bio-vcd1-input").fill("2.0");
  await expect(page.getByTestId("bio-doublings")).toHaveText("2.00");
  await expect(page.getByTestId("bio-td")).toHaveText("36.00 h");

  await page.getByTestId("bio-tab-qp").click();
  await expect(page.getByTestId("bio-qp")).toHaveText("20.00 pcd");
  await expect(page.getByTestId("bio-harvest")).toHaveText("2.400 g");

  await page.getByTestId("bio-titer-input").fill("2400");
  await expect(page.getByTestId("bio-qp")).toHaveText("40.00 pcd");

  await page.getByTestId("bio-tab-otr").click();
  await expect(page.getByTestId("bio-otr")).toHaveText("3.15 mmol/L/h");
  await expect(page.getByTestId("bio-status")).toHaveText("Sufficient");

  await page.getByTestId("bio-kla-input").fill("10");
  await expect(page.getByTestId("bio-status")).toHaveText("Oxygen-Limited");

  await page.getByTestId("bio-kla-input").fill("");
  await expect(page.getByTestId("bio-error")).toBeVisible();

  await page.getByTestId("bio-kla-input").fill("25");
  await page.getByTestId("bio-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Notes");
});

import { expect, test } from "./fixtures";

test("ViralVectorTiterDialog computes AAV, lentivirus MOI, dosing, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/viral-vector-titer.html");
  await expect(page.getByTestId("vv-aav-titer")).toContainText("4.00e+11 vg/mL", {
    timeout: 25_000,
  });

  await page.getByTestId("vv-genome-select").selectOption("scAAV");
  await expect(page.getByTestId("vv-aav-titer")).toContainText("2.00e+11 vg/mL");

  await page.getByTestId("vv-tab-lenti").click();
  await page.getByTestId("vv-pct-input").fill("100");
  await expect(page.getByTestId("vv-error")).toBeVisible();
  await page.getByTestId("vv-pct-input").fill("25");
  await expect(page.getByTestId("vv-lenti-poisson")).toBeVisible();

  await page.getByTestId("vv-tab-dose").click();
  await expect(page.getByTestId("vv-dose-vol")).toHaveText("25.0 µL");
  await page.getByTestId("vv-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});

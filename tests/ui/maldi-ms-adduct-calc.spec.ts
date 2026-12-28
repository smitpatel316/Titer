import { expect, test } from "./fixtures";

test("MaldiMsAdductDialog computes charge ladder, adducts, ppm error, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/maldi-ms-adduct-calc.html");
  await expect(page.getByTestId("ms-z1")).toHaveText("1001.0073", { timeout: 25_000 });

  await page.getByTestId("ms-mass").fill("0");
  await expect(page.getByTestId("ms-error")).toBeVisible();
  await page.getByTestId("ms-mass").fill("1000.0");

  await page.getByTestId("ms-tab-adducts").click();
  await expect(page.getByTestId("ms-mna")).toHaveText("1022.9892");

  await page.getByTestId("ms-tab-ppm").click();
  await expect(page.getByTestId("ms-ppm")).toHaveText("+5.00 ppm");
  await expect(page.getByTestId("ms-tier")).toHaveText("High-Res Pass (≤5 ppm)");
  await page.getByTestId("ms-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Status");
});

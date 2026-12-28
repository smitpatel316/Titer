import { expect, test } from "./fixtures";

test("EnzymeTurnoverKcatDialog computes kcat, specific activity, Morrison Ki, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/enzyme-turnover-kcat-calc.html");
  await expect(page.getByTestId("kcat-val")).toHaveText("10.00 s⁻¹", { timeout: 25_000 });

  await page.getByTestId("kcat-e").fill("0");
  await expect(page.getByTestId("kcat-error")).toBeVisible();
  await page.getByTestId("kcat-e").fill("10");

  await page.getByTestId("kcat-tab-specact").click();
  await expect(page.getByTestId("kcat-sa-val")).toHaveText("60.00 s⁻¹");

  await page.getByTestId("kcat-tab-morrison").click();
  await expect(page.getByTestId("kcat-kimor")).toHaveText("45.00 nM") // (100-10)/(1+10/10), sweep184 Morrison correction;
  await expect(page.getByTestId("kcat-tight")).toHaveText("Tight-binding");
  await page.getByTestId("kcat-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});

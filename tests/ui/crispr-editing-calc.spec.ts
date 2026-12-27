import { expect, test } from "./fixtures";

test("CrisprEditingDialog computes outcomes, RNP, clonal screening, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/crispr-editing-calc.html");
  await expect(page.getByTestId("cr-hom-ko")).toHaveText("36.0%", { timeout: 25_000 });
  await expect(page.getByTestId("cr-hom-hdr")).toHaveText("4.0%");

  await page.getByTestId("cr-hdr-input").fill("60");
  await expect(page.getByTestId("cr-error")).toBeVisible();
  await page.getByTestId("cr-hdr-input").fill("20");

  await page.getByTestId("cr-tab-rnp").click();
  await expect(page.getByTestId("cr-cas9-vol")).toHaveText("1.00 / 4.00 µL");

  await page.getByTestId("cr-tab-screening").click();
  await expect(page.getByTestId("cr-clones")).toHaveText("29");
  await page.getByTestId("cr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});

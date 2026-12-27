import { expect, test } from "./fixtures";

test("MassSpecPeptideDialog edits all 3 tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mass-spec-peptide.html");
  await expect(page.getByTestId("ms-mono")).toHaveText("1045.5345 Da", { timeout: 25_000 });

  await page.getByTestId("ms-seq-input").fill("GG");
  await expect(page.getByTestId("ms-mono")).toHaveText("132.0535 Da");

  await page.getByTestId("ms-tab-deconv").click();
  await expect(page.getByTestId("ms-charge")).toHaveText("+10");
  await expect(page.getByTestId("ms-mass")).toHaveText("10000.0 Da");

  await page.getByTestId("ms-tab-ppm").click();
  await expect(page.getByTestId("ms-ppm")).toHaveText("+4.00 ppm");
  await expect(page.getByTestId("ms-status")).toHaveText("Pass");

  await page.getByTestId("ms-obs").fill("500.0060");
  await expect(page.getByTestId("ms-status")).toHaveText("Fail");

  await page.getByTestId("ms-obs").fill("");
  await expect(page.getByTestId("ms-error")).toBeVisible();

  await page.getByTestId("ms-obs").fill("500.0020");
  await page.getByTestId("ms-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Status");
});

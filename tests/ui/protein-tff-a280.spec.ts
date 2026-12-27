import { expect, test } from "./fixtures";

test("ProteinTffA280Dialog edits all 3 tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/protein-tff-a280.html");
  await expect(page.getByTestId("tff-clear")).toHaveText("99.33%", { timeout: 25_000 });
  await expect(page.getByTestId("tff-buf")).toHaveText("250.0 mL");

  await page.getByTestId("tff-tab-uf").click();
  await expect(page.getByTestId("tff-vcf")).toHaveText("10.00×");
  await expect(page.getByTestId("tff-yield")).toHaveText("89.13%");
  await expect(page.getByTestId("tff-cf")).toHaveText("8.91 mg/mL");

  await page.getByTestId("tff-tab-a280").click();
  await expect(page.getByTestId("tff-eps")).toHaveText("70400 M⁻¹cm⁻¹");
  await expect(page.getByTestId("tff-conc")).toHaveText("1.000 mg/mL");

  await page.getByTestId("tff-a280-input").fill("2.0");
  await expect(page.getByTestId("tff-conc")).toHaveText("2.000 mg/mL");

  await page.getByTestId("tff-a280-input").fill("");
  await expect(page.getByTestId("tff-error")).toBeVisible();

  await page.getByTestId("tff-a280-input").fill("1.0");
  await page.getByTestId("tff-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Notes");
});

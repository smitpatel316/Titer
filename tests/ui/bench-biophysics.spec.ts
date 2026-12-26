import { expect, test } from "./fixtures";

test("BenchBiophysicsDialog converts RCF, checks NanoDrop purity, computes Beer-Lambert, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/bench-biophysics.html");
  await expect(page.getByTestId("cent-rcf")).toHaveText("9503 ×g", { timeout: 25_000 });

  await page.getByTestId("bio-tab-nanodrop").click();
  await expect(page.getByTestId("uv-conc")).toHaveText("50.0");
  await expect(page.getByTestId("uv-grade")).toHaveText("pure");
  await page.getByTestId("bio-create-table").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value");

  await page.getByTestId("bio-tab-beer").click();
  await expect(page.getByTestId("bl-um")).toHaveText("17.11");
});

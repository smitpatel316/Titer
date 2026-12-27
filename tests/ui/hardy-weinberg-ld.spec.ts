import { expect, test } from "./fixtures";

test("HardyWeinbergPanel computes exact HWE, LD r², and SNP association", async ({ page }) => {
  await page.goto("/tests/ui/hardy-weinberg-ld.html");
  await expect(page.getByTestId("hw-pexact")).toHaveText("1.0000", { timeout: 25_000 });
  await expect(page.getByTestId("hw-maf")).toHaveText("0.500");

  await page.getByTestId("hw-tab-ld").click();
  await expect(page.getByTestId("hw-r2")).toHaveText("0.360");

  await page.getByTestId("hw-create-table").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");

  await page.getByTestId("hw-tab-assoc").click();
  await expect(page.getByTestId("hw-trend-p")).toBeVisible();
});

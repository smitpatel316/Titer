import { expect, test } from "./fixtures";
test("LongReadN50NanoporeDialog switches tabs, validates lengths, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/long-read-n50-nanopore.html");
  await expect(page.getByTestId("lr-output")).toContainText("N50=8000 bp", { timeout: 25_000 });
  await page.getByTestId("lr-lengths").fill("");
  await expect(page.getByTestId("lr-error")).toBeVisible();
  await page.getByTestId("lr-lengths").fill("1000 2000 5000 8000 12000");
  await page.getByTestId("lr-tab-longread-coverage").click();
  await expect(page.getByTestId("lr-output")).toContainText("Cov=30.0×");
  await page.getByTestId("lr-tab-longread-library-pool").click();
  await expect(page.getByTestId("lr-output")).toContainText("M=1.89 nM");
  await page.getByTestId("lr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Long-Read Library Pool,Value");
});

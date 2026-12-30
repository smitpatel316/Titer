import { expect, test } from "./fixtures";
test("RiboseqCodonPeriodicityDialog switches tabs, validates frame, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/riboseq-codon-periodicity.html");
  await expect(page.getByTestId("ribo-output")).toContainText("F0=72.0%", { timeout: 25_000 });
  await page.getByTestId("ribo-f0").fill("-1");
  await expect(page.getByTestId("ribo-error")).toBeVisible();
  await page.getByTestId("ribo-f0").fill("720");
  await page.getByTestId("ribo-tab-riboseq-psite-coverage").click();
  await expect(page.getByTestId("ribo-output")).toContainText("RPK=4000");
  await page.getByTestId("ribo-tab-riboseq-te-ratio").click();
  await expect(page.getByTestId("ribo-output")).toContainText("TE=4.00");
  await page.getByTestId("ribo-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Translation Efficiency,Value");
});

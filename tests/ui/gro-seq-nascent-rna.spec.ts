import { expect, test } from "./fixtures";
test("GroSeqNascentRnaDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/gro-seq-nascent-rna.html");
  await expect(page.getByTestId("gro-output")).toContainText("PI=4.50", { timeout: 25_000 });
  await page.getByTestId("gro-prom").fill("-1");
  await expect(page.getByTestId("gro-error")).toBeVisible();
  await page.getByTestId("gro-prom").fill("18");
  await page.getByTestId("gro-tab-gro-runon-rxn").click();
  await expect(page.getByTestId("gro-output")).toContainText("NRO=440");
  await page.getByTestId("gro-tab-gro-antisense-ratio").click();
  await expect(page.getByTestId("gro-output")).toContainText("S/AS=4.00");
  await page.getByTestId("gro-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("GRO-seq Divergence Metric,Value");
});

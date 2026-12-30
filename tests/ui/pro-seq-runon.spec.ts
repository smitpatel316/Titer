import { expect, test } from "./fixtures";
test("ProSeqRunonDialog switches tabs, validates reactions, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pro-seq-runon.html");
  await expect(page.getByTestId("pro-output")).toContainText("NRO=330", { timeout: 25_000 });
  await page.getByTestId("pro-rxn").fill("0");
  await expect(page.getByTestId("pro-error")).toBeVisible();
  await page.getByTestId("pro-rxn").fill("6");
  await page.getByTestId("pro-tab-proseq-spikein-norm").click();
  await expect(page.getByTestId("pro-output")).toContainText("Scale=1.25");
  await page.getByTestId("pro-tab-proseq-pause-escape").click();
  await expect(page.getByTestId("pro-output")).toContainText("log2FC=-1.00");
  await page.getByTestId("pro-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("PRO-seq Pause Escape,Value");
});

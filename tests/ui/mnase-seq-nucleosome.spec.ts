import { expect, test } from "./fixtures";
test("MnaseSeqNucleosomeDialog switches tabs, validates reads, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mnase-seq-nucleosome.html");
  await expect(page.getByTestId("mn-output")).toContainText("Mono=75.0%", { timeout: 25_000 });
  await page.getByTestId("mn-mono").fill("999999");
  await expect(page.getByTestId("mn-error")).toBeVisible();
  await page.getByTestId("mn-mono").fill("7500");
  await page.getByTestId("mn-tab-mnase-nrl-spacing").click();
  await expect(page.getByTestId("mn-output")).toContainText("NRL=190.0 bp");
  await page.getByTestId("mn-tab-mnase-enzyme-titration").click();
  await expect(page.getByTestId("mn-output")).toContainText("Vol=5.00 µL");
  await page.getByTestId("mn-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("MNase Enzyme Titration,Value");
});

import { expect, test } from "./fixtures";
test("CrisprPrimePegRnaDialog switches tabs, validates PBS length, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/crispr-prime-peg-rna.html");
  await expect(page.getByTestId("peg-output")).toContainText("Tm=39.0 °C", { timeout: 25_000 });
  await page.getByTestId("peg-pbs").fill("3");
  await expect(page.getByTestId("peg-error")).toBeVisible();
  await page.getByTestId("peg-pbs").fill("13");
  await page.getByTestId("peg-tab-pe3-nick-distance").click();
  await expect(page.getByTestId("peg-output")).toContainText("Dist=60 bp");
  await page.getByTestId("peg-tab-prime-plasmid-ratio").click();
  await expect(page.getByTestId("peg-output")).toContainText("Total=1083 ng");
  await page.getByTestId("peg-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Prime Editing Plasmid Mix,Value");
});

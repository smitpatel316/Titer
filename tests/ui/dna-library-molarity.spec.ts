import { expect, test } from "./fixtures";
test("DnaLibraryMolarityPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/dna-library-molarity.html");
  await expect(page.getByTestId("libmol-output")).toContainText('mean=', { timeout: 25_000 });
  await page.getByTestId("libmol-input").fill('10,abc\n5,250');
  await expect(page.getByTestId("libmol-error")).toBeVisible();
  await page.getByTestId("libmol-input").fill('10,500\n5,250');
  await page.getByTestId("libmol-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('DNA library molarity,Value');
});

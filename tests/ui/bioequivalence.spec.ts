import { expect, test } from "./fixtures";

test("BioequivalencePanel passes FDA 80-125%, fails NTI 90-111.11%, and rejects non-positive values", async ({ page }) => {
  await page.goto("/tests/ui/bioequivalence.html");
  await expect(page.getByTestId("be-badge")).toHaveText("Bioequivalent (Pass)", { timeout: 25_000 });

  await page.getByTestId("be-preset-nti").click();
  await expect(page.getByTestId("be-badge")).toHaveText("Not Bioequivalent (Fail)");

  await page.getByTestId("be-test-values").fill("100, 0, 102");
  await expect(page.getByTestId("be-error")).toContainText("strictly positive");
});

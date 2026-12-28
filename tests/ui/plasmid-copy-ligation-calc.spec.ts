import { expect, test } from "./fixtures";

test("PlasmidCopyLigationDialog computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/plasmid-copy-ligation-calc.html");
  await expect(page.getByTestId("plasmid-copies")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("plasmid-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("plasmid-ng").fill("0");
  await expect(page.getByTestId("plasmid-error")).toBeVisible();
});

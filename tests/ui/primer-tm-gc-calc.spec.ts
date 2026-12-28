import { expect, test } from "./fixtures";

test("PrimerTmGcDialog computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/primer-tm-gc-calc.html");
  await expect(page.getByTestId("primer-tm")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("primer-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("primer-seq").fill("ACGTXACGTACGT");
  await expect(page.getByTestId("primer-error")).toBeVisible();
});

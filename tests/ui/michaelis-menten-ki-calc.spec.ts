import { expect, test } from "./fixtures";

test("MichaelisMentenKiDialog computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/michaelis-menten-ki-calc.html");
  await expect(page.getByTestId("mmki-velocity")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("mmki-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("mmki-km").fill("0");
  await expect(page.getByTestId("mmki-error")).toBeVisible();
});

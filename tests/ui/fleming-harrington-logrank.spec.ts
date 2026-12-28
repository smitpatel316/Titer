import { expect, test } from "./fixtures";
test("FlemingHarringtonLogrankPanel computes suite & MaxCombo, validates rows, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/fleming-harrington-logrank.html");
  await expect(page.getByTestId("fh-output")).toContainText("MaxCombo=", { timeout: 25_000 });
  await page.getByTestId("fh-input").fill("2,1,NaN\n4,1,Ctrl\n6,1,Ctrl\n8,1,Ctrl");
  await expect(page.getByTestId("fh-error")).toBeVisible();
  await page.getByTestId("fh-input").fill("2,1,Ctrl\n4,1,Ctrl\n5,1,IO\n9,0,IO");
  await page.getByTestId("fh-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Test,O − E (weighted),Z,Two-sided p");
});
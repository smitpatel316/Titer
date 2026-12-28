import { expect, test } from "./fixtures";
test("HarmanBartlettKmoPanel computes KMO/Bartlett, validates matrix, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/harman-bartlett-kmo.html");
  await expect(page.getByTestId("kmo-output")).toContainText("KMO=", { timeout: 25_000 });
  await page.getByTestId("kmo-input").fill("1,2\n3,4");
  await expect(page.getByTestId("kmo-error")).toBeVisible();
  await page.getByTestId("kmo-input").fill("X1,X2,X3\n1,2,3\n4,5,6\n7,9,10\n2,3,5\n5,8,9\n8,11,14");
  await page.getByTestId("kmo-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Diagnostic,Value,Note");
});
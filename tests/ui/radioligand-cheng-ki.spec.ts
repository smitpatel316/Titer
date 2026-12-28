import { expect, test } from "./fixtures";
test("RadioligandChengKiDialog switches tabs, validates Schild rows, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/radioligand-cheng-ki.html");
  await expect(page.getByTestId("schild-output")).toContainText("pA₂: 9.00", { timeout: 25_000 });
  await page.getByTestId("schild-tab-functional-kb").click();
  await expect(page.getByTestId("schild-output")).toContainText("pKb:");
  await page.getByTestId("schild-tab-black-leff").click();
  await expect(page.getByTestId("schild-output")).toContainText("Response:");
  await page.getByTestId("schild-tab-schild-pa2").click();
  await page.getByTestId("schild-input").fill("1e-9,0.5");
  await expect(page.getByTestId("schild-error")).toBeVisible();
  await page.getByTestId("schild-input").fill("1e-9,2\n1e-8,11");
  await page.getByTestId("schild-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value,Note");
});

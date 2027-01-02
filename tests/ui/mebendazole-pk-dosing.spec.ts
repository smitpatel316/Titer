import { expect, test } from "./fixtures";

test("MebendazolePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mebendazole-pk-dosing.html");
  await expect(page.getByTestId("mbz-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("mbz-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("mbz-tab-mbz-food-ddi-gate").click();
  await page.getByLabel("Concomitant metronidazole").selectOption("yes");
  await expect(page.getByTestId("mbz-output")).toContainText("CONTRAINDICATED");
  await page.getByTestId("mbz-tab-mbz-heme-hep-gate").click();
  await page.getByLabel("ALT multiple (x ULN)").fill("-1");
  await expect(page.getByTestId("mbz-error")).toBeVisible();
});

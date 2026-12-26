import { expect, test } from "./fixtures";

test("WesternBlotDialog normalizes fold changes, toggles background subtraction, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/western-blot.html");
  await expect(page.getByTestId("wb-row-L2")).toContainText("2.000", { timeout: 25_000 });
  await expect(page.getByTestId("wb-warnings")).toContainText("loading-control variability");

  await page.getByTestId("wb-sub-bg").uncheck();
  await expect(page.getByTestId("wb-row-L2")).toContainText("1.909");

  await page.getByTestId("wb-create-table").click();
  await expect(page.locator("#created")).toHaveText("Title,Control,Treated");
});

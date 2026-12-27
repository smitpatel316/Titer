import { expect, test } from "./fixtures";

test("WestgardSpcPanel triggers 1_3s rejection, computes Cpk, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/westgard-spc.html");
  await expect(page.getByTestId("wg-status")).toHaveText("REJECT", { timeout: 25_000 });
  await expect(page.getByTestId("wg-rules")).toContainText("1_3s");
  await expect(page.getByTestId("wg-cpk")).toHaveText("1.33");

  await page.getByTestId("wg-create-table").click();
  await expect(page.locator("#created")).toHaveText("Run,Value,Z-Score,Rules,Status");
});

import { expect, test } from "./fixtures";

test("CusumEwmaPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cusum-ewma-spc.html");
  await expect(page.getByTestId("spc-cusum-signal")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("spc-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("spc-sigma").fill("0");
  await expect(page.getByTestId("spc-error")).toBeVisible();
});

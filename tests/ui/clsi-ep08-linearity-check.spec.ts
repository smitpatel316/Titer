import { expect, test } from "./fixtures";
test("ClsiEp08LinearityCheckPanel computes dev/verdict, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep08-linearity-check.html");
  await expect(page.getByTestId("ep08-output")).toContainText("Pass", { timeout: 25_000 });
  await page.getByTestId("ep08-input").fill("bad");
  await expect(page.getByTestId("ep08-error")).toBeVisible();
  await page.getByTestId("ep08-input").fill("10 20.1\n20 40.0\n40 79.8\n80 160.2");
  await expect(page.getByTestId("ep08-output")).toContainText("Dev=");
  await page.getByTestId("ep08-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("EP08 Linearity Check,Value,Notes");
});

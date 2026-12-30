import { expect, test } from "./fixtures";
test("PkHepaticWellStirredDialog switches tabs, validates CL_int, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pk-hepatic-well-stirred.html");
  await expect(page.getByTestId("hep-output")).toContainText("CL_H=", { timeout: 25_000 });
  await page.getByTestId("hep-cl").fill("-5");
  await expect(page.getByTestId("hep-error")).toBeVisible();
  await page.getByTestId("hep-tab-parallel-tube-clh").click();
  await expect(page.getByTestId("hep-output")).toContainText("CL_H=");
  await page.getByTestId("hep-tab-first-pass-fh-fg").click();
  await expect(page.getByTestId("hep-output")).toContainText("F=");
  await page.getByTestId("hep-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Oral Bioavailability Ceiling,Value");
});

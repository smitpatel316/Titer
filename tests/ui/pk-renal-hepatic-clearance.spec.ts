import { expect, test } from "./fixtures";
test("PkRenalHepaticClearanceDialog switches tabs, validates fu, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pk-renal-hepatic-clearance.html");
  await expect(page.getByTestId("pk-cl-output")).toContainText("CL_H: 750.0", { timeout: 25_000 });
  await page.getByTestId("pk-cl-tab-oral-bioavailability").click();
  await expect(page.getByTestId("pk-cl-output")).toContainText("F: 20.0%");
  await page.getByTestId("pk-cl-tab-renal-secretion").click();
  await expect(page.getByTestId("pk-cl-output")).toContainText("Net active secretion");
  await page.getByTestId("pk-cl-tab-hepatic-well-stirred").click();
  await page.getByTestId("pk-cl-fu").fill("1.5");
  await expect(page.getByTestId("pk-cl-error")).toBeVisible();
  await page.getByTestId("pk-cl-fu").fill("0.1");
  await page.getByTestId("pk-cl-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});
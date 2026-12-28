import { expect, test } from "./fixtures";
test("BioavailabilityFlipFlopDialog switches tabs, validates ka, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bioavailability-flip-flop.html");
  await expect(page.getByTestId("ff-output")).toContainText("t_max:", { timeout: 25_000 });
  await page.getByTestId("ff-tab-flip-flop-check").click();
  await expect(page.getByTestId("ff-output")).toContainText("Flip-flop");
  await page.getByTestId("ff-tab-wagner-nelson").click();
  await expect(page.getByTestId("ff-output")).toContainText("F_abs");
  await page.getByTestId("ff-tab-bateman-tmax").click();
  await page.getByTestId("ff-ka").fill("0");
  await expect(page.getByTestId("ff-error")).toBeVisible();
  await page.getByTestId("ff-ka").fill("1.2");
  await page.getByTestId("ff-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});
import { expect, test } from "./fixtures";

test("TinidazolePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tinidazole-pk-dosing.html");
  await expect(page.getByTestId("tnz-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("tnz-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("tnz-tab-tnz-alcohol-gate").click();
  await expect(page.getByTestId("tnz-output")).toContainText("AVOID ETHANOL");
  await page.getByTestId("tnz-tab-tnz-organ-gate").click();
  await page.getByLabel("On hemodialysis").selectOption("yes");
  await expect(page.getByTestId("tnz-output")).toContainText("PostHD=1000mg");
  await page.getByLabel("Scheduled daily dose (mg)").fill("-100");
  await expect(page.getByTestId("tnz-error")).toBeVisible();
});

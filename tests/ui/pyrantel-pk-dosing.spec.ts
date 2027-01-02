import { expect, test } from "./fixtures";

test("PyrantelPkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pyrantel-pk-dosing.html");
  await expect(page.getByTestId("pyr-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("pyr-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("pyr-tab-pyr-antag-gate").click();
  await page.getByLabel("Concomitant piperazine").selectOption("yes");
  await expect(page.getByTestId("pyr-output")).toContainText("AVOID");
  await page.getByTestId("pyr-tab-pyr-household-gate").click();
  await page.getByLabel("Household members").fill("0");
  await expect(page.getByTestId("pyr-error")).toBeVisible();
});

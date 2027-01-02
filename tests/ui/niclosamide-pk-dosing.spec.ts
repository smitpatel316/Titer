import { expect, test } from "./fixtures";

test("NiclosamidePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/niclosamide-pk-dosing.html");
  await expect(page.getByTestId("nic-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("nic-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("nic-tab-nic-cyst-gate").click();
  await page.getByLabel("Suspected T. solium").selectOption("yes");
  await page.getByLabel("2h post-dose purgative planned").selectOption("no");
  await expect(page.getByTestId("nic-output")).toContainText("PURGATIVE");
  await page.getByTestId("nic-tab-nic-counsel-gate").click();
  await page.getByLabel("Patient age (years)").fill("-2");
  await expect(page.getByTestId("nic-error")).toBeVisible();
});

import { expect, test } from "./fixtures";

test("ArtemetherLumefantrinePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/artemether-lumefantrine-pk-dosing.html");
  await expect(page.getByTestId("al-output")).toContainText("24 tabs", { timeout: 25_000 });
  await page.getByTestId("al-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("al-tab-al-qtc-ddi-gate").click();
  await page.getByLabel("Strong CYP3A4 inducer").selectOption("yes");
  await expect(page.getByTestId("al-output")).toContainText("CONTRAINDICATED");
  await page.getByTestId("al-tab-al-weight-band").click();
  await page.getByLabel("Weight (kg)").fill("3");
  await expect(page.getByTestId("al-error")).toBeVisible();
});

import { expect, test } from "./fixtures";
test("FirstInHumanMabelDialog switches tabs, validates RO%, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/first-in-human-mabel.html");
  await expect(page.getByTestId("fih-output")).toContainText("MABEL=", { timeout: 25_000 });
  await page.getByTestId("fih-ro").fill("80");
  await expect(page.getByTestId("fih-error")).toBeVisible();
  await page.getByTestId("fih-tab-mrsd-safety-margin").click();
  await expect(page.getByTestId("fih-output")).toContainText("Driver=MABEL");
  await page.getByTestId("fih-tab-escalation-cohorts").click();
  await expect(page.getByTestId("fih-output")).toContainText("5 cohorts");
  await page.getByTestId("fih-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Cohort,Dose (mg),Fold vs Start");
});
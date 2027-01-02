import { expect, test } from "./fixtures";

test("StibogluconatePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/stibogluconate-pk-dosing.html");
  await expect(page.getByTestId("ssg-output")).toContainText("1300mg", { timeout: 25_000 });
  await page.getByTestId("ssg-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("ssg-tab-ssg-ecg-gate").click();
  await page.getByLabel("QTc interval (ms)").fill("515");
  await expect(page.getByTestId("ssg-output")).toContainText("HOLD");
  await page.getByTestId("ssg-tab-ssg-pancreas-gate").click();
  await page.getByLabel("Amylase multiple (x ULN)").fill("-2");
  await expect(page.getByTestId("ssg-error")).toBeVisible();
});

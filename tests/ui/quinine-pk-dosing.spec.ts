import { expect, test } from "./fixtures";

test("QuininePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/quinine-pk-dosing.html");
  await expect(page.getByTestId("qn-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("qn-output")).toContainText("Load=1300mg");
  await page.getByTestId("qn-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("qn-tab-qn-oral-uncomp").click();
  await expect(page.getByTestId("qn-output")).toContainText("648mg");
  await page.getByTestId("qn-tab-qn-safety-gate").click();
  await page.getByLabel("Blood glucose (mg/dL)").fill("50");
  await expect(page.getByTestId("qn-output")).toContainText("HYPOGLYCEMIA");
  await page.getByLabel("QTcF (ms)").fill("100");
  await expect(page.getByTestId("qn-error")).toBeVisible();
});

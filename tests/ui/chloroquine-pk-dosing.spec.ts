import { expect, test } from "./fixtures";

test("ChloroquinePkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/chloroquine-pk-dosing.html");
  await expect(page.getByTestId("cq-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("cq-output")).toContainText("1500mg base");
  await page.getByTestId("cq-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("cq-tab-cq-prophylaxis").click();
  await expect(page.getByTestId("cq-output")).toContainText("9wk");
  await page.getByTestId("cq-tab-cq-safety-gate").click();
  await page.getByLabel("Suspected CQ-resistant P. falciparum").selectOption("yes");
  await expect(page.getByTestId("cq-output")).toContainText("SWITCH TO ACT");
  await page.getByLabel("QTcF (ms)").fill("100");
  await expect(page.getByTestId("cq-error")).toBeVisible();
});

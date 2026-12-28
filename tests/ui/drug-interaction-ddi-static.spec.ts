import { expect, test } from "./fixtures";
test("DrugInteractionDdiStaticDialog switches tabs, validates Ki, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/drug-interaction-ddi-static.html");
  await expect(page.getByTestId("ddi-output")).toContainText("R₁:", { timeout: 25_000 });
  await page.getByTestId("ddi-tab-r2-tdi-mbi").click();
  await expect(page.getByTestId("ddi-output")).toContainText("R₂:");
  await page.getByTestId("ddi-tab-r3-induction").click();
  await expect(page.getByTestId("ddi-output")).toContainText("R₃:");
  await page.getByTestId("ddi-tab-r1-reversible").click();
  await page.getByTestId("ddi-ki").fill("0");
  await expect(page.getByTestId("ddi-error")).toBeVisible();
  await page.getByTestId("ddi-ki").fill("5");
  await page.getByTestId("ddi-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,ICH M12 Cutoff");
});
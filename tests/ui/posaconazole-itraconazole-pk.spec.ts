import { expect, test } from "./fixtures";
test("PosaconazoleItraconazolePkDialog switches tabs, validates trough, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/posaconazole-itraconazole-pk.html");
  await expect(page.getByTestId("azole-output")).toContainText("Therapeutic", { timeout: 25_000 });
  await page.getByTestId("azole-cmin").fill("-1");
  await expect(page.getByTestId("azole-error")).toBeVisible();
  await page.getByTestId("azole-cmin").fill("1.2");
  await page.getByTestId("azole-tab-posaconazole-dose-adj").click();
  await expect(page.getByTestId("azole-output")).toContainText("Dose=250 mg");
  await page.getByTestId("azole-tab-itraconazole-sum").click();
  await expect(page.getByTestId("azole-output")).toContainText("Sum=2.20 mg/L");
  await page.getByTestId("azole-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Itraconazole Active Moiety,Value");
});

import { expect, test } from "./fixtures";
test("MycophenolateMpaAucDialog switches tabs, validates C0, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mycophenolate-mpa-auc.html");
  await expect(page.getByTestId("mpa-output")).toContainText("AUC=41.39", { timeout: 25_000 });
  await page.getByTestId("mpa-c0").fill("-1");
  await expect(page.getByTestId("mpa-error")).toBeVisible();
  await page.getByTestId("mpa-c0").fill("2.0");
  await page.getByTestId("mpa-tab-mpa-dose-adjust").click();
  await expect(page.getByTestId("mpa-output")).toContainText("New=1875 mg");
  await page.getByTestId("mpa-tab-mpa-salt-convert").click();
  await expect(page.getByTestId("mpa-output")).toContainText("EC-MPS=720 mg");
  await page.getByTestId("mpa-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("MMF to EC-MPS Conversion,Value");
});

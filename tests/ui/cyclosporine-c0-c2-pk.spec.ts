import { expect, test } from "./fixtures";
test("CyclosporineC0C2PkDialog switches tabs, validates weight, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cyclosporine-c0-c2-pk.html");
  await expect(page.getByTestId("csa-output")).toContainText("Daily=420 mg", { timeout: 25_000 });
  await page.getByTestId("csa-wt").fill("0");
  await expect(page.getByTestId("csa-error")).toBeVisible();
  await page.getByTestId("csa-wt").fill("70");
  await page.getByTestId("csa-tab-csa-c2-absorption-adj").click();
  await expect(page.getByTestId("csa-output")).toContainText("New=500 mg");
  await page.getByTestId("csa-tab-csa-auc04-c2-proxy").click();
  await expect(page.getByTestId("csa-output")).toContainText("AUC=2490");
  await page.getByTestId("csa-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Cyclosporine AUC₀₋₄ Proxy,Value");
});

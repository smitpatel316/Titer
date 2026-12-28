import { expect, test } from "./fixtures";
test("InhalationLungDepositionDialog switches tabs, validates GSD, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/inhalation-lung-deposition.html");
  await expect(page.getByTestId("inh-output")).toContainText("FPF=", { timeout: 25_000 });
  await page.getByTestId("inh-gsd").fill("1");
  await expect(page.getByTestId("inh-error")).toBeVisible();
  await page.getByTestId("inh-tab-delivered-lung-dose").click();
  await expect(page.getByTestId("inh-output")).toContainText("FPD=");
  await page.getByTestId("inh-tab-pulmonary-systemic-ratio").click();
  await expect(page.getByTestId("inh-output")).toContainText("Kp,uu=");
  await page.getByTestId("inh-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Targeting Index,Value");
});
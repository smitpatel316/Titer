import { expect, test } from "./fixtures";
test("PkpdEffectCompartmentDialog switches tabs, validates ke0, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pkpd-effect-compartment.html");
  await expect(page.getByTestId("pkpd-output")).toContainText("t_max=", { timeout: 25_000 });
  await page.getByTestId("pkpd-ke0").fill("-1");
  await expect(page.getByTestId("pkpd-error")).toBeVisible();
  await page.getByTestId("pkpd-tab-indirect-turnover-pd").click();
  await expect(page.getByTestId("pkpd-output")).toContainText("R_ss=");
  await page.getByTestId("pkpd-tab-pkpd-driver-index").click();
  await expect(page.getByTestId("pkpd-output")).toContainText("fCmax/MIC=");
  await page.getByTestId("pkpd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("PK/PD Driver,Value");
});
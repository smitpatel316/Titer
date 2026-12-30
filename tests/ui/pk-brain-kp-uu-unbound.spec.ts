import { expect, test } from "./fixtures";
test("PkBrainKpUuUnboundDialog switches tabs, validates exposure, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pk-brain-kp-uu-unbound.html");
  await expect(page.getByTestId("cns-output")).toContainText("Kp=2.00", { timeout: 25_000 });
  await page.getByTestId("cns-brain").fill("-10");
  await expect(page.getByTestId("cns-error")).toBeVisible();
  await page.getByTestId("cns-tab-kpuu-unbound-brain").click();
  await expect(page.getByTestId("cns-output")).toContainText("Kpuu=0.50");
  await page.getByTestId("cns-tab-csf-unbound-ratio").click();
  await expect(page.getByTestId("cns-output")).toContainText("CSF/Cu=0.50");
  await page.getByTestId("cns-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CSF-to-Unbound-Plasma Ratio,Value");
});

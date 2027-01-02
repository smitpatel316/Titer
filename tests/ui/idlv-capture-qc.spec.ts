import { expect, test } from "./fixtures";

test("IdlvCaptureQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/idlv-capture-qc.html");
  await expect(page.getByTestId("idlv-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("idlv-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("idlv-tab-idlv-clis-qc").click();
  await expect(page.getByTestId("idlv-output")).toContainText("92.50%");
  await page.getByTestId("idlv-tab-idlv-lampcr-qc").click();
  await expect(page.getByTestId("idlv-output")).toContainText("25.00%");
  await page.getByLabel("Unique shear sites").fill("999999");
  await expect(page.getByTestId("idlv-error")).toBeVisible();
});

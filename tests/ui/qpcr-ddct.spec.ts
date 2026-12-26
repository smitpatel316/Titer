import { expect, test } from "./fixtures";

test("QpcrDialog computes Livak and Pfaffl fold changes, flags high Ct/SD, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/qpcr-ddct.html");
  await expect(page.getByRole("heading", { name: "qPCR ΔΔCt & Pfaffl Calculator" })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("qpcr-row-Drug1")).toContainText("2.000");
  await expect(page.getByTestId("qpcr-row-Late1")).toContainText("High Ct & SD");

  await page.getByTestId("qpcr-mode-pfaffl").click();
  await page.getByTestId("qpcr-e-target").fill("1.8");
  await expect(page.getByTestId("qpcr-row-Drug1")).toContainText("1.800");

  await page.getByTestId("qpcr-create-table").click();
  await expect(page.locator("#created")).toHaveText("Title,Control,Treated");
});

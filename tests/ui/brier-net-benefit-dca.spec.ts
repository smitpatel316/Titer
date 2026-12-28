import { expect, test } from "./fixtures";
test("BrierNetBenefitDcaPanel computes Brier/IPA/ECE, validates rows, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/brier-net-benefit-dca.html");
  await expect(page.getByTestId("brier-output")).toContainText("IPA:", { timeout: 25_000 });
  await page.getByTestId("brier-input").fill("0.2,0\n0.8,1");
  await expect(page.getByTestId("brier-error")).toBeVisible();
  await page.getByTestId("brier-input").fill("0.1,0\n0.2,0\n0.25,0\n0.3,1\n0.4,0\n0.55,1\n0.65,1\n0.7,0\n0.8,1\n0.9,1");
  await page.getByTestId("brier-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Ideal");
});

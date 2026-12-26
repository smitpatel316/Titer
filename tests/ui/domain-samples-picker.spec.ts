import { expect, test } from "./fixtures";

test("DomainSamplesPicker filters by domain and opens selected sample", async ({ page }) => {
  await page.goto("/tests/ui/domain-samples-picker.html");
  await expect(page.getByRole("heading", { name: "Inhibitor Dose-Response (IC50)" })).toBeVisible();
  await page.getByRole("button", { name: "Pharmacology" }).click();
  await expect(page.getByText("Survival & Biomarker ROC")).toHaveCount(0);
  await page.getByRole("button", { name: "Open Inhibitor Dose-Response (IC50)" }).click();
  await expect(page.locator("#opened")).toHaveText("Pharmacology IC50.hlx");
});

import { expect, test } from "./fixtures";
test("GanciclovirValganciclovirPkDialog switches tabs, validates weight, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ganciclovir-valganciclovir-pk.html");
  await expect(page.getByTestId("gan-output")).toContainText("Ind=350 mg", { timeout: 25_000 });
  await page.getByTestId("gan-wt").fill("0");
  await expect(page.getByTestId("gan-error")).toBeVisible();
  await page.getByTestId("gan-wt").fill("70");
  await page.getByTestId("gan-tab-valgan-renal-crcl").click();
  await expect(page.getByTestId("gan-output")).toContainText("450 mg q12h");
  await page.getByTestId("gan-tab-valgan-pediatric-bsa").click();
  await expect(page.getByTestId("gan-output")).toContainText("Dose=672 mg");
  await page.getByTestId("gan-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Pediatric Valganciclovir (7×BSA×CrCl),Value");
});

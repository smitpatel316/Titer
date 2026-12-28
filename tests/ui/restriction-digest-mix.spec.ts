import { expect, test } from "./fixtures";
test("RestrictionDigestMixDialog switches tabs, flags glycerol risk, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/restriction-digest-mix.html");
  await expect(page.getByTestId("rdm-output")).toContainText("H2O:", { timeout: 25_000 });
  await page.getByTestId("rdm-tab-glycerol-star-check").click();
  await page.getByTestId("rdm-enz").fill("2");
  await expect(page.getByTestId("rdm-output")).toContainText("RISK");
  await page.getByTestId("rdm-tab-fragment-pmol-ends").click();
  await expect(page.getByTestId("rdm-output")).toContainText("Insert needed:");
  await page.getByTestId("rdm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});
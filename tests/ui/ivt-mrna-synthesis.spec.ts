import { expect, test } from "./fixtures";
test("IvtMrnaSynthesisDialog switches tabs, validates volume, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ivt-mrna-synthesis.html");
  await expect(page.getByTestId("ivt-output")).toContainText("H2O=", { timeout: 25_000 });
  await page.getByTestId("ivt-vol").fill("5");
  await expect(page.getByTestId("ivt-error")).toBeVisible();
  await page.getByTestId("ivt-tab-cap-gtp-stoich").click();
  await expect(page.getByTestId("ivt-output")).toContainText("Capping≈80%");
  await page.getByTestId("ivt-tab-mrna-a260-yield").click();
  await expect(page.getByTestId("ivt-output")).toContainText("Yield=");
  await page.getByTestId("ivt-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("mRNA Yield Metric,Value");
});
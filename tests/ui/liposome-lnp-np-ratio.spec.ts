import { expect, test } from "./fixtures";
test("LiposomeLnpNpRatioDialog switches tabs, validates mass, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/liposome-lnp-np-ratio.html");
  await expect(page.getByTestId("lnp-output")).toContainText("N/P=6.00", { timeout: 25_000 });
  await page.getByTestId("lnp-mass").fill("-5");
  await expect(page.getByTestId("lnp-error")).toBeVisible();
  await page.getByTestId("lnp-tab-lipid-ethanol-mix").click();
  await expect(page.getByTestId("lnp-output")).toContainText("Ionizable=50.0 µL");
  await page.getByTestId("lnp-tab-microfluidic-frr-mix").click();
  await expect(page.getByTestId("lnp-output")).toContainText("Aq=3000 µL");
  await page.getByTestId("lnp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Microfluidic FRR Plan,Value");
});

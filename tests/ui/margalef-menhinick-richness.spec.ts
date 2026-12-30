import { expect, test } from "./fixtures";
test("MargalefMenhinickRichnessPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/margalef-menhinick-richness.html");
  await expect(page.getByTestId("mmr-output")).toContainText("Menh=0.400", { timeout: 25_000 });
  await page.getByTestId("mmr-input").fill("10 0");
  await expect(page.getByTestId("mmr-error")).toBeVisible();
  await page.getByTestId("mmr-input").fill("10 20 30 40");
  await expect(page.getByTestId("mmr-output")).toContainText("Marg=");
  await page.getByTestId("mmr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Richness Index,Value,Notes");
});

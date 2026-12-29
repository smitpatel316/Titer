import { expect, test } from "./fixtures";
test("EtaOmegaPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/eta-omega-squared.html");
  await expect(page.getByTestId("etaomega-output")).toContainText('partial eta2=', { timeout: 25_000 });
  await page.getByTestId("etaomega-input").fill('abc,2,57');
  await expect(page.getByTestId("etaomega-error")).toBeVisible();
  await page.getByTestId("etaomega-input").fill('4,2,57');
  await page.getByTestId("etaomega-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Eta / omega squared from F,Value');
});

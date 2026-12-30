import { expect, test } from "./fixtures";
test("CnsMpoBbbScoreDialog switches tabs, validates MW, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cns-mpo-bbb-score.html");
  await expect(page.getByTestId("cns-output")).toContainText("MPO=", { timeout: 25_000 });
  await page.getByTestId("cns-mw").fill("0");
  await expect(page.getByTestId("cns-error")).toBeVisible();
  await page.getByTestId("cns-tab-brain-kpuu-unbound").click();
  await expect(page.getByTestId("cns-output")).toContainText("Kp,uu=");
  await page.getByTestId("cns-tab-bbb-efflux-er-risk").click();
  await expect(page.getByTestId("cns-output")).toContainText("ER=");
  await page.getByTestId("cns-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("BBB Efflux Check,Value");
});

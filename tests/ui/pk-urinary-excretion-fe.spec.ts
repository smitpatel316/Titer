import { expect, test } from "./fixtures";
test("PkUrinaryExcretionFeDialog switches tabs, validates Ae, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pk-urinary-excretion-fe.html");
  await expect(page.getByTestId("urn-output")).toContainText("fe=0.60", { timeout: 25_000 });
  await page.getByTestId("urn-ae").fill("200");
  await expect(page.getByTestId("urn-error")).toBeVisible();
  await page.getByTestId("urn-tab-renal-clearance-ae").click();
  await expect(page.getByTestId("urn-output")).toContainText("CL_R=10.0 L/hr");
  await page.getByTestId("urn-tab-sigma-minus-ke").click();
  await expect(page.getByTestId("urn-output")).toContainText("t1/2=4.00 hr");
  await page.getByTestId("urn-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Sigma-Minus Urinary Rate,Value");
});

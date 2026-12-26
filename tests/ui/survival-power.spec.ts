import { expect, test } from "./fixtures";

test("SurvivalPowerPanel computes Schoenfeld/Freedman events, event-rate scaling, and rejects HR=1", async ({ page }) => {
  await page.goto("/tests/ui/survival-power.html");
  await expect(page.getByTestId("sp-events")).toHaveText("66", { timeout: 25_000 });

  await page.getByTestId("sp-method-freedman").click();
  await expect(page.getByTestId("sp-events")).toHaveText("71");

  await page.getByTestId("sp-method-schoenfeld").click();
  await page.getByTestId("sp-event-prob").fill("0.5");
  await expect(page.getByTestId("sp-total")).toHaveText("132");

  await page.getByTestId("sp-hr").fill("1");
  await expect(page.getByTestId("sp-error")).toContainText("!= 1");
});

import { expect, test } from "./fixtures";

test("RandomizationDialog generates balanced block schedule and exports blinded/master sheets", async ({ page }) => {
  await page.goto("/tests/ui/randomization-blinding.html");
  await expect(page.getByTestId("rnd-total")).toHaveText("24", { timeout: 25_000 });
  await expect(page.getByTestId("rnd-block")).toHaveText("4");

  await page.getByTestId("rnd-seed").fill("43");
  await page.getByTestId("rnd-export-blinded").click();
  await expect(page.locator("#created")).toHaveText("blinded:Blind ID,Stratum,Observation");

  await page.getByTestId("rnd-export-master").click();
  await expect(page.locator("#created")).toHaveText("master:Subject,Blind ID,Stratum,Block,Arm");
});

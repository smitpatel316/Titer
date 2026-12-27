import { expect, test } from "./fixtures";

test("MicrobiologyTiterDialog calculates CFU/mL, Reed-Muench TCID50, and MOI volume", async ({ page }) => {
  await page.goto("/tests/ui/microbiology-titer.html");
  await expect(page.getByTestId("mb-cfu")).toHaveText("1.90e+7", { timeout: 25_000 });
  await expect(page.getByTestId("mb-warnings")).toContainText("TFTC");

  await page.getByTestId("mb-tab-tcid").click();
  await expect(page.getByTestId("mb-tcid")).toHaveText("3.16e+4");

  await page.getByTestId("mb-tcid-input").fill((await page.getByTestId("mb-tcid-input").inputValue()) + "\n");
  await page.getByTestId("mb-create-table").click();
  await expect(page.locator("#created")).toHaveText("log10 Dil,Pos,Neg,Cum Pos,Cum Neg,% Infected");

  await page.getByTestId("mb-tab-moi").click();
  await expect(page.getByTestId("moi-vol")).toHaveText("5.00 µL");
});

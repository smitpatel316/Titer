import { expect, test } from "./fixtures";

test("EnzymeKineticsPanel prefers Michaelis-Menten, recovers Vmax/Km, and computes kcat live", async ({ page }) => {
  await page.goto("/tests/ui/enzyme-kinetics.html");
  await expect(page.getByTestId("ek-preferred")).toHaveText("Preferred: Michaelis-Menten", { timeout: 25_000 });
  await expect(page.getByTestId("ek-mm-vmax")).toHaveText("120.00");
  await expect(page.getByTestId("ek-mm-km")).toHaveText("15.00");

  await page.getByTestId("ek-enzyme-conc").fill("2");
  await expect(page.getByTestId("ek-mm-kcat")).toHaveText("60.00");
});

import { expect, test } from "./fixtures";

test("NanoparticleEncapsulationDialog computes EE/DL, Korsmeyer-Peppas & dose, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/nanoparticle-encapsulation-calc.html");
  await expect(page.getByTestId("np-ee")).toHaveText("85.0%", { timeout: 25_000 });
  await expect(page.getByTestId("np-dl")).toHaveText("10.0%");

  await page.getByTestId("np-free").fill("12");
  await expect(page.getByTestId("np-error")).toBeVisible();
  await page.getByTestId("np-free").fill("1.5");

  await page.getByTestId("np-tab-release").click();
  await expect(page.getByTestId("np-n")).toContainText("0.");

  await page.getByTestId("np-tab-dose").click();
  await expect(page.getByTestId("np-vol")).toHaveText("100 µL");
  await page.getByTestId("np-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value,Units");
});

import { expect, test } from "./fixtures";

test("PkTwoCompartmentPanel selects 2-comp vs 1-comp, scales with dose, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/pk-two-compartment.html");
  await expect(page.getByTestId("pk2-model")).toHaveText("2-Compartment", { timeout: 25_000 });
  const cl1 = Number(await page.getByTestId("pk2-cl").textContent());
  expect(cl1).toBeCloseTo(0.357, 2);

  await page.getByTestId("pk2-dose-input").fill("200");
  const cl2 = Number(await page.getByTestId("pk2-cl").textContent());
  expect(cl2).toBeCloseTo(cl1 * 2, 2);

  await page
    .getByTestId("pk2-data-input")
    .fill("0.5, 45.2419\n1, 40.9365\n2, 33.5160\n4, 22.4664\n8, 10.0948\n12, 4.5359\n16, 2.0381");
  await expect(page.getByTestId("pk2-model")).toHaveText("1-Compartment");

  await page.getByTestId("pk2-dose-input").fill("");
  await expect(page.getByTestId("pk2-error")).toBeVisible();

  await page.getByTestId("pk2-dose-input").fill("100");
  await page.getByTestId("pk2-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,2-Comp,1-Comp,Units");
});

import { expect, test } from "./fixtures";

test("GroupSequentialPanel switches spending rules, updates conditional power, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/group-sequential.html");
  const zObf = Number(await page.getByTestId("gs-first-z").textContent({ timeout: 25_000 }));
  expect(zObf).toBeGreaterThan(3.5);

  await page.getByTestId("gs-spending-select").selectOption("pocock");
  const zPoc = Number(await page.getByTestId("gs-first-z").textContent());
  expect(zPoc).toBeLessThan(zObf);

  await page.getByTestId("gs-spending-select").selectOption("haybittle-peto");
  await expect(page.getByTestId("gs-first-z")).toHaveText("3.000");

  await page.getByTestId("gs-zobs-input").fill("-0.5");
  await expect(page.getByTestId("gs-verdict")).toHaveText("Strong futility");

  await page.getByTestId("gs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText(
    "Look,Info Fraction,Cum α,Stage α,Z Boundary,Nominal p",
  );
});

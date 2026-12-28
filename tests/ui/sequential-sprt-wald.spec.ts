import { expect, test } from "./fixtures";

test("SequentialSprtWaldPanel runs binomial/normal SPRT, validates input, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/sequential-sprt-wald.html");
  await expect(page.getByTestId("sprt-decision")).toHaveText("Accept H1", { timeout: 25_000 });

  await page.getByTestId("sprt-model-normal").click();
  await expect(page.getByTestId("sprt-decision")).toHaveText("Accept H1");

  await page.getByTestId("sprt-alpha").fill("0.8");
  await expect(page.getByTestId("sprt-error")).toBeVisible();
  await page.getByTestId("sprt-alpha").fill("0.05");

  await page.getByTestId("sprt-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Step,Obs,ΔLLR,Cum LLR,Boundary");
});

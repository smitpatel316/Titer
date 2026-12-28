import { expect, test } from "./fixtures";

test("NelsonAalenHazardPanel computes H(t)/S_FH(t), validates input, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/nelson-aalen-hazard.html");
  await expect(page.getByTestId("na-output")).toContainText("5 / 8", { timeout: 25_000 });

  await page.getByTestId("na-horizon").fill("-1");
  await expect(page.getByTestId("na-error")).toBeVisible();
  await page.getByTestId("na-horizon").fill("10");

  await page.getByTestId("na-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Time,At Risk,Events,H(t),SE(H),95% CI H,S_FH(t)");
});

import { expect, test } from "./fixtures";

test("MantelMatrixPanel correlates distance matrices, validates symmetry, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/mantel-matrix-test.html");
  const r = Number((await page.getByTestId("mantel-r").textContent({ timeout: 25_000 })) ?? "0");
  expect(r).toBeGreaterThan(0.9);

  await page.getByTestId("mantel-a").fill("0, 1, 2\n1, 0, 1\n2, 1, 0");
  await expect(page.getByTestId("mantel-error")).toBeVisible();

  await page.getByTestId("mantel-a").fill(
    "0,1,2.5,4,5.5\n1,0,1.8,3.2,4.8\n2.5,1.8,0,1.6,3.1\n4,3.2,1.6,0,1.7\n5.5,4.8,3.1,1.7,0",
  );
  await page.getByTestId("mantel-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});

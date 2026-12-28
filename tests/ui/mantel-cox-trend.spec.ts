import { expect, test } from "./fixtures";

test("MantelCoxTrendPanel computes log-rank trend, validates groups, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/mantel-cox-trend.html");
  const chi = Number((await page.getByTestId("mct-chi").textContent({ timeout: 25_000 })) ?? "0");
  expect(chi).toBeGreaterThan(10);

  await page.getByTestId("mct-data-input").fill("5,1,0\n6,1,1\n7,1,0\n8,1,1\n9,1,0\n10,1,1\n11,1,0\n12,1,1\n13,1,0");
  await expect(page.getByTestId("mct-error")).toBeVisible();

  await page.getByTestId("mct-data-input").fill(
    "20,1,0\n24,1,0\n28,0,0\n10,1,1\n14,1,1\n18,1,1\n3,1,2\n5,1,2\n7,1,2",
  );
  await page.getByTestId("mct-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Group Score,n,Observed,Expected,O / E");
});

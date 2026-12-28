import { expect, test } from "./fixtures";

test("StratifiedLogRankPanel computes stratified HR & p-value, validates strata, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/stratified-logrank-suite.html");
  const hr = Number((await page.getByTestId("slr-hr").textContent({ timeout: 25_000 })) ?? "0");
  expect(hr).toBeGreaterThan(1.5);

  await page.getByTestId("slr-data-input").fill("5,1,0,A\n6,1,1,A\n7,1,0,A\n8,1,1,A\n9,1,0,A\n10,1,1,A");
  await expect(page.getByTestId("slr-error")).toBeVisible();

  await page.getByTestId("slr-data-input").fill(
    "5,1,0,A\n10,1,0,A\n5,1,1,A\n10,1,1,A\n8,1,0,B\n14,1,0,B\n8,1,1,B\n14,1,1,B",
  );
  await page.getByTestId("slr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Stratum / Overall,n,Events,O₁ − E₁,Variance");
});

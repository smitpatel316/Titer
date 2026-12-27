import { expect, test } from "./fixtures";

test("HotellingMahalanobisPanel computes T², outliers, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/hotelling-mahalanobis.html");
  await expect(page.getByTestId("hm-outliers")).toHaveText("0", { timeout: 25_000 });
  const t2 = Number(await page.getByTestId("hm-t2").textContent());
  expect(t2).toBeGreaterThan(50);

  await page.getByTestId("hm-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Feature,Mean A,Mean B,Diff (A-B),Pooled SD,Cohen's d,LDA Weight (unit-normalized)",
  );
});

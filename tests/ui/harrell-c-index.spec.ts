import { expect, test } from "./fixtures";

test("HarrellCIndexPanel computes C-index/Dxy/CI, validates errors, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/harrell-c-index.html");
  const c = Number((await page.getByTestId("hci-c").textContent({ timeout: 25_000 })) ?? "0");
  expect(c).toBeGreaterThan(0.75);

  await page.getByTestId("hci-data-input").fill("1, 1, 2\n2, 0, 1");
  await expect(page.getByTestId("hci-error")).toBeVisible();

  await page
    .getByTestId("hci-data-input")
    .fill("4,1,2.8\n7,1,2.2\n12,1,1.5\n18,1,0.7\n25,0,-0.2");
  await page.getByTestId("hci-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,Notes");
});

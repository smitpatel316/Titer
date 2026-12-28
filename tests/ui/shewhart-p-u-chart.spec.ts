import { expect, test } from "./fixtures";

test("ShewhartPUChartPanel switches p/u, flags OOC, validates input, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/shewhart-p-u-chart.html");
  await expect(page.getByTestId("shewhart-ooc")).toHaveText("1", { timeout: 25_000 });

  await page.getByTestId("shewhart-type-u").click();
  await expect(page.getByTestId("shewhart-center")).toBeVisible();

  await page.getByTestId("shewhart-input").fill("S1,bad,100\nS2,5,100");
  await expect(page.getByTestId("shewhart-error")).toBeVisible();

  await page.getByTestId("shewhart-input").fill("Subgroup,count,n\nS1,4,100\nS2,6,120\nS3,5,100");
  await page.getByTestId("shewhart-insert-btn").click();
  await expect(page.locator("#created")).toHaveText(
    "Subgroup,Count,n,u,LCL,UCL,z,Laney LCL,Laney UCL,Flag",
  );
});

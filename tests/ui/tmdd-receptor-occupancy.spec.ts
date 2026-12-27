import { expect, test } from "./fixtures";

test("TmddReceptorOccupancyDialog computes RO, TMDD CL, dose projection, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/tmdd-receptor-occupancy.html");
  const ro = Number(((await page.getByTestId("tmdd-ro").textContent({ timeout: 25_000 })) ?? "").replace("%", ""));
  const lang = Number(((await page.getByTestId("tmdd-langmuir").textContent()) ?? "").replace("%", ""));
  expect(ro).toBeLessThan(lang);

  await page.getByTestId("tmdd-kd-nm").fill("0");
  await expect(page.getByTestId("tmdd-error")).toBeVisible();
  await page.getByTestId("tmdd-kd-nm").fill("1");

  await page.getByTestId("tmdd-tab-clearance").click();
  await expect(page.getByTestId("tmdd-cl-tot")).toContainText("6.00");

  await page.getByTestId("tmdd-tab-dose").click();
  await expect(page.getByTestId("tmdd-ctrough")).toHaveText("9.00 nM");
  await page.getByTestId("tmdd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});

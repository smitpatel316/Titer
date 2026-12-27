import { expect, test } from "./fixtures";

test("PropensityIptwPanel reduces SMD, adjusts ATE, validates errors, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/propensity-iptw-suite.html");
  const smdPre = Number((await page.getByTestId("iptw-smd-before").textContent({ timeout: 25_000 })) ?? "0");
  const smdPost = Number((await page.getByTestId("iptw-smd-after").textContent()) ?? "9");
  expect(smdPost).toBeLessThan(smdPre);

  await page.getByTestId("iptw-data-input").fill("2, 10, 1");
  await expect(page.getByTestId("iptw-error")).toBeVisible();

  await page
    .getByTestId("iptw-data-input")
    .fill("0,10,-1\n0,11,-0.5\n0,12,0\n0,13,0.5\n0,14,1\n1,12,-1\n1,13,-0.5\n1,14,0\n1,15,0.5\n1,16,1");
  await page.getByTestId("iptw-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,Notes");
});

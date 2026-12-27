import { expect, test } from "./fixtures";

test("ImmunologyElisaTiterDialog computes GMT, NT50, dilution plan, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/immunology-elisa-titer.html");
  const gmt = Number((await page.getByTestId("imm-gmt").textContent({ timeout: 25_000 })) ?? "0");
  expect(gmt).toBeGreaterThan(300);

  await page.getByTestId("imm-post-input").fill("");
  await expect(page.getByTestId("imm-error")).toBeVisible();

  await page.getByTestId("imm-tab-nt50").click();
  await expect(page.getByTestId("imm-nt50")).toBeVisible();

  await page.getByTestId("imm-tab-dilution").click();
  await expect(page.getByTestId("imm-transfer")).toHaveText("100.0 µL");
  await page.getByTestId("imm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText(
    "Step,Dilution (1:X),Diluent (µL),Transfer In (µL),Remaining (µL)",
  );
});

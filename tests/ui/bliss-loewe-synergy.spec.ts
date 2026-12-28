import { expect, test } from "./fixtures";

test("BlissLoeweSynergyPanel computes Bliss/HSA synergy verdict, validates range, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/bliss-loewe-synergy.html");
  await expect(page.getByTestId("syn-verdict")).toHaveText("Synergistic", { timeout: 25_000 });

  await page.getByTestId("syn-data-input").fill("1,1,1.5,0.2,0.5\n1,2,0.2,0.2,0.5\n2,1,0.2,0.2,0.5\n2,2,0.2,0.2,0.5");
  await expect(page.getByTestId("syn-error")).toBeVisible();

  await page.getByTestId("syn-data-input").fill(
    "1,1,0.2,0.2,0.36\n1,2,0.2,0.4,0.52\n2,1,0.3,0.2,0.44\n2,2,0.3,0.4,0.58",
  );
  await page.getByTestId("syn-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Dose A,Dose B,Bliss Expected,Bliss Excess,HSA Excess");
});

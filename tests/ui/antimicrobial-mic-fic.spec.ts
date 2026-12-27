import { expect, test } from "./fixtures";

test("AntimicrobialMicFicDialog computes FICI, MBC/MIC, broth series, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/antimicrobial-mic-fic.html");
  await expect(page.getByTestId("mic-fici")).toHaveText("0.50", { timeout: 25_000 });
  await expect(page.getByTestId("mic-class")).toHaveText("Synergy");

  await page.getByTestId("mic-a-alone").fill("0");
  await expect(page.getByTestId("mic-error")).toBeVisible();
  await page.getByTestId("mic-a-alone").fill("16");

  await page.getByTestId("mic-tab-mbc").click();
  await expect(page.getByTestId("mic-ratio")).toHaveText("2.0×");

  await page.getByTestId("mic-tab-broth").click();
  await expect(page.getByTestId("mic-stock2x")).toHaveText("128.0 µg/mL");
  await page.getByTestId("mic-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Well,Final Conc (µg/mL),Pre-inoculum Conc (µg/mL)");
});

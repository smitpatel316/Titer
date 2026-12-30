import { expect, test } from "./fixtures";
test("RipSeqRnaIpDialog switches tabs, validates IP, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/rip-seq-rna-ip.html");
  await expect(page.getByTestId("rip-output")).toContainText("FE=8.00x", { timeout: 25_000 });
  await page.getByTestId("rip-ip").fill("0");
  await expect(page.getByTestId("rip-error")).toBeVisible();
  await page.getByTestId("rip-ip").fill("80");
  await page.getByTestId("rip-tab-rip-pct-input").click();
  await expect(page.getByTestId("rip-output")).toContainText("%In=");
  await page.getByTestId("rip-tab-rip-bead-antibody").click();
  await expect(page.getByTestId("rip-output")).toContainText("Beads=20.0 µL");
  await page.getByTestId("rip-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("RIP Bead Slurry Prep,Value");
});

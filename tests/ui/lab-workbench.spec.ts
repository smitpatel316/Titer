import { expect, test } from "./fixtures";

test("LabWorkbenchDialog searches tools, mounts inline panel, and launches calculator dialog", async ({ page }) => {
  await page.goto("/tests/ui/lab-workbench.html");
  await expect(page.getByTestId("wb-tool-enzyme-kinetics")).toBeVisible({ timeout: 25_000 });

  await page.getByTestId("wb-search").fill("tost equivalence");
  await expect(page.getByTestId("wb-tool-noninferiority-tost")).toBeVisible();
  await page.getByTestId("wb-tool-noninferiority-tost").click();
  await expect(page.getByTestId("ni-badge")).toHaveText("Equivalent (Pass)");

  await page.getByTestId("wb-back").click();
  await page.getByTestId("wb-search").fill("buffer");
  await page.getByTestId("wb-tool-buffer-calculator").click();
  await expect(page.getByTestId("buf-pka")).toHaveText("8.06");
  await page.getByTestId("buf-create-table").click();
  await expect(page.locator("#created")).toHaveText("Component,Role,Conc (mM),MW (g/mol),Mass (g)");
});

// Sweep 178 wiring pin (D1/A1/B1/C1): all 8 formerly zero-caller tools are
// in the hub catalog, and a dialog-kind one actually mounts.
test("LabWorkbenchDialog catalog lists the 8 sweep 178 tools and mounts cloning dialog", async ({ page }) => {
  await page.goto("/tests/ui/lab-workbench.html");
  for (const id of [
    "paired-proportions",
    "assumption-diagnostics",
    "pk-dosing",
    "cloning-calculator",
    "nonparam-rank",
    "calibration-lod",
    "reliability-suite",
    "bench-biophysics",
  ]) {
    await expect(page.getByTestId(`wb-tool-${id}`)).toBeVisible({ timeout: 25_000 });
  }
  await page.getByTestId("wb-tool-cloning-calculator").click();
  await expect(page.getByTestId("cl-vec-bp")).toBeVisible();
});

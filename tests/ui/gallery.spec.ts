import { expect, test } from "@playwright/test";

test("Gallery previews real graphs and edits a batch of selected graphs", async ({ page }) => {
  await page.goto("/tests/ui/gallery.html");
  // Both thumbnail waits carry the raised timeout (see the poll below):
  // under full-suite load the first thumbnail can take well over
  // Playwright's default 5 s to appear at all.
  await expect(page.locator("img").first()).toHaveJSProperty("complete", true, { timeout: 30000 });
  // The thumbnail wait: the fixture mounts the real panel, whose module
  // graph (stats index + webR) is slow to transform on a cold Vite server,
  // so under full-suite load the first paint lands after Playwright's
  // default 5 s expect timeout — the gallery passed 2/2 in isolation and
  // failed 2/2 under load at this poll, a cold-server flake, not a
  // feature bug. 30 s covers a cold transform; the global setup warms the
  // server first, so a warm run never pays it.
  await expect
    .poll(
      () =>
        page
          .locator("img")
          .first()
          .evaluate((image: HTMLImageElement) => image.naturalWidth),
      { timeout: 30000 },
    )
    .toBeGreaterThan(0);
  await page.getByRole("checkbox", { name: "Select Graph one" }).check();
  await page.getByRole("checkbox", { name: "Select Graph two" }).check();
  await page.getByRole("button", { name: "Rename…" }).click();
  await page.getByRole("textbox", { name: "Graph one" }).fill("First dose graph");
  await page.getByRole("textbox", { name: "Graph two" }).fill("Second dose graph");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.getByRole("button", { name: /First dose graph/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Second dose graph/ })).toBeVisible();

  const state = page.getByTestId("gallery-state");
  await page.getByRole("button", { name: "Resize…" }).click();
  await page.getByRole("spinbutton", { name: "Width (px)" }).fill("420");
  await page.getByRole("spinbutton", { name: "Height (px)" }).fill("320");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(state).toContainText('"width":420,"height":320');

  await page.getByRole("button", { name: "Palette…" }).click();
  const palette = page.getByRole("combobox", { name: "Palette" });
  await palette.selectOption({ index: 1 });
  const selectedPalette = await palette.inputValue();
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(state).toContainText(`"palette":{"name":"${selectedPalette}"`);

  await page.getByRole("button", { name: "Highlight…" }).click();
  await page.getByRole("combobox", { name: "Highlight" }).selectOption("purple");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(state).toContainText('"highlight":"purple"');

  await page.getByRole("button", { name: "Duplicate", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Duplicated 2 graphs.");
  await expect(page.getByRole("checkbox", { name: /^Select / })).toHaveCount(4);

  await page.getByRole("button", { name: "Export…" }).click();
  await expect(page.getByRole("combobox", { name: "Format" })).toHaveValue("png");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();

  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printed = String(document.querySelectorAll(".titer-gallery-print figure").length);
      window.dispatchEvent(new Event("afterprint"));
    };
  });
  await page.getByRole("button", { name: "Print…" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", "2");
});

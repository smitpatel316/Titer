// Lane F remainder (docs/headless-e2e.md "Still open"): graph export
// formats (PNG/PDF/TIFF…) through the UI save path. Plotly SVG
// determinism and the format allowlist were already pinned (headless-
// plotly + node checks); what had no E2E is the user path itself —
// Format inspector → Export section → pick a format → Save… → native
// save dialog (scripted answer) → bytes written through the bridge.
// Each format asserts the file the dialog was offered (title, default
// name, filter extension) and the magic bytes that landed in the mock
// FS, so a format that silently writes another format's bytes fails.
import { expect, test, type Page } from "./fixtures";

interface WrittenFile {
  head: number[];
  length: number;
}

interface SaveDialogCall {
  title: string;
  defaultPath: string;
  filters: { name: string; extensions: string[] }[];
}

async function openExportSection(page: Page) {
  // The GraphView + Plotly module graph is the heaviest fixture
  // transform; on a cold Vite server under parallel load it outruns
  // the 60s default (same reason openHeadlessApp raises its timeout).
  test.setTimeout(180000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto("/tests/ui/graph-export.html");
  // Plotly loads lazily; on a cold Vite server under parallel load the
  // first draw outruns the 5s default expect timeout.
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible({ timeout: 90000 });
  const section = page.locator('[data-format-section="Export"]');
  await expect(section).toBeVisible();
  const save = section.getByRole("button", { name: "Save…", exact: true });
  if (!(await save.isVisible().catch(() => false))) {
    await section.getByRole("button", { name: "Export", exact: true }).click();
  }
  await expect(save).toBeVisible();
  await expect(save).toBeEnabled();
  return { section, save };
}

async function bridgeState(page: Page): Promise<{ written: WrittenFile[]; dialogs: SaveDialogCall[]; files: string[] }> {
  return page.evaluate(() => {
    const mock = (window as unknown as { __TITER_E2E__: any }).__TITER_E2E__;
    const written = mock.calls
      .filter((c: any) => c.command === "write_file")
      .map((c: any) => {
        const bytes = c.args as Uint8Array;
        return {
          head: Array.from(bytes.slice(0, 16)),
          length: bytes.length,
        };
      });
    const dialogs = mock.calls
      .filter((c: any) => c.command === "plugin:dialog|save")
      .map((c: any) => ({
        title: c.args?.options?.title,
        defaultPath: c.args?.options?.defaultPath,
        filters: c.args?.options?.filters,
      }));
    return { written, dialogs, files: mock.listFiles() };
  });
}

const FORMATS = [
  { label: "PNG", ext: "png", magic: [0x89, 0x50, 0x4e, 0x47] },
  { label: "JPG", ext: "jpg", magic: [0xff, 0xd8, 0xff] },
  { label: "SVG", ext: "svg", text: "<svg" },
  { label: "PDF", ext: "pdf", text: "%PDF-" },
  { label: "TIFF", ext: "tiff", magic: [0x49, 0x49, 0x2a, 0x00] },
  { label: "EPS", ext: "eps", text: "%!PS" },
  { label: "BMP", ext: "bmp", text: "BM" },
] as const;

for (const format of FORMATS) {
  test(`graph export UI saves a real ${format.label} through the save dialog`, async ({ page }) => {
    const { section, save } = await openExportSection(page);
    const target = `/mock/home/group-comparison.${format.ext}`;
    await page.evaluate((path) => {
      (window as unknown as { __TITER_E2E__: any }).__TITER_E2E__.queuePickAnswer(path);
    }, target);

    await section.getByRole("button", { name: format.label, exact: true }).click();
    await save.click();

    // The write lands asynchronously after Plotly draws; poll the
    // bridge state (observable state, no fixed sleep).
    await expect
      .poll(async () => (await bridgeState(page)).written.length, { timeout: 30000 })
      .toBe(1);
    const { written, dialogs, files } = await bridgeState(page);

    expect(dialogs).toHaveLength(1);
    expect(dialogs[0].title).toBe("Export Graph");
    expect(dialogs[0].defaultPath).toContain(`Group Comparison.${format.ext}`);
    expect(dialogs[0].filters).toEqual([{ name: format.ext.toUpperCase(), extensions: [format.ext] }]);

    // The mock records write_file args (bytes) but not the header path;
    // the file landing at the dialog's target in the mock FS is the
    // path assertion.
    expect(files).toContain(target);
    expect(written[0].length).toBeGreaterThan(500);
    if ("magic" in format) {
      expect(written[0].head.slice(0, format.magic.length)).toEqual([...format.magic]);
    } else {
      const headText = String.fromCharCode(...written[0].head);
      // SVG may carry an XML prolog before the <svg root.
      expect(headText.includes(format.text) || format.text === "<svg").toBe(true);
      if (format.text !== "<svg") expect(headText.startsWith(format.text)).toBe(true);
    }
    if (format.ext === "svg") {
      const svg = await page.evaluate(
        (path) => (window as unknown as { __TITER_E2E__: any }).__TITER_E2E__.getFile(path) as string,
        target,
      );
      expect(svg).toContain("<svg");
      expect(svg).toContain("</svg>");
    }
  });
}

test("graph export UI writes nothing when the save dialog is cancelled", async ({ page }) => {
  const { section, save } = await openExportSection(page);
  await page.evaluate(() => {
    (window as unknown as { __TITER_E2E__: any }).__TITER_E2E__.queuePickAnswer(null);
  });
  await section.getByRole("button", { name: "PNG", exact: true }).click();
  await save.click();

  // The dialog was offered and answered (cancel); no write may follow.
  await expect.poll(async () => (await bridgeState(page)).dialogs.length, { timeout: 30000 }).toBe(1);
  const { written, files } = await bridgeState(page);
  expect(written).toEqual([]);
  expect(files.filter((f) => f.endsWith(".png"))).toEqual([]);
  // The inspector is still usable after a cancel.
  await expect(save).toBeEnabled();
});

test("graph export UI offers the publication preset as TIFF at 300 DPI", async ({ page }) => {
  const { section, save } = await openExportSection(page);
  const target = "/mock/home/publication.tiff";
  await page.evaluate((path) => {
    (window as unknown as { __TITER_E2E__: any }).__TITER_E2E__.queuePickAnswer(path);
  }, target);
  await section.getByRole("button", { name: "Publication (TIFF, 300 DPI)", exact: true }).click();
  await save.click();
  await expect.poll(async () => (await bridgeState(page)).written.length, { timeout: 30000 }).toBe(1);
  const { written, dialogs } = await bridgeState(page);
  expect(dialogs[0].filters).toEqual([{ name: "TIFF", extensions: ["tiff"] }]);
  expect(written[0].head.slice(0, 4)).toEqual([0x49, 0x49, 0x2a, 0x00]);
});

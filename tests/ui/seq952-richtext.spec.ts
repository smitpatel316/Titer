import { expect, test } from "./fixtures";

// Seq 952: drawn-text emphasis — a hand-drawn text (and a shape's/line's
// label) takes bold/italic/underline from the drawing style bar, the live
// Plotly annotation carries the markup, the SVG Plotly draws carries the
// words emphasized, and the emphasis survives a real save → reopen cycle.
// The fixture mounts the real GraphView (mocked Tauri bridge, headless);
// every step is the public path: Text tool, click the plot, B/I/U toggles,
// type, Save-and-reopen button. The pie leg pins the documented remainder:
// a pie has no axes, so no drawing bar — but its slice data is complete.
test("seq952: drawn text takes bold/italic/underline, renders emphasized, survives save/reopen", async ({ page }) => {
  test.setTimeout(300000);
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/tests/ui/seq952-richtext.html", { waitUntil: "commit" });

  const drawBar = page.getByRole("toolbar", { name: "Draw" });
  await expect(drawBar).toBeVisible({ timeout: 180000 });
  await drawBar.getByRole("button", { name: "Text" }).click();

  // Place the text on the plot (public Text-tool click path).
  const plot = page.locator(".js-plotly-plot").first();
  const box = await plot.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.click(box!.x + box!.width * 0.55, box!.y + box!.height * 0.45);

  const styleBar = page.getByRole("toolbar", { name: "Drawing style" });
  await expect(styleBar).toBeVisible({ timeout: 60000 });
  const words = styleBar.getByRole("textbox", { name: "Text" });
  await expect(words).toHaveValue("Text");

  const bold = styleBar.getByRole("button", { name: "Bold" });
  const italic = styleBar.getByRole("button", { name: "Italic" });
  const underline = styleBar.getByRole("button", { name: "Underline" });
  await expect(bold).toHaveAttribute("aria-pressed", "false");

  const annotationText = () =>
    page.evaluate(() => {
      const el = document.querySelector(".js-plotly-plot") as unknown as {
        layout?: { annotations?: { name?: string; text?: string }[] };
      } | null;
      return el?.layout?.annotations?.find((a) => a.name === "drawing:0")?.text ?? null;
    });
  const expectAnnotation = (want: string) =>
    expect.poll(async () => annotationText(), { timeout: 30000 }).toBe(want);

  await expectAnnotation("Text");
  await bold.click();
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  await expectAnnotation("<b>Text</b>");

  await italic.click();
  await underline.click();
  await expect(italic).toHaveAttribute("aria-pressed", "true");
  await expect(underline).toHaveAttribute("aria-pressed", "true");
  await expectAnnotation("<b><i><u>Text</u></i></b>");

  await words.fill("Peak area");
  await expectAnnotation("<b><i><u>Peak area</u></i></b>");

  // The SVG Plotly draws (what SVG export emits) carries the words as
  // rendered text — emphasized, never literal markup.
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          Array.from(document.querySelectorAll(".js-plotly-plot svg text")).some((t) =>
            (t.textContent ?? "").includes("Peak area"),
          ),
        ),
      { timeout: 30000 },
    )
    .toBe(true);

  // Save payload carries the emphasis fields.
  await expect(page.getByTestId("seq952-drawings")).toContainText('"bold":true');
  await expect(page.getByTestId("seq952-drawings")).toContainText('"italic":true');
  await expect(page.getByTestId("seq952-drawings")).toContainText('"underline":true');

  // Save → reopen through the real file cycle: same emphasis, same drawing.
  await page.getByRole("button", { name: "Save and reopen project" }).click();
  await expectAnnotation("<b><i><u>Peak area</u></i></b>");
  await expect(page.getByTestId("seq952-drawings")).toContainText('"bold":true');

  // Picking the reopened text shows its toggles still set. (Real mouse
  // press at the annotation's box centre: Playwright's stability check
  // never settles on a Plotly SVG text node.)
  const annBox = await page.locator(".js-plotly-plot svg text", { hasText: "Peak area" }).first().boundingBox();
  expect(annBox).toBeTruthy();
  await page.mouse.click(annBox!.x + annBox!.width / 2, annBox!.y + annBox!.height / 2);
  await expect(page.getByRole("toolbar", { name: "Drawing style" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("toolbar", { name: "Drawing style" }).getByRole("button", { name: "Bold" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("seq952: pie graph has no drawing bar (axis-gated remainder) but complete slice data", async ({ page }) => {
  test.setTimeout(300000);
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/tests/ui/seq952-richtext.html?pie=1", { waitUntil: "commit" });

  const plot = page.locator(".js-plotly-plot").first();
  await expect(plot).toBeVisible({ timeout: 180000 });
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const el = document.querySelector(".js-plotly-plot") as unknown as {
            data?: { type?: string; labels?: string[]; values?: number[] }[];
          } | null;
          const trace = el?.data?.find((d) => d.type === "pie");
          return trace ? JSON.stringify([trace.labels, trace.values]) : null;
        }),
      { timeout: 60000 },
    )
    .toBe(JSON.stringify([["A", "B"], [42, 36]]));

  // No axes, no drawing bar — draw-on-pie is the split remainder (PR body).
  await expect(page.getByRole("toolbar", { name: "Draw" })).toHaveCount(0);
});

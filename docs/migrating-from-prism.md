# Migrating from GraphPad Prism to Titer in 5 Minutes

Titer is a free, open-source (GPL-3.0) desktop app for scientific data analysis and graphing on Mac, Windows, and Linux. This guide walks through moving an existing `.prism` or `.pzfx` project cleanly and verifying every number.

---

## 1. Open Your Existing Prism File

- **Supported formats:** Prism 10/11 `.prism` archives, legacy `.pzfx` XML files, `.pzt` templates, and ZIP-based `.pzm` method files.
- Use **File ▸ Open…** (or drag and drop the file onto the Titer window).
- Your original `.prism` / `.pzfx` file is **never modified** when opening. Saving creates a Titer `.hlx` project (or exports back to `.prism` / `.pzfx` when you choose).

> **Note:** Legacy binary `.pzf` and OLE2 `.pzm` files are refused loudly with an explanation rather than guessed. Re-save those in Prism as `.prism` or `.pzfx` first.

---

## 2. Read the Import Loss Report

Right after import, Titer displays an honest summary of everything imported and anything that could not transfer verbatim:

- **Tables:** XY, Column, Grouped, Contingency, Parts-of-Whole, Survival, Nested, and Multiple Variables tables transfer with full values, row titles, and cell exclusions.
- **Analyses:** Titer re-computes every imported analysis using its built-in **R 4.6.0** engine (via webR) rather than trusting stale cached values.
- **Graphs & Layouts:** Prism stores graph geometry inside an undocumented binary blob (`PCFFGRA4` `data.bin`). Titer never fakes or guesses binary blobs — instead, it offers **one-click graph regeneration** from the JSON sidecar metadata (and rebuilds linked layouts as multi-panel Figures).

---

## 3. Convert Imported Nested Tables

Prism nested tables initially import as Column tables with `Group_1`, `Group_2`, … column names. To restore true nested grouping:

1. Select the imported table in the sidebar.
2. Run **Table ▸ Convert Imported Nested Table…** (or `titer_convert_nested_import` via MCP).
3. Run **Nested t test** or **Nested one-way ANOVA** — Titer fits the exact same **REML mixed-effects model** (`y ~ group + (1 | subcolumn)`) as Prism 11.2, including singular-boundary pooling and denominator `df = subcolumns − groups`.

---

## 4. Check Curve Fits & Share Back to Prism

- **Nonlinear regression:** Titer maps **57+** Prism equations (dose-response 3PL/4PL/5PL, binding saturation/kinetics, enzyme inhibition, exponential decay/association, Gaussian, Boltzmann, etc.) and warns explicitly if any parameter constraint did not transfer.
- **Saving back to `.prism`:** Use **File ▸ Save As…** and choose `.prism` or `.pzfx`. The write report lists every table and analysis written, plus every graph/layout or unsupported option omitted.

---

## 5. Word & PowerPoint Workflow (No COM/OLE Required)

Prism on Windows uses COM/OLE to double-click graphs inside Word. Titer takes a cross-platform, sandbox-safe approach using **Embedded `.hlx` + In-Place Re-Link**:

- Send graphs to Word (`.docx`) or PowerPoint (`.pptx`) with **Embedded object** selected. Titer stores a lossless `.hlx` project snapshot and `titer-manifest.json` inside `word/embeddings/` or `ppt/embeddings/`.
- Later, extract the `.hlx` back out of the `.docx`/`.pptx`, edit your data in Titer, and update only the PNG image parts in place — leaving all of your manuscript text, comments, and formatting untouched.

---

## 6. Verify Every Number & Cite Titer

- **Validation evidence:** [titer.smitpatel.net/validation.html](https://titer.smitpatel.net/validation.html) — **553** pinned reference cases (**487** R-backed analyses incl. 81 refusals), **34/34** NIST StRD datasets, and **819** exact-value precision pins.
- **Reproducibility:** Copy any analysis as **Markdown** (for lab notebooks) or as a **standalone R script** (for peer review and Methods verification), and cite Titer via **Help ▸ Cite Titer…** (DOI: `10.5281/zenodo.24569160`).

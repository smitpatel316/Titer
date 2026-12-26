<p align="center">
  <img src="src-tauri/icons/icon.png" width="128" alt="Titer">
</p>

<h1 align="center">Titer</h1>

<p align="center">
  <b>Scientific data analysis, simplified.</b><br>
  Organize, analyze and visualize scientific data, from raw numbers to publication-ready graphs.<br>
  A free, open-source and private alternative to GraphPad Prism for Mac, Linux, and Windows.
</p>

<p align="center">
  <a href="https://github.com/smitpatel316/Titer/releases/latest"><img src="https://img.shields.io/github/v/release/smitpatel316/Titer?label=version&color=2f6fde" alt="Latest version"></a>
  <img src="https://img.shields.io/badge/macOS-13.3%2B-555?logo=apple" alt="macOS 13.3 or later">
  <img src="https://img.shields.io/badge/Ubuntu-22.04%2B-555?logo=ubuntu" alt="Ubuntu 22.04 or later">
  <img src="https://img.shields.io/badge/Windows-10%2B-555?logo=windows" alt="Windows 10 or later">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--or--later-555" alt="License: GPL-3.0-or-later"></a>
</p>

[![DOI](https://zenodo.org/badge/doi/10.5281/zenodo.24569160.svg)](https://doi.org/10.5281/zenodo.24569160)

<p align="center">
  <a href="https://github.com/smitpatel316/Titer/releases/latest"><img src="https://img.shields.io/badge/Download-for%20Mac-2ea44f?style=for-the-badge&logo=apple&logoColor=white" alt="Download for Mac" height="36"></a>
  &nbsp;
  <a href="https://github.com/smitpatel316/Titer/releases/latest"><img src="https://img.shields.io/badge/Download-for%20Linux-2ea44f?style=for-the-badge&logo=linux&logoColor=white" alt="Download for Linux" height="36"></a>
  &nbsp;
  <a href="https://github.com/smitpatel316/Titer/releases/latest"><img src="https://img.shields.io/badge/Download-for%20Windows-2ea44f?style=for-the-badge&logo=windows&logoColor=white" alt="Download for Windows" height="36"></a>
</p>

<p align="center">
  <sub><a href="#how-to-cite-titer">Cite Titer</a></sub>
</p>

<p align="center">
  <img src="docs/hero-dose-response.png" alt="Dose-response curves with fitted 4PL sigmoids in Titer" width="900">
</p>

## Highlights

<table>
  <tr>
    <td width="33%" valign="top"><b>🧪 Every number from R</b><br>The reference for statistics, running on your machine through webR. Checked against NIST, published results and R itself.</td>
    <td width="33%" valign="top"><b>💡 Guided analyses</b><br>An assistant asks the right questions (paired? normal?) and runs the test that fits, then says in plain words what it means.</td>
    <td width="33%" valign="top"><b>📄 Ready for a paper</b><br>Graphs styled for publication by default: stars, fits, error bars, colorblind-friendly palettes, export at 600 DPI.</td>
  </tr>
  <tr>
    <td valign="top"><b>✍️ Hands on</b><br>Draw on your graphs, move legends, brackets and titles by hand, style each series or each point.</td>
    <td valign="top"><b>⚡ Live</b><br>Each table holds its analyses and graphs: change a value, and every result and figure updates at once.</td>
    <td valign="top"><b>🔐 Private and open</b><br>Analysis runs on your machine. Hosted AI and feedback are opt-in. Open file format, open methods, open source.</td>
  </tr>
</table>

## About this fork

This is a modified fork of mickaphd/Helix,
the original Helix by mickaphd (© 2026 mickaphd). On top of upstream it adds
Prism-file import and write-back, a wider analysis catalogue, multi-panel figures, a
plugin marketplace, an interface for AI assistants, and bug
fixes — see the [release notes](https://github.com/smitpatel316/Titer/releases)
and the git history for what changed and when. Like upstream, it is licensed
under the [GNU General Public License](LICENSE), version 3 or later.

## Download

Get the latest builds from the [Titer releases page](https://github.com/smitpatel316/Titer/releases/latest).
Use the Apple Silicon DMG for Mac, the AppImage for Linux, or the x64 installer
for Windows. The Mac ZIP is used by Titer's in-app updater. Check the release
notes for available platforms and artifact checksums.

Each release is cut from a tagged commit — the release notes name the exact
commit the downloads were built from, so the source for any download is retrievable
from this repo. Every download also includes a copy of the GNU GPL (`LICENSE`) and
the third-party notices (`THIRD-PARTY-NOTICES.md`).

Requires macOS 13.3 (Ventura) or later, Ubuntu 22.04 or later for the Linux
AppImage (which needs `libfuse2` — `libfuse.so.2` — or run it with
`--appimage-extract-and-run`; make the downloaded file executable with
`chmod +x` before first run), or Windows 10 or later (64-bit) — the installer
is unsigned, so if SmartScreen blocks it, choose **More info → Run anyway**.
On a Mac, open the DMG and drag **Titer** into the
**Applications** folder. Titer is signed ad hoc (not notarized by Apple), so macOS may ask you to confirm the first time you open it.

### Opening Titer the first time (macOS)

Titer is ad-hoc signed, not notarized, so macOS blocks the first open. On macOS Sequoia (15) and later the dialog says Apple could not verify Titer is free of malware, and offers only **Done** and **Move to Trash** — there is no Open button in the dialog. On Ventura and Sonoma it says Titer can't be opened because Apple cannot check it for malicious software.

1. Double-click **Titer** in Applications and let macOS block it — click **Done**, not Move to Trash.
2. Open **System Settings → Privacy & Security**, scroll down to **Security**, and click **Open Anyway** next to the message about Titer. Authenticate with Touch ID or your password.
3. In the dialog that appears, click **Open**. Titer opens, and is saved as an exception — it opens normally from then on.

The **Open Anyway** button only appears after a blocked launch attempt, and only for about an hour after it — if you don't see it, open Titer again first, then look again. On macOS Sonoma (14) and earlier you can instead Control-click (right-click) **Titer** in Applications, choose **Open**, and click **Open** in the dialog; on Sequoia and later that no longer bypasses the warning. Advanced users can remove the quarantine flag instead: `xattr -d com.apple.quarantine /Applications/Titer.app`, then open Titer normally.

This is a first-open step for macOS 13.3 (Ventura) and later, the minimum Titer supports — you may need to repeat it after an update. Only do it for the official download (the releases page or titer.smitpatel.net); never override macOS security for a copy from anywhere else.

The latest [Intel Mac DMG](https://github.com/smitpatel316/Titer/releases/download/v2.24.0/Titer-2.24.0-x64.dmg) is v2.24.0.

When a new version is out, Titer tells you (Titer › Check for Updates…). On a Mac
it downloads, verifies and installs the update for you, then relaunches with your
projects. On Linux and Windows the updater stops at a manual download of the new
release — there is no auto-updater on those platforms yet.

## What Titer does

Three engines do the work: a fast data grid built for Titer, **R**, the reference for
statistics (through [webR](https://github.com/r-wasm/webr), R compiled to WebAssembly), and
**[Plotly](https://plotly.com/javascript/)** for the graphs. Everything runs on your machine.

### Tables

Eight table types. Each guides how data are entered, and offers every analysis and graph
its data allow:

| Table | For |
| --- | --- |
| **Column** | Groups side by side (control, doses, treatments) |
| **XY** | A response against a dose, a time or a concentration |
| **Grouped** | Groups across rows (time points, genes), with replicates |
| **Nested** | Clustered data, for nested t tests and nested ANOVA |
| **Multiple Variables** | One row per subject, one column per variable |
| **Contingency** | Counts of outcomes |
| **Survival** | One subject per row, its time, and whether the event happened |
| **Parts of Whole** | Rows are the categories, one column per data set |

And a spreadsheet that feels like one:

- Copy and paste with Excel or Numbers, fill down, find, resize columns, keep the titles visible as you scroll
- Name many columns at once: copy a row or a column of names, then right-click a column header ▸ Paste Column Names
- Name each row (a mouse, a patient, a gene): the names follow into results and graphs
- Exclude a value from the analyses without deleting it
- Enter pre-calculated values as summary subcolumns (mean with SD, SEM or N), and change a table's error format between SD and SEM
- Extract and rearrange Multiple Variables tables; row means and totals with SD, SEM, %CV or confidence intervals

### Analyses

**67 analyses**, together covering the analyses in GraphPad Prism 10's catalogue,
and Titer adds a few of its own, like K-means clustering. The numbers themselves are checked against
Prism's own saved results and against reference values: the main test suite
alone runs over 2,100 checks — alongside Prism-format, Prism-write,
reference-result, parity and package suites — and is green.

- **Guided:** an assistant asks which data sets to analyze, whether they are paired and whether they follow a
  normal distribution (or checks it for you), then runs the right test
- **Every number comes from R**, the reference for statistics (webR, R 4.6.0)
- **Before you test:** normality and lognormality tests (Shapiro-Wilk, D'Agostino–Pearson,
  Anderson–Darling, Kolmogorov–Smirnov) that say in plain words which tests suit your
  data; outliers found by ROUT or Grubbs; descriptive statistics (including sum, skewness
  and kurtosis); frequency distributions; QQ plots of your data sets and residual plots
  of a regression to check the assumptions
- **Clear results:** the exact test that ran, whether it is significant, every statistic,
  multiple comparisons and descriptive statistics, ready to copy
- Analyses follow the data: rename a column and they follow it, edit a value and they run again

![A 4PL dose-response fit: EC50s, 95% confidence intervals and R² for two cell lines](docs/analysis-4pl-fit.png)

<details>
<summary><b>Every analysis</b></summary>
<br>

- **Two groups:** one group against a value (one-sample t test, including lognormal),
  unpaired, Welch, paired, ratio and lognormal t tests, with Cohen's d and
  Hedges' g; Mann-Whitney, Wilcoxon matched-pairs, two-sample Kolmogorov–Smirnov
- **More groups:** one-way ANOVA (or Welch's, without equal SDs; of geometric means:
  lognormal), repeated-measures ANOVA with the Geisser-Greenhouse correction,
  Kruskal-Wallis, Friedman; two-way ANOVA (ordinary, with Dunnett, Games-Howell or
  corrected pairs; repeated measures with the Geisser-Greenhouse correction,
  Scheirer-Ray-Hare); three-way ANOVA; mixed-effects models (REML, Kenward-Roger);
  nested t test and nested one-way ANOVA; then every pair (Tukey, Bonferroni, Šídák,
  Holm–Šídák, LSD, Dunnett, Games-Howell, Dunnett's T3, Dunn) or each group against a
  control (Dunnett); multiple t tests with Holm or FDR correction
- **Counts:** Fisher's exact and chi-square tests, with the odds ratio, the relative risk,
  Phi and Cramér's V; chi-square test for trend (Cochran–Armitage); McNemar's test
- **Curves and regression:** dose-response (4PL, 3PL, 5PL) with the EC50 or IC50 (and the
  EC10, EC20, EC80 or EC90) and every parameter's 95% CI, several data sets at once or
  two curves compared, outliers left out by ROUT; dose-response special (EC50 shift,
  Schild pA2, operational model); nonlinear regression with compare-model F test and
  AICc, global/shared-parameter fits, weighting, parameter bounds and user-defined
  equations; standard curves read for your unknowns (ELISA); exponential, logistic and
  Gompertz growth, one- and two-phase decay (doubling time, half-lives),
  Michaelis-Menten, enzyme inhibition (including Morrison Ki), binding saturation,
  competition (Cheng–Prusoff Ki) and kinetics; spline and Lowess; simple and multiple
  linear regression; simple and multiple logistic regression; Poisson regression; Deming
  regression; correlation (Pearson, Spearman) with 95% CIs, and correlation matrices;
  area under the curve; plot a function; smooth, differentiate and integrate
- **Survival:** Kaplan-Meier with median survival, log-rank, trend and Gehan-Breslow-Wilcoxon
  tests, hazard ratios, and Cox regression; Number at Risk shown under the curve
- **Multivariate and simulation:** principal component analysis (with scree plot and biplot),
  K-means clustering, hierarchical clustering (with dendrogram, Elbow, Silhouette and Gap plots),
  ROC curves, Bland–Altman, Monte Carlo simulation
- **Data operations** (not analyses, but shipped): transform data, transform concentrations,
  remove baseline, normalize — as live computed tables that follow their source and can
  be analyzed and graphed — transpose, prune rows, fraction of total
- **Beyond Prism:** plot-a-function, and row means/totals have no Prism
  equivalent


</details>

### Graphs

**70 graph types** (65 in the standard pickers, plus 5 opt-in FlowJo types), all drawn from your tables and analyses:

- **Column and grouped data:** dot plots, before-and-after plots, box and violin plots,
  mean-with-error plots, grouped bars, grouped scatter, grouped before-and-after,
  grouped lines, grouped stacked bars, grouped horizontal bars, grouped box plots,
  radar charts
- **XY data:** scatter, bubble plots, bars, area, smooth curves, logistic curves
- **Specialized:** heatmaps, volcano plots, survival (Kaplan–Meier) curves, forest plots,
  estimation plots, Bland–Altman plots, ROC curves, Schild plots, observed-vs-fitted
  plots, pie and donut charts, histograms, scree plots, PCA biplots, K-means scatter
  plots, dendrograms, Elbow, Silhouette and Gap plots, Monte Carlo histograms

- **Ready for a paper by default**
- **Every kind of figure:** dot plots, bars, box (whiskers min to max or Tukey's, outliers
  apart) and violin, histograms, lines, heatmaps, volcano plots (from your own results, or
  computed by Titer from replicates), survival curves
- **Statistics on the graph:** significance stars, P values or group letters from your
  analyses, between groups or, on grouped bars, points and boxes, between a two-way ANOVA's cells (brackets
  with or without their ends); regression lines with their confidence or prediction band and equation, any
  fitted curve with its best-fit values, Kaplan-Meier curves with their confidence band
  and the number at risk
- **Draw on it:** lines, arrows, rectangles, ellipses and texts, placed at the axes' values
  so they stay put when the graph is resized; move, resize and style them by hand

![Volcano plot of RNA-seq results: log2 fold change against −log10(FDR)](docs/gallery-volcano.png)

![Kaplan-Meier survival curves with 95% confidence bands and Number at Risk](docs/gallery-kaplan-meier.png)

<details>
<summary><b>Style, layout and export</b></summary>
<br>

- **One table, many figures:** a graph shows all of a table's data sets or only those you
  tick, each in the same color everywhere; its stars come from an analysis of them
- **Colors that work:** 15 palettes from the scientific literature (Okabe-Ito, Paul Tol,
  Viridis, Batlow…), colorblind-friendly ones first, each reversible; or make your own,
  kept on your machine
- **Style every series:** color, point shape, dashed lines, fill patterns; and the whole graph:
  fill opacity, outlines, error bars (thickness, caps, color, direction)
- **Style single points:** click or drag over them to change their color, shape or size, or
  show their name; on a volcano plot, find genes by name
- **A second Y axis:** plot a second data set on the right axis, linear, log10 or log2
- **Match:** give a graph the look of another one, choosing what it takes; **Batch Magic**
  applies that Match formatting to many graphs at once; **Clone** copies a graph
- **Lay it out:** move the legend, notes and significance brackets, click a title to type it
  in place, drag an axis title closer or further, resize by dragging an axis or typing a size,
  set each axis's range and step (labels never overlap; a time course's rows on a true time
  axis), draw reference lines (a control's level, a threshold) with
  their text and an optional shaded band (a typed ± amount, or ± SD, SEM
  or 95% CI of one of the table's groups), gridlines (none, major, or major + minor, per axis) and tick
  direction, length and interval, white or transparent background
- **Export** as PNG, JPG, SVG, PDF, TIFF, EPS or BMP at 100, 150, 300, 600, 900 or 1200 DPI (vector formats have no DPI), at their true
  printed size; or copy and paste into Keynote, PowerPoint or Word; or send a graph
  straight to Word or PowerPoint in one click

</details>

### Figures

**Multi-panel figures:** combine several graphs into one figure with a shared legend,
panel labels and one export — the figure for a paper, built from the same live graphs.

![A multi-panel figure: dose-response curves beside tumor-volume bars](docs/figure-multipanel.png)

### Prism file compatibility

Titer reads and writes GraphPad Prism files, so existing Prism projects move over
without retyping data.

- **Open Prism files:** File › Import Prism File… opens `.pzfx` (Prism 5–9),
  `.prism` (Prism 10) and `.pzf` (Prism 4/5, legacy binary). A `.prism` file brings in its data tables, analysis parameters
  and info sheets; graphs and layouts are not transferred as data — the auto-created
  graphs can be rebuilt in Titer (Regenerate graphs… in the transfer report) and layouts
  re-created with the figure builder — and results are recomputed from the data on open. A `.pzf` file brings in its data tables (as Column tables —
  the legacy format records no table type) and info sheets; analyses, graphs and
  layouts are not transferred.
- **Save back to Prism:** the save prompt offers Save as `.prism` (Prism 10) or Save as
  `.pzfx` (Prism 5–9). The writers cover data tables, analysis parameters and info
  sheets (`.prism`) or data tables and info sheets (`.pzfx`) — never graphs, layouts or
  results. Nested and Multiple Variables tables are written as Column tables, never
  refused and never dropped: all values and column names survive, and the transfer
  report warns that the table type was lost (a genuinely nested shape keeps its nested
  format in `.prism`).
- **Checked by round-trip:** `.pzfx` → Titer → `.pzfx` → Titer comes back cell-identical
  on all 12 test fixtures (values, row titles, column names and order, excluded cells,
  date X, X error, summary subcolumns), and `.prism` round-trips cell-identical on the
  demo file with identical analysis parameters. Every written `.pzfx` file validates
  against the Prism 8 XSD.
- **Honest beta notes:** saving back to `.prism` carries data tables, analysis parameters
  and info sheets, but not graphs, layouts or fitted results. Written files open in real
  Prism 11.2.0 — the crash-causing omissions found in testing (notably the required
  `selectedCellsRange` on info sheets) are fixed. Prism 11 parity is 452 of 470 tracked items (96.2%).
- **Titer's own format** is plain JSON (`.hlx`), so your data are never locked in.

### Automation and organization

- **Prism scripts:** automate Titer without programming, using Prism-script commands
  (ExportTIF and ExportBMP are supported, and ExportTable writes the current table
  as CSV; Windows-only and legacy Prism commands are documented as unsupported)
- **Info sheets:** hold project constants that analyses and fits read live — edit a
  constant and the fit re-runs
- **Templates:** save a project or a method as a reusable template (`.pzt` / `.pzm`),
  from File › Save As Template / Example / Method
- **Magic Wand:** describe the analysis or graph you want and it plans the steps
- **Project search** with highlighting, **floating notes** pinned to sheets,
  **frozen results** (keep a result as it was), **duplicate a family**

### Projects

- A native desktop app: real menus and shortcuts, light and dark mode, your accent color,
  resizable sidebar and inspector
- Undo and redo everything, across the whole project
- Several projects at once, each in its own window; the ones still open when you quit come
  back at the next launch
- **Notes and tags on everything:** a note on each table, analysis and graph, and the
  Finder's color tags to find them in a busy project, saved in the project
- **Open projects:** a Titer file (`.hlx`) is plain JSON, so your data are never locked in

> [!TIP]
> **Try it:** Help › Sample Project opens a made-up study told as a paper's figures, from cells
> to mice to patients, with seven of the eight kinds of table ([also here](samples/Titer%20Sample.hlx)).

### Cloud storage — Box

Titer can open, edit and save `.hlx` and `.prism` files in Box, from Settings →
Connected Storage. It detects conflicts and never silently overwrites, and tokens live
in your operating system's keychain, never in a file.

Connect with **your own Box app** (your client id and secret — there is a toggle,
"Always use my own Box app"). The shared Titer Box app for one-click connect is not
live yet, so bring-your-own is the working path for now. Dropbox, OneDrive and Google
Drive are not connected yet.

### Plugins

Titer 2.0 adds a plugin marketplace: community analyses and tools that install from
inside the app (Settings → Marketplace…). Every plugin is free — no paid plugins, no
marketplace cut. Plugins run through the same automated gates as the rest of Titer,
and anything flagged is labelled as such.

### Feedback

Found a bug, or want something Titer doesn't do yet? Help › Send Feedback sends it
straight to the team — no account needed. Sharing is your choice: the first time, Titer
asks whether to share feedback, and you can change that any time in Settings.

## Chat inside Titer

Open **View → AI Chat** to ask about a result beside your project. For OpenRouter,
use your own API key and select `openrouter/free` or a named free model. Titer
asks for consent before sending chat history and lets you preview any analysis
summary you choose to include.

## Use Titer with your AI assistant (MCP)

MCP lets an AI assistant you already use — Claude Code, Claude Desktop, or OpenCode — drive
Titer directly: open projects, run analyses, build graphs, export files. The assistant talks
to a small server that runs only on your machine.

1. **Turn it on.** In Titer, go to Settings → AI Connections and turn on "Allow AI apps to
   connect". The server is off until you do this. Leave Titer running while you use your
   assistant — if you quit Titer, the tools stop answering until you reopen it.

2. **Connect your assistant.**

   **Claude Code** — in Titer's AI Connections dialog, copy the setup command and run it once
   in a terminal. It looks like this — but copy yours from the dialog, which fills in your
   real address and token; don't type this line by hand:

   ```sh
   claude mcp add --transport http --scope user titer http://127.0.0.1:18741/mcp --header "Authorization: Bearer <your-token>"
   ```

   New Claude Code sessions will see the Titer tools — check with `/mcp`.

   **Claude Desktop** — add the bridge that ships inside the Titer app to
   `~/Library/Application Support/Claude/claude_desktop_config.json`, under `mcpServers`:

   ```json
   {
     "mcpServers": {
       "titer": {
         "command": "/Applications/Titer.app/Contents/MacOS/titer-stdio-bridge",
         "args": [],
         "env": {}
       }
     }
   }
   ```

   Then fully quit Claude Desktop and reopen it. (A one-click `.mcpb` install is coming in a
   later release.)

   **OpenCode** — add this to `~/.config/opencode/opencode.json`:

   ```json
   {
     "$schema": "https://opencode.ai/config.json",
     "mcp": {
       "titer": {
         "type": "local",
         "command": ["/Applications/Titer.app/Contents/MacOS/titer-stdio-bridge"],
         "enabled": true
       }
     }
   }
   ```

   Check it connected with `/mcps` or `opencode mcp list`.

   **Codex and Google Antigravity** also connect to the same local MCP server.

3. **Ask it things**, for example:

   - "Open my dose-response project and run a one-way ANOVA on the XY table."
   - "Build a scatter graph from that table and export it as a 300 DPI PNG."
   - "What analyses have I run on this table, and which are significant?"
   - "Is my Box account connected?"

**Good to know:** the server only listens on your own machine (`127.0.0.1`) and never sends your
data anywhere. It uses a private token — keep it private, and if you regenerate it in Settings,
reconnect your assistant. It offers 141 tools: 42 only read, 99 that can change data or run actions
(run an analysis, build a graph, export, save, delete) — your AI tool's own approval settings decide
when it asks first. 96 of those tools are on by default; the destructive, export, cloud, project,
feedback and flow groups are opt-in in Settings → AI Connections, so enable the Project and Export
groups for the examples above (open a project, export a PNG). Box cloud tools need a Box account connected in Settings → Connected
Storage; without one they tell you to connect first.

## How to cite Titer

If you use Titer in published work, cite the version you used. In your methods, you can write:

> "Statistical analyses and graphs were made with Titer (version 2.0.1; https://github.com/smitpatel316/Titer; DOI: https://doi.org/10.5281/zenodo.24569161), which computes its statistics with R."

Replace 2.0.1 with the version you used (Titer › About Titer) and its DOI — the DOI
above is for version 2.0.1; the concept DOI https://doi.org/10.5281/zenodo.24569160
always points at the latest version. Since every result comes from R,
it's good practice to cite R too. The same citation is in the app, under
Help › How to Cite Titer.

## Privacy

Titer runs analyses and renders graphs on your machine. Optional online
features include hosted AI Chat, connected storage, the plugin marketplace,
and feedback. Hosted AI Chat sends messages and any summary you explicitly
include to the selected service after you consent. Titer also checks for app
updates. Anonymous, aggregate telemetry about how the app itself behaves
(usage and reliability counts — never file contents, data, names, or paths,
and no persistent ID) is on by default for new installs and for existing
installs that were never asked (they get a first-run notice); either kind
can be turned off in Preferences ▸ Privacy, where the exact payload is
shown, and a kind you turned off or declined before stays off. See
[docs/privacy.md](docs/privacy.md).

## Building from source

The [Titer development guide](DEVELOPMENT.md) covers platform setup, running
the app from source, testing changes, and contributing to GitHub `main`.

## Clean-room note

Titer's GraphPad Prism file support (`.pzfx` import, `.prism` import, `.pzf` import, and `.prism` /
`.pzfx` write-back) was built clean-room: by studying the files Prism writes, together
with public documentation and the open-source readers for those formats (R's `pzfx`
package and Python's `pypzfx` — both `.pzfx`-only; the `.pzf` grammar was
reverse-engineered from two real public `.pzf` files, since no spec or reader exists
for it), and implementing the importers and writers independently
from those observations. No part of it involved decompiling, disassembling,
or otherwise reverse-engineering Prism's program, and no cracked or pirated
Prism source was used. Where the internal structure of a file was unclear,
it was probed by changing one thing at a time in a Prism-written file and
observing what changed inside the file — never by touching the program. The
importers and writers are independent implementations and contain no Prism code.

## License

Titer is free software: you can redistribute it and modify it under the terms of the
[GNU General Public License](LICENSE), version 3 or later. It comes with no warranty.

© 2026 mickaphd

Titer is free and always will be. If it saves you time, you can [buy the developer a coffee](https://www.buymeacoffee.com/smitpatel316).

## Acknowledgments

Titer stands on the shoulders of [R](https://www.r-project.org) and
[webR](https://github.com/r-wasm/webr), which bring R to the app, R's
[survival](https://github.com/therneau/survival) package for survival analysis,
[Plotly.js](https://plotly.com/javascript/) for the graphs, [Phosphor Icons](https://phosphoricons.com)
for its icons, and [Tauri](https://tauri.app) and [React](https://react.dev) for the app itself. See
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) for all of them and their licenses.

<sub>GraphPad Prism is a trademark of GraphPad Software, LLC. Titer is an independent project,
not affiliated with or endorsed by GraphPad Software.</sub>

# Third-party software

Titer is free software under the GNU General Public License, version 3 or later
(see [LICENSE](LICENSE)). It is built on the open-source work below. Each keeps its own
license; the full texts come with each package's source.

## Shipped inside the app

| Software | Version | License | Used for |
| --- | --- | --- | --- |
| [R](https://www.r-project.org) | 4.6.0 | GPL-2 or GPL-3 | Every statistical test |
| [webR](https://github.com/r-wasm/webr) | 0.6.0 | Binaries: GPL-3; JavaScript: MIT | Runs R inside the app (R compiled to WebAssembly) |
| jszip | 3.10.1 | MIT OR GPL-3.0-or-later |
| [CurveBook](https://github.com/HauserGroup/curvebook) (`crates/stats/src/two_group/bayes.rs`, `parametric_tost.rs` @ 2650034f) | — | MIT (elected from MIT OR Apache-2.0) | Ported to TypeScript in `src/stats/bayes-tost.ts` (JZS Bayes factors for Student t tests; TOST equivalence design), © 2026 CurveBook contributors |
| [survival](https://github.com/therneau/survival) (R package) | 3.8-12 | LGPL-2 or later | Survival analysis and Cox regression |
| [Matrix](https://cran.r-project.org/package=Matrix) (R package, needed by survival) | 1.7-6 | GPL-2 or later | — |
| [lattice](https://cran.r-project.org/package=lattice) (R package, needed by Matrix) | 0.23-1 | GPL-2 or later | — |

## Vendored R packages (webR repo)

The app ships the following 72 R packages inside `dist/webr-repo` (webR 0.6.0, R 4.6.0; manifest built 2026-12-15, 93,199,657 bytes total). Source: `dist/webr-repo/MANIFEST.json`; license strings copied verbatim from the manifest. License counts: 37 GPL family, 27 MIT, 3 LGPL, 2 Apache-2.0, 1 BSD-3-Clause, 1 Unlimited, 1 file LICENSE only.

| Package | Version | License |
| --- | --- | --- |
| backports | 1.5.1 | GPL-2 \| GPL-3 |
| boot | 1.3-32 | Unlimited |
| broom | 1.0.13 | MIT + file LICENSE |
| cli | 3.6.6 | MIT + file LICENSE |
| coda | 0.19-4.1 | GPL (>= 2) |
| codetools | 0.2-20 | GPL |
| colorspace | 2.1-4 | BSD_3_clause + file LICENSE |
| cowplot | 1.2.0 | GPL-2 |
| cpp11 | 0.5.5 | MIT + file LICENSE |
| deming | 1.4-1 | LGPL (>= 2) |
| Deriv | 4.3.5 | GPL (>= 3) |
| doBy | 4.7.2 | GPL (>= 2) |
| dplyr | 1.2.1 | MIT + file LICENSE |
| farver | 2.1.2 | MIT + file LICENSE |
| forecast | 9.0.2 | GPL-3 |
| fracdiff | 1.5-4 | GPL (>= 2) |
| generics | 0.1.4 | MIT + file LICENSE |
| ggplot2 | 4.0.3 | MIT + file LICENSE |
| glue | 1.8.1 | MIT + file LICENSE |
| gtable | 0.3.6 | MIT + file LICENSE |
| isoband | 0.3.0 | MIT + file LICENSE |
| labeling | 0.4.3 | MIT + file LICENSE \| Unlimited |
| lattice | 0.23-1 | GPL (>= 2) |
| lifecycle | 1.0.5 | MIT + file LICENSE |
| lme4 | 2.0-6 | GPL (>= 2) |
| lmerTest | 3.2-1 | GPL (>= 2) |
| lmtest | 0.9-40 | GPL-2 \| GPL-3 |
| magrittr | 2.0.5 | MIT + file LICENSE |
| MASS | 7.3-66 | GPL-2 \| GPL-3 |
| Matrix | 1.7-6 | GPL (>= 2) \| file LICENCE |
| MethComp | 1.30.2 | GPL (>= 2) |
| minqa | 1.2.8 | GPL-2 |
| modelr | 0.1.11 | GPL-3 |
| multcomp | 1.4-32 | GPL-2 |
| mvtnorm | 1.2-4 | GPL-2 |
| nlme | 3.1-171 | GPL (>= 2) |
| nloptr | 2.2.1.9000 | LGPL (>= 3) |
| nnet | 7.3-21 | GPL-2 \| GPL-3 |
| nortest | 1.0-4 | GPL (>= 2) |
| numDeriv | 2016.8-1.1 | GPL-2 |
| outliers | 0.15 | GPL (>= 2) |
| pbkrtest | 0.5.5 | GPL (>= 2) |
| pillar | 1.11.1 | MIT + file LICENSE |
| pkgconfig | 2.0.3 | MIT + file LICENSE |
| pROC | 1.19.1 | GPL (>= 3) |
| purrr | 1.2.2 | MIT + file LICENSE |
| R6 | 2.6.1 | MIT + file LICENSE |
| rbibutils | 2.4.1 | GPL-2 |
| RColorBrewer | 1.1-3 | Apache License 2.0 |
| Rcpp | 1.1.2 | GPL (>= 2) |
| RcppArmadillo | 15.6.0-1 | GPL (>= 2) |
| RcppEigen | 0.3.4.0.2 | GPL (>= 2) \| file LICENSE |
| Rdpack | 2.6.6 | GPL (>= 2) |
| reformulas | 0.4.4 | GPL-3 |
| rlang | 1.3.0 | MIT + file LICENSE |
| S7 | 0.2.2 | MIT + file LICENSE |
| sandwich | 3.1-3 | GPL-2 \| GPL-3 |
| scales | 1.4.0 | MIT + file LICENSE |
| stringi | 1.8.9 | file LICENSE |
| stringr | 1.6.0 | MIT + file LICENSE |
| survival | 3.8-12 | LGPL (>= 2) |
| TH.data | 1.1-5 | GPL-3 |
| tibble | 3.3.1 | MIT + file LICENSE |
| tidyr | 1.3.2 | MIT + file LICENSE |
| tidyselect | 1.2.1 | MIT + file LICENSE |
| timeDate | 4052.112 | GPL (>= 2) |
| urca | 1.3-4 | GPL (>= 2) |
| utf8 | 1.2.6 | Apache License (== 2.0) \| file LICENSE |
| vctrs | 0.7.3 | MIT + file LICENSE |
| viridisLite | 0.4.3 | MIT + file LICENSE |
| withr | 3.0.3 | MIT + file LICENSE |
| zoo | 1.9-1 | GPL-2 \| GPL-3 |
| [Plotly.js](https://github.com/plotly/plotly.js) | 4.1.2 | MIT | Drawing the graphs |
| [Graphitix](https://github.com/michelwassef/Graphitix) (`js/shared/vennGeometryModel.js`, commit 6cd6fe88) | — | MIT, © 2026 Michel Wassef | Ported to TypeScript as `src/lib/venn-geometry.ts`: the area-proportional Venn circle placement (lens area, overlap bisection, trilateration) and its rect helpers. The UpSet plot's rendering is Titer's own. |
| [React](https://react.dev) and React DOM | 19.3.0 | MIT | The interface |
| [Tauri](https://tauri.app) (with its dialog, window-state and updater plugins) | 2.12 | MIT or Apache-2.0 | The native macOS app around the interface |
| [objc2](https://github.com/madsmtm/objc2) | 0.6.4 | MIT | Talking to macOS from the native side |
| [percent-encoding](https://github.com/servo/rust-url) | 2.3.2 | MIT or Apache-2.0 | Passing file paths to the native side |
| [serde](https://serde.rs) | 1.0.229 | MIT or Apache-2.0 | Passing data between the windows and the native side |
| [Phosphor Icons](https://phosphoricons.com) | 2.1.10 | MIT | Icons |
| [Tailwind CSS](https://tailwindcss.com) | 4.3.3 | MIT | Styles (compiled into the app's stylesheet) |
| [CurveBook](https://github.com/HauserGroup/curvebook) bootstrap kernels (adapted) | commit 94a60ff4 | MIT (of MIT OR Apache-2.0), © 2026 CurveBook contributors | The seeded percentile/BCa bootstrap, Hedges' g and Cliff's delta behind the estimation plot's Gardner-Altman panel (`src/stats/estimation-bootstrap.ts`), adapted from `crates/stats/src/bootstrap.rs` with `crates/math/src/rng.rs` and `crates/math/src/quantile.rs` |

### Build-time only (not shipped in the app)

- lightningcss — MPL-2.0 (CSS tool used by Tailwind at build time)
- caniuse-lite — CC-BY-4.0 (browserslist data)

The webR binaries bundle further open-source software, each under its own license
(listed in webR's `LICENSE.md`): PCRE2 (BSD), XZ Utils (public domain), libgfortran
(GPL), LLVM Flang (Apache-2.0).

The Rust and JavaScript libraries these depend on are listed with their versions in
`src-tauri/Cargo.lock` and `package-lock.json`; all are under open-source licenses.

## Color palettes

A graph's palettes (`src/lib/palettes.ts`) are the authors' colors, in their order:

| Palettes | Authors | Source | License |
| --- | --- | --- | --- |
| Okabe-Ito | Masataka Okabe and Kei Ito | [Color Universal Design](https://jfly.uni-koeln.de/color/) (2008) | Free to use |
| Tol Bright, Tol Muted | Paul Tol, SRON | [Colour schemes](https://personal.sron.nl/~pault/) (2021) | BSD 3-Clause, © 2022 Paul Tol |
| Tableau 10 | Tableau Software | [d3-scale-chromatic](https://github.com/d3/d3-scale-chromatic) | ISC, © 2010-2024 Mike Bostock |
| Viridis, Magma, Cividis | Stéfan van der Walt and Nathaniel Smith; Jamie Nuñez et al. (Cividis) | [Matplotlib](https://matplotlib.org) | CC0 (Viridis, Magma); Matplotlib license (Cividis) |
| Batlow, Vik | Fabio Crameri | [Scientific colour maps 8.0.1](https://doi.org/10.5281/zenodo.1243862) | MIT, © Fabio Crameri |
| Coolwarm, Fast | Kenneth Moreland | [Color advice](https://www.kennethmoreland.com/color-advice/) | CC0 |
| vlag | Michael Waskom | [Seaborn](https://seaborn.pydata.org) | BSD 3-Clause, © 2012-2023 Michael L. Waskom |
| RdBu | Cynthia Brewer, Mark Harrower, The Pennsylvania State University | [ColorBrewer](https://colorbrewer2.org) | Apache 2.0, © 2002 |

The CurveBook adaptations above are under the MIT License:

> Copyright (c) 2026 CurveBook contributors
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
> documentation files (the "Software"), to deal in the Software without restriction, including without limitation
> the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
> to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
> copyright notice and this permission notice shall be included in all copies or substantial portions of the
> Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
> LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT
> SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
> OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
> DEALINGS IN THE SOFTWARE. The estimation plot's panel layout was designed
afresh from the published Gardner-Altman/Cumming estimation-graphics
literature (Ho et al. 2019; Cumming 2012); no OctavaPlot code or text
(GPL-3.0-only) was used.

The Graphitix portion above is under the MIT License:

> Copyright (c) 2026 Michel Wassef
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
> documentation files (the "Software"), to deal in the Software without restriction, including without limitation
> the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
> to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
> copyright notice and this permission notice shall be included in all copies or substantial portions of the
> Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
> LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT
> SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
> OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
> DEALINGS IN THE SOFTWARE.
## Test data

The `.pzfx` files in `tests/testdata/` (used only by the test suite, not shipped in
the app) come from [pypzfx](https://github.com/yuejiang-nj/pypzfx) (MIT, © 2024
Yue Jiang). The Prism importer itself (`src/lib/pzfx.ts`) was written from the
`.pzfx` format as documented by pypzfx; it shares no code with it.

## Design references (clean-room, nothing ported)

Two product designs informed features implemented from scratch in Titer's
own words and code; no source code or text was copied from either, so there
is no license text to preserve for them:

- **Variance** (GPL-or-later) — its Copy-Methods / narrative-results idea
  (one-click methods sentence with the test, statistic, degrees of freedom,
  exact P value, effect size with confidence interval, and assumption
  checks) adapted as `src/lib/copy-methods.ts` (seq 942).
- **Dioptra** (MIT, core) — its APA-style results-sheet formatting
  (two-decimal statistics, exact `p` to three decimals with `p < .001`
  below that) as the formatting reference for the same module. The
  separate Dioptra Lab crate was not used or ported, and no Dioptra file
  (with or without its MIT header) is included in this repository.

## Adapted code: Graphitix formula engine

Titer's A1 cell-formula engine (`src/lib/formula-engine.ts`, seq 944) is a
TypeScript rewrite adapted from Graphitix's `js/shared/formulaEngine.js`
([github.com/michelwassef/Graphitix](https://github.com/michelwassef/Graphitix)
at commit `6cd6fe88f7b9cd31f741fef3007a01912e0b64fa`), used under the MIT
License:

> MIT License
>
> Copyright (c) 2026 Michel Wassef
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to
> deal in the Software without restriction, including without limitation the
> rights to use, copy, modify, merge, publish, distribute, sublicense, and/or
> sell copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in
> all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
> FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
> IN THE SOFTWARE.

Graphitix's vendored xlsx/pako blobs and test fixtures were not ported.

## Design references (ideas only, no code carried over)

The converter CLI's import loss report (`converter/src/loss-report.ts`, seq 945) —
which sorts every imported item into transferred / regenerated / dropped and
collects the warnings needing review — follows the loss-note reporting idea of
the public MIT-licensed Dioptra and Curvebook Prism importers. It was
reimplemented independently over Titer's own importer/writer report shapes;
no code from those projects is included, and no code was ported from them.
## Design adaptation

Check-in-R (seq 941, `src/lib/checkin-r.ts`) adapts the design of Variance's
`variance-rexport` crate — an analysed-data CSV (UTF-8 with BOM) plus a
commented R script that recomputes the analysis in base R and prints a
side-by-side comparison against the host application's values — from
[maximedeprince/variance](https://github.com/maximedeprince/variance) at
commit `880a45f342d5facd24ee2bc08427fcdd26785c01` ("Prepare Variance v0.4.0
(#9)"), GPL-3.0. The Titer implementation is original code written for Titer's
result types and shares no code with Variance; generated scripts carry this
attribution in their header.

## Source code

Helix's source code is the mickaphd/Helix repository on GitHub. The source code of R is at
<https://cran.r-project.org/sources.html>, and that of webR (including how its binaries are
built) at <https://github.com/r-wasm/webr>.

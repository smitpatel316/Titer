/// <reference types="node" />
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { InMemoryFlowStore } from "../../src/flow/store";
import {
  countPopulatedDatasets,
  inferGuidanceFromTable,
  parseGuidanceAnswers,
  pruneGuidanceAnswers,
  recommendTests,
  visibleGuidanceQuestions,
  type GuidanceAnswers,
} from "../../src/lib/guidance";
import { WHAT_S_NEW } from "../../src/lib/whats-new";
import { conclusionOf } from "../../src/stats/report/conclusion";
import { setColumnWidths } from "../../src/views/tables/table-data";
import { formatProjectReportMarkdown } from "../../src/lib/project-report";
import { parseDrawingTransfer, serializeDrawingTransfer } from "../../src/lib/layout-objects";
import { executeRecommendTests } from "../../src/store/mcp-dispatch-project";
import type { JobDeps } from "../../src/store/mcp-dispatch-types";
import {
  analysisTypesOfferedForTable,
  pickerValueForAnalysis,
  tableTypesSupportingAnalysis,
} from "../../src/views/analyses";
import { readRustMainSource, readRustMcpSource } from "../rust-source";
import type { CheckRegistrar } from "./types";

export function registerTrackChecks(check: CheckRegistrar): void {
  check("test-advisor: guided statistical test advisor UI wired to guidance.ts, menu, New Analysis picker, and launcher", () => {
    deepStrictEqual(
      visibleGuidanceQuestions({}).map((q) => q.id),
      ["goal"],
      "only the goal question appears before a goal is chosen",
    );
    deepStrictEqual(
      visibleGuidanceQuestions({ goal: "compare", outcome: "continuous", groups: 2 }).map((q) => q.id),
      ["goal", "outcome", "groups", "methodComparison", "design", "distribution"],
      "compare two continuous groups walks through method comparison, design, and distribution",
    );
    deepStrictEqual(
      visibleGuidanceQuestions({ goal: "compare", outcome: "continuous", groups: 2, methodComparison: true }).map((q) => q.id),
      ["goal", "outcome", "groups", "methodComparison"],
      "method comparison hides design and distribution questions once selected",
    );
    deepStrictEqual(
      visibleGuidanceQuestions({ goal: "compare", outcome: "continuous", groups: "many" }).map((q) => q.id),
      ["goal", "outcome", "groups", "factors", "design", "distribution"],
    );
    deepStrictEqual(
      visibleGuidanceQuestions({ goal: "compare", outcome: "categorical", groups: 1 }).map((q) => q.id),
      ["goal", "outcome", "groups", "categories"],
    );
    deepStrictEqual(
      visibleGuidanceQuestions({ goal: "compare", outcome: "time-to-event" }).map((q) => q.id),
      ["goal", "outcome"],
    );
    deepStrictEqual(
      visibleGuidanceQuestions({ goal: "associate" }).map((q) => q.id),
      ["goal", "methodComparison", "binaryOutcome"],
    );
    deepStrictEqual(
      visibleGuidanceQuestions({ goal: "predict", outcome: "categorical", binaryOutcome: false }).map((q) => q.id),
      ["goal", "outcome", "binaryOutcome"],
    );
    // Predictors appear only once the outcome is known to be yes/no —
    // while binaryOutcome is unanswered there is no model yet, so the
    // flow must not present predictors as settled.
    deepStrictEqual(
      visibleGuidanceQuestions({ goal: "predict", outcome: "categorical" }).map((q) => q.id),
      ["goal", "outcome", "binaryOutcome"],
      "predict + categorical, binaryOutcome unanswered: no predictors question yet",
    );
    deepStrictEqual(
      visibleGuidanceQuestions({ goal: "predict", outcome: "categorical", binaryOutcome: true }).map((q) => q.id),
      ["goal", "outcome", "binaryOutcome", "predictors"],
      "predict + categorical + yes/no: predictors question appears",
    );
    deepStrictEqual(
      visibleGuidanceQuestions({ goal: "compare", outcome: "count", groups: 2 }).map((q) => q.id),
      ["goal", "outcome", "groups"],
      "compare + count asks only the groups question",
    );
    // A nested design (inferred from a Nested table) stays selectable so
    // it survives pruning, and hides the distribution question.
    const nestedQuestions = visibleGuidanceQuestions({
      goal: "compare",
      outcome: "continuous",
      groups: 2,
      design: "nested",
    });
    deepStrictEqual(
      nestedQuestions.map((q) => q.id),
      ["goal", "outcome", "groups", "methodComparison", "design"],
      "nested design: no distribution question",
    );
    ok(
      nestedQuestions.find((q) => q.id === "design")?.options.some((o) => o.value === "nested"),
      "nested design remains among the design options once inferred",
    );
    deepStrictEqual(
      visibleGuidanceQuestions({ goal: "curve" }).map((q) => q.id),
      ["goal", "curveKind"],
    );
    for (const goal of ["survival", "distribution", "reduce"] as const) {
      ok(visibleGuidanceQuestions({ goal }).some((q) => q.id === "goal"));
    }
    const pruned = pruneGuidanceAnswers({
      goal: "curve",
      curveKind: "dose-response",
      outcome: "continuous",
      groups: 2,
      distribution: "gaussian",
    });
    deepStrictEqual(pruned, { goal: "curve", curveKind: "dose-response" }, "switching goal prunes stale branch answers");
    // Pruning checks option values, not just question ids: a design the
    // new branch doesn't offer must not survive into it.
    deepStrictEqual(
      pruneGuidanceAnswers({
        goal: "compare",
        outcome: "continuous",
        groups: 2,
        design: "repeated",
        distribution: "gaussian",
      }),
      { goal: "compare", outcome: "continuous", groups: 2, distribution: "gaussian" },
      "groups many → 2 drops the repeated design (it would otherwise read as paired)",
    );
    deepStrictEqual(
      pruneGuidanceAnswers({
        goal: "compare",
        outcome: "continuous",
        groups: "many",
        factors: 1,
        design: "paired",
        distribution: "gaussian",
      }),
      { goal: "compare", outcome: "continuous", groups: "many", factors: 1, distribution: "gaussian" },
      "groups 2 → many drops the paired design",
    );
    deepStrictEqual(
      pruneGuidanceAnswers({ goal: "distribution", groups: "many" }),
      { goal: "distribution" },
      "groups \"many\" does not survive into the distribution branch (only 1 or 2 offered)",
    );
    // Boolean and number option values survive pruning exactly.
    deepStrictEqual(
      pruneGuidanceAnswers({ goal: "associate", methodComparison: false, binaryOutcome: true }),
      { goal: "associate", methodComparison: false, binaryOutcome: true },
      "boolean answers (including false) survive pruning",
    );
    deepStrictEqual(
      pruneGuidanceAnswers({ goal: "compare", outcome: "continuous", groups: 2, design: "nested" }),
      { goal: "compare", outcome: "continuous", groups: 2, design: "nested" },
      "an inferred nested design survives pruning",
    );
    deepStrictEqual(
      pruneGuidanceAnswers({
        goal: "compare",
        outcome: "continuous",
        groups: "many",
        factors: 2,
        design: "nested",
        distribution: "gaussian",
      }),
      { goal: "compare", outcome: "continuous", groups: "many", design: "nested" },
      "nested many-groups drops the inapplicable factors and distribution answers",
    );

    strictEqual(pickerValueForAnalysis("anova"), "compare-many-groups");
    strictEqual(pickerValueForAnalysis("kruskal-wallis"), "compare-many-groups");
    strictEqual(pickerValueForAnalysis("rm-anova"), "compare-many-groups");
    strictEqual(pickerValueForAnalysis("friedman"), "compare-many-groups");
    strictEqual(pickerValueForAnalysis("survival"), "survival");
    // Nonlinear regression is a direct picker entry (XY, Multiple), so the
    // advisor launches it as itself — not through the "interpolate" meta
    // entry, whose wizard is the standard-curve flow.
    strictEqual(pickerValueForAnalysis("nonlinear-regression"), "nonlinear-regression");
    ok(tableTypesSupportingAnalysis("survival").includes("survival"));
    ok(tableTypesSupportingAnalysis("survival").includes("multiple"));
    ok(tableTypesSupportingAnalysis("chi-square").includes("contingency"));
    // The catalog query is data-less, so the row-band-gated three-way ANOVA
    // still names its supporting table type instead of none.
    deepStrictEqual(tableTypesSupportingAnalysis("three-way-anova"), ["grouped"]);

    const dialog = readFileSync("src/components/test-advisor-dialog.tsx", "utf8");
    ok(dialog.includes("visibleGuidanceQuestions"), "advisor dialog uses branch question helper");
    ok(dialog.includes("recommendTests"), "advisor dialog uses guidance decision engine");
    ok(dialog.includes("pickerValueForAnalysis"), "advisor dialog launches through analysis picker mapping");
    ok(
      dialog.includes("Answer the remaining question"),
      "advisor dialog distinguishes an unanswered question from having no model for the combination",
    );
    ok(dialog.includes("useStartAnalysis"), "advisor dialog opens analysis wizard / runs test via useStartAnalysis");

    const menu = readFileSync("src/app-menu.ts", "utf8");
    ok(menu.includes("Which test should I run?"), "Analyze menu exposes the test advisor");
    ok(menu.includes('kind: "test-advisor"'), "Analyze menu opens the test-advisor selector");

    const shell = readFileSync("src/components/app-shell.tsx", "utf8");
    ok(shell.includes("<TestAdvisorDialog />"), "app shell mounts TestAdvisorDialog");
    ok(shell.includes('kind: "test-advisor"'), "New Analysis modal offers Which test should I run shortcut");

    const store = readFileSync("src/store/use-project-store.tsx", "utf8");
    ok(store.includes('{ kind: "test-advisor"; tableId?: string }'), "store Selector includes test-advisor");
  });

  check("ai-chat-tools-openai-gemini: OpenAI, Google Gemini, and OpenAI-compat hosted tool checks dispatch through list_hosted_tool_models", () => {
    const providerRs = readFileSync("src-tauri/src/ai_provider.rs", "utf8");
    ok(providerRs.includes("list_openai_compat_tool_models("), "OpenAI-compatible providers share list_openai_compat_tool_models");
    ok(providerRs.includes("AiProvider::OpenAi => list_openai_tool_models"), "OpenAI tool support dispatches through list_hosted_tool_models");
    ok(providerRs.includes("AiProvider::Gemini => list_gemini_tool_models"), "Gemini tool support dispatches through list_hosted_tool_models");
    for (const p of ["DeepSeek", "Qwen", "Kimi", "Glm", "Muse"]) {
      ok(providerRs.includes(`AiProvider::${p}`), `${p} must dispatch through list_hosted_tool_models`);
    }
    ok(providerRs.includes("bearer_auth(api_key)"), "OpenAI tool lookup authenticates with Bearer token");
    ok(providerRs.includes('"x-goog-api-key"'), "Gemini tool lookup authenticates with x-goog-api-key");
    ok(providerRs.includes("openai_tool_models_come_from_the_models_list"), "OpenAI tool check has mock HTTP unit tests");
    ok(providerRs.includes("gemini_tool_models_come_from_the_models_list"), "Gemini tool check has mock HTTP unit tests");
    ok(providerRs.includes("openai_compat_providers_tool_models_dispatch"), "OpenAI-compatible providers have mock HTTP unit tests");
  });

  check("track 3: ESLint enforces 0 warnings and promotes hooks/a11y rules to error", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { scripts?: { lint?: string } };
    ok(pkg.scripts?.lint?.includes("--max-warnings 0"), "package.json lint script must enforce --max-warnings 0");
    const eslintCfg = readFileSync("eslint.config.mjs", "utf8");
    for (const rule of [
      "react-hooks/exhaustive-deps",
      "jsx-a11y/click-events-have-key-events",
      "jsx-a11y/no-static-element-interactions",
      "jsx-a11y/no-noninteractive-element-interactions",
      "jsx-a11y/interactive-supports-focus",
    ]) {
      ok(eslintCfg.includes(`"${rule}": "error"`), `eslint.config.mjs must enforce ${rule} as error`);
    }
    ok(existsSync("tests/ui/dialogs-a1y.spec.ts"), "keyboard dialog accessibility Playwright spec must exist");
  });

  check("track 5: flow_get_base_column is registered in main.rs and CI enforces clippy -D warnings", () => {
    const mainRs = readRustMainSource();
    ok(
      mainRs.includes("flow_store::flow_get_base_column"),
      "main.rs must register flow_store::flow_get_base_column so src/flow/store.ts IPC calls work",
    );
    const release = readFileSync(".github/workflows/release.yml", "utf8");
    ok(
      release.includes("cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings"),
      "release.yml must enforce cargo clippy --all-targets -- -D warnings on src-tauri",
    );
  });

  check("track 6: Vite config, plugin loader wiring, and heavy UI subtrees code-split cleanly", () => {
    const vite = readFileSync("vite.config.ts", "utf8");
    ok(
      vite.includes('./scripts/inline-plugin-isolation.ts"'),
      "vite.config.ts must import inline-plugin-isolation with an explicit .ts extension",
    );
    const wiring = readFileSync("src/marketplace/wiring.ts", "utf8");
    ok(
      !wiring.includes('await import("../plugins/loader")') && wiring.includes('from "../plugins/loader"'),
      "src/marketplace/wiring.ts must statically import ../plugins/loader without an ineffective dynamic import",
    );
    const inspector = readFileSync("src/components/inspector.tsx", "utf8");
    ok(
      inspector.includes("React.lazy") && inspector.includes('import("./ai-chat-panel")'),
      "inspector.tsx must lazy-load AiChatPanel",
    );
    const shell = readFileSync("src/components/app-shell.tsx", "utf8");
    ok(
      shell.includes("React.lazy") && shell.includes('import("./terminal-panel")'),
      "app-shell.tsx must lazy-load TerminalPanel",
    );
    const workspace = readFileSync("src/components/workspace.tsx", "utf8");
    for (const mod of ["gallery-view", "analysis-view", "graph-view", "figure-view", "sample-view"]) {
      ok(workspace.includes("React.lazy") && workspace.includes(mod), `workspace.tsx must lazy-load ${mod}`);
    }
  });

  check("track 7: decomposed TS modules and modular checks directory exist with expected exports", () => {
    for (const path of [
      "src/stats/xy/nonlinear-models.ts",
      "src/stats/xy/nonlinear-options.ts",
      "src/lib/project-file-params.ts",
      "src/store/project-tabs.ts",
      "tests/checks/types.ts",
      "tests/checks/tracks.ts",
      "tests/checks/ai-chat.ts",
    ]) {
      ok(existsSync(path), `modular file must exist: ${path}`);
    }
    const fit = readFileSync("src/stats/xy/nonlinear-fit.ts", "utf8");
    ok(fit.includes('from "./nonlinear-models"') && fit.includes('from "./nonlinear-options"'));
    const projectFile = readFileSync("src/lib/project-file.ts", "utf8");
    ok(projectFile.includes('from "./project-file-params"') && projectFile.includes("export { PARAM_KEYS_BY_ANALYSIS, validateAnalysisParams }"));
    const store = readFileSync("src/store/use-project-store.tsx", "utf8");
    ok(store.includes('from "./project-tabs"') && store.includes("createTabsMachine"));
  });

  check("track 8: Flow getBaseColumn returns compensated untransformed data and AnalysisWizard Playwright spec exists", async () => {
    const flowStore = new InMemoryFlowStore();
    await flowStore.loadSample(
      "s1",
      [new Float32Array([100, 200, 300, 400]), new Float32Array([200, 400, 600, 800])],
      ["FL1-A", "FL2-A"],
    );
    await flowStore.applyCompensation("s1", {
      fluorochromes: ["FL1-A", "FL2-A"],
      matrix: [
        [1.0, 0.2],
        [0.05, 1.0],
      ],
      source: "manual",
    });
    const compBase = await flowStore.getBaseColumn("s1", "FL1-A");
    ok(compBase !== null && Math.abs(compBase[0] - 100) > 1, "compensated base column should differ from raw");

    await flowStore.applyTransform("s1", "FL1-A", {
      parameter: "FL1-A",
      kind: "log",
      params: { T: 262144, M: 4.5, base: 10, floor: 0 },
    });
    const afterTransformBase = await flowStore.getBaseColumn("s1", "FL1-A");
    const readable = await flowStore.getColumn("s1", "FL1-A");
    deepStrictEqual(afterTransformBase, compBase, "getBaseColumn must stay untransformed compensated data");
    ok(
      readable !== null && afterTransformBase !== null && readable[0] !== afterTransformBase[0],
      "getColumn must reflect the log display transform while getBaseColumn remains untransformed",
    );

    const rustFlow = readFileSync("src-tauri/src/flow_store.rs", "utf8");
    ok(
      rustFlow.includes("base_column_reflects_compensation_without_display_transform"),
      "flow_store.rs must test base_column vs readable_column",
    );
    ok(existsSync("tests/ui/analysis-wizard.spec.ts"), "AnalysisWizard Playwright spec must exist");
  });

  check("track 9: release version metadata and What's New entry are synchronized on 2.24.0", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
    const ver = pkg.version;
    strictEqual(ver, "2.24.0", "package.json must be bumped to 2.24.0");
    const lock = JSON.parse(readFileSync("package-lock.json", "utf8")) as {
      version: string;
      packages: { "": { version: string } };
    };
    strictEqual(lock.version, ver, "package-lock.json version must match package.json version");
    strictEqual(
      lock.packages[""]?.version,
      ver,
      "package-lock.json root package version must match package.json version",
    );
    const cargoToml = readFileSync("src-tauri/Cargo.toml", "utf8");
    ok(cargoToml.includes(`version = "${ver}"`), "Cargo.toml must match package.json version");
    const cff = readFileSync("CITATION.cff", "utf8");
    ok(cff.includes(`version: ${ver}`), "CITATION.cff must match package.json version");
    // Sweep 175 E11: exact 2.23.0 CITATION pin (was 2.22.0-era bounds).
    strictEqual(ver, "2.23.0");
    ok(cff.includes("version: 2.23.0"), "CITATION.cff version must be exactly 2.23.0");
    ok(cff.includes("date-released: 2026-12-25"),
      "CITATION.cff date-released must be exactly 2026-12-25");
    // Sweep 144: 2.14.0 published 2026-12-19; the bump left the
    // 2.13.0 date (2026-12-18) in place. Sweep 167: the same slip
    // again — 2.17.0 merged 2026-12-23 still carrying 2.16.0's
    // 2026-12-22 date. Renaming the version without rolling the
    // date must fail. Sweep 170: this comment refreshed to match
    // the code below for 2.18.0 — the date is not the previous
    // (2.17.0) release's 2026-12-23 and is on/after 2026-12-24,
    // the 2.18.0 publish date the assertions name.
    const cffDate = cff.match(/^date-released: (\d{4}-\d{2}-\d{2})$/m)?.[1];
    ok(cffDate !== undefined, "CITATION.cff must carry a date-released");
    ok(
      cffDate !== "2026-12-24",
      "CITATION.cff date must not be the 2.19.0 release date (2.22.0 ships 2026-12-25, same day as 2.20.0/2.21.0)",
    );
    ok(
      cffDate !== undefined && cffDate >= "2026-12-25",
      "CITATION.cff date must be on/after the 2.22.0 publish date",
    );
    const cffParsed = cffDate === undefined ? Number.NaN : Date.parse(`${cffDate}T00:00:00Z`);
    ok(
      !Number.isNaN(cffParsed) && new Date(cffParsed).toISOString().slice(0, 10) === cffDate,
      "CITATION.cff date-released must be a valid calendar date",
    );
    // Sweep 167 docs-truth: #516 leaves the first-run notice
    // unsettled when persisting the choice fails, so it shows
    // again next launch — privacy.md must not promise once/never
    // again unconditionally.
    const privacy = readFileSync("docs/privacy.md", "utf8");
    ok(
      privacy.includes("If") && privacy.includes("saving your choice fails"),
      "docs/privacy.md must qualify the notice promise on a failed save",
    );
    ok(
      privacy.includes("shows it again next launch"),
      "docs/privacy.md must say a failed save re-shows the notice next launch",
    );
    ok(
      !privacy.includes("The first-run notice appears once. Keeping"),
      "docs/privacy.md must not claim the notice appears once unconditionally",
    );
    ok(
      !privacy.includes("settles it forever; Titer never"),
      "docs/privacy.md must not claim the notice settles forever unconditionally",
    );
    // Sweep 170: the intro called it a "one-time notice"
    // unconditionally, contradicting the qualified re-show wording
    // above (a failed save shows it again next launch). Ban the
    // phrase itself, not just the two exact strings above.
    ok(
      !privacy.includes("one-time notice"),
      "docs/privacy.md must not call the first-run notice one-time unconditionally",
    );
    strictEqual(WHAT_S_NEW[0]?.version, ver, "WHAT_S_NEW newest entry must match package.json version");
    ok(WHAT_S_NEW.some((entry) => entry.version === "2.17.0"), "WHAT_S_NEW must include 2.17.0 release notes");
    // Sweep 118: the sigPairs fix prunes a surviving graph when its
    // linked ANALYSIS is deleted — the note said "when a graph is
    // deleted", the one scenario the fix does nothing in.
    const entry2039 = WHAT_S_NEW.find((entry) => entry.version === "2.0.39");
    ok(
      entry2039?.items.some((item) => item.includes("significance-pair cleanup when a linked analysis is deleted")),
      "2.0.39 What's New must name the sigPairs cleanup trigger correctly",
    );
    // Sweep 117: the site source of truth must name the same version
    // — 2.0.38 shipped while site/index.html still linked every
    // download to 2.0.37, and no pin read the file.
    const site = readFileSync("site/index.html", "utf8");
    ok(site.includes(`Version ${ver}`), "site/index.html intro must name the package.json version");
    // Sweep 118: every download surface, not just the Mac card — a
    // bump that updated intro+Mac and left Windows/Linux/Intel (or
    // the release-notes tag link) stale passed this pin.
    for (const asset of [
      `releases/tag/v${ver}`,
      `releases/download/v${ver}/Titer-${ver}-aarch64.dmg`,
      `releases/download/v${ver}/Titer-${ver}-x64.dmg`,
      `releases/download/v${ver}/Titer-${ver}-windows-x64.exe`,
      `releases/download/v${ver}/Titer-${ver}-linux.AppImage`,
    ]) {
      ok(site.includes(asset), `site/index.html must link ${asset}`);
    }
    // Sweep 122: presence-only includes() passes when a duplicate
    // link/label (the Intel x64 link appears twice) is left on the old
    // release — no stale versioned download/tag string may remain.
    for (const stale of site.matchAll(/releases\/(?:download|tag)\/v(\d+\.\d+\.\d+)\b/g)) {
      strictEqual(stale[1], ver, `site/index.html must not link stale release v${stale[1]}`);
    }
    for (const stale of site.matchAll(/Titer-(\d+\.\d+\.\d+)-/g)) {
      strictEqual(stale[1], ver, `site/index.html must not name stale asset Titer-${stale[1]}-…`);
    }
    // Sweep 157: README's latest Intel DMG line is a download surface
    // too — presence + stale scan like site/index.html above. Written
    // against `ver` (not a literal release) so a version bump unions
    // cleanly and this pin follows package.json.
    const readme = readFileSync("README.md", "utf8");
    ok(
      readme.includes(`releases/download/v${ver}/Titer-${ver}-x64.dmg`),
      `README.md must link the v${ver} Intel DMG`,
    );
    ok(readme.includes(`is v${ver}.`), `README.md latest-Intel line must name v${ver}`);
    for (const stale of readme.matchAll(/releases\/(?:download|tag)\/v(\d+\.\d+\.\d+)\b/g)) {
      strictEqual(stale[1], ver, `README.md must not link stale release v${stale[1]}`);
    }
    for (const stale of readme.matchAll(/Titer-(\d+\.\d+\.\d+)-/g)) {
      strictEqual(stale[1], ver, `README.md must not name stale asset Titer-${stale[1]}-…`);
    }
    // Sweep 118: Cargo.lock's titer package and the CITATION date are
    // version surfaces too (the date is pinned for shape only — a
    // today-equality pin would fail the day after the cut).
    const cargoLock = readFileSync("src-tauri/Cargo.lock", "utf8");
    ok(
      cargoLock.includes(`name = "titer"\nversion = "${ver}"`),
      "Cargo.lock titer package must match package.json version",
    );
    ok(
      /^date-released: \d{4}-\d{2}-\d{2}$/m.test(cff),
      "CITATION.cff date-released must be an ISO date",
    );
  });

  check("track 10: titer_recommend_tests MCP tool and table-aware TestAdvisor pre-fill work end to end", async () => {
    const colData = {
      columns: ["Title", "Ctrl", "Treated", "Empty"],
      rows: [
        ["R1", "10", "14", null],
        ["R2", "11", "15", ""],
      ],
    };
    strictEqual(countPopulatedDatasets("column", colData), 2, "ignores trailing empty column");
    deepStrictEqual(
      inferGuidanceFromTable("column", colData),
      { goal: "compare", outcome: "continuous", groups: 2 },
      "2-group column table infers compare/continuous/2 groups",
    );
    const groupedData = {
      columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
      rows: [["R1", "1", "2", "3", "4"]],
    };
    strictEqual(countPopulatedDatasets("grouped", groupedData), 2, "grouped counts unique group prefixes");
    deepStrictEqual(
      inferGuidanceFromTable("survival", { columns: ["Time", "Ctrl", "Drug"], rows: [["5", "1", "0"]] }),
      { goal: "survival", outcome: "time-to-event" },
      "survival table infers survival goal",
    );
    // Inferred answers must recommend tests the inferred table actually
    // offers: nested → nested tests (not t test/ANOVA), survival → the
    // group-wise Cox (not the covariate model), and a one-column
    // contingency table → chi-square (not goodness-of-fit/binomial).
    const nested2Data = {
      columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
      rows: [["R1", "1", "2", "3", "4"]],
    };
    deepStrictEqual(
      inferGuidanceFromTable("nested", nested2Data),
      { goal: "compare", outcome: "continuous", design: "nested", groups: 2 },
      "2-group nested table infers the nested design",
    );
    const nested2Recs = recommendTests(inferGuidanceFromTable("nested", nested2Data) as GuidanceAnswers);
    strictEqual(nested2Recs[0]?.analysis, "nested-t-test", "inferred nested 2-group primary is the nested t test");
    for (const r of nested2Recs)
      ok(
        analysisTypesOfferedForTable("nested", nested2Data).includes(r.analysis),
        `inferred nested recommendation ${r.analysis} must be offered on a nested table`,
      );
    const nestedManyData = {
      columns: ["Title", "A:Y1", "B:Y1", "C:Y1"],
      rows: [["R1", "1", "2", "3"]],
    };
    const nestedManyRecs = recommendTests(inferGuidanceFromTable("nested", nestedManyData) as GuidanceAnswers);
    strictEqual(nestedManyRecs[0]?.analysis, "nested-anova", "inferred nested many-group primary is nested ANOVA");
    ok(
      analysisTypesOfferedForTable("nested", nestedManyData).includes(nestedManyRecs[0]!.analysis),
      "inferred nested ANOVA must be offered on a nested table with 3+ groups",
    );
    const survivalData = { columns: ["Time", "Ctrl", "Drug"], rows: [["5", "1", "0"]] };
    for (const r of recommendTests(inferGuidanceFromTable("survival", survivalData) as GuidanceAnswers))
      ok(
        analysisTypesOfferedForTable("survival", survivalData).includes(r.analysis),
        `inferred survival recommendation ${r.analysis} must be offered on a survival table`,
      );
    const contingency1Data = {
      columns: ["Title", "Ctrl"],
      rows: [
        ["Yes", "10"],
        ["No", "5"],
      ],
    };
    const contingency1Recs = recommendTests(
      inferGuidanceFromTable("contingency", contingency1Data) as GuidanceAnswers,
    );
    strictEqual(
      contingency1Recs[0]?.analysis,
      "chi-square",
      "one-column contingency table infers the chi-square branch, not goodness-of-fit/binomial",
    );
    ok(
      analysisTypesOfferedForTable("contingency", contingency1Data).includes(contingency1Recs[0]!.analysis),
      "inferred contingency primary must be offered on a contingency table",
    );

    deepStrictEqual(
      parseGuidanceAnswers({ goal: "compare", outcome: "continuous", groups: "2", method_comparison: true }),
      { goal: "compare", outcome: "continuous", groups: 2, methodComparison: true },
      "parseGuidanceAnswers accepts string numbers and snake_case keys",
    );

    const state: ReturnType<JobDeps["getState"]> = {
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Dose Groups",
          tableType: "column",
          parentId: null,
          data: colData,
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: [] },
      activeNodeId: "t1",
      filePath: null,
      revision: 1,
      isDirty: false,
      past: [],
      future: [],
    };
    const standalone = await executeRecommendTests(
      { job_id: "j1", project_id: "p1", action: "recommend-tests", args: { goal: "survival" }, status: "queued" } as never,
      () => state,
    );
    const standaloneResult = standalone.result as {
      table: unknown;
      recommendations: { analysis: string; compatible_with_table: boolean | null }[];
    };
    strictEqual(standaloneResult.table, null);
    strictEqual(standaloneResult.recommendations[0]?.analysis, "survival");
    strictEqual(standaloneResult.recommendations[0]?.compatible_with_table, null);

    const withTable = await executeRecommendTests(
      {
        job_id: "j2",
        project_id: "p1",
        action: "recommend-tests",
        args: { goal: "compare", outcome: "continuous", groups: 2, table_id: "t1" },
        status: "queued",
      } as never,
      () => state,
    );
    const withTableResult = withTable.result as {
      table: { id: string; populated_datasets: number } | null;
      recommendations: { analysis: string; compatible_with_table: boolean | null }[];
    };
    strictEqual(withTableResult.table?.id, "t1");
    strictEqual(withTableResult.table?.populated_datasets, 2);
    strictEqual(withTableResult.recommendations[0]?.compatible_with_table, true);

    const incompatible = await executeRecommendTests(
      {
        job_id: "j3",
        project_id: "p1",
        action: "recommend-tests",
        args: { goal: "survival", table_id: "t1" },
        status: "queued",
      } as never,
      () => state,
    );
    const incompatibleResult = incompatible.result as {
      recommendations: { analysis: string; compatible_with_table: boolean | null }[];
    };
    strictEqual(incompatibleResult.recommendations[0]?.compatible_with_table, false);

    const mcp = readRustMcpSource();
    ok(mcp.includes('name = "titer_recommend_tests"'), "Rust MCP must register titer_recommend_tests");
    const dispatch = readFileSync("src/store/mcp-dispatch.ts", "utf8");
    ok(dispatch.includes('case "recommend-tests":'), "frontend dispatcher must route recommend-tests");
    const dialog = readFileSync("src/components/test-advisor-dialog.tsx", "utf8");
    ok(dialog.includes("inferGuidanceFromTable") && dialog.includes("Match table"), "TestAdvisorDialog must pre-fill from active table");
  });

  check("track 11: headless CLI defines inspect and validate subcommands in config and cli.rs", () => {
    const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")) as {
      plugins?: {
        cli?: {
          subcommands?: Record<
            string,
            { args?: { name: string; required?: boolean; multiple?: boolean; short?: string }[] }
          >;
        };
      };
    };
    const sub = conf.plugins?.cli?.subcommands ?? {};
    ok(sub.inspect, "plugins.cli must define inspect subcommand");
    ok(sub.validate, "plugins.cli must define validate subcommand");
    ok(sub.inspect.args?.some((a) => a.name === "project" && a.required), "inspect must require project arg");
    ok(sub.inspect.args?.some((a) => a.name === "json" && a.short === "j"), "inspect must accept --json / -j");
    ok(
      sub.validate.args?.some((a) => a.name === "file" && a.multiple && a.required),
      "validate must accept one or more required file args",
    );
    ok(sub.validate.args?.some((a) => a.name === "json" && a.short === "j"), "validate must accept --json / -j");

    const cli = readFileSync("src-tauri/src/cli.rs", "utf8");
    ok(cli.includes("pub fn inspect_project_file("), "cli.rs must implement inspect_project_file");
    ok(cli.includes("pub fn validate_project_file("), "cli.rs must implement validate_project_file");
    ok(cli.includes("pub fn validate_project_files("), "cli.rs must implement validate_project_files");
  });

  check("track 12: AppShell lazy-loads modal-only dialogs under React.Suspense", () => {
    const shell = readFileSync("src/components/app-shell.tsx", "utf8");
    ok(shell.includes("React.Suspense"), "app-shell.tsx must wrap lazy dialogs in React.Suspense");
    for (const mod of [
      "marketplace-dialog",
      "converter-dialog",
      "preferences-dialog",
      "ai-connections-dialog",
      "sample-size-power-dialog",
      "analysis-wizard",
      "script-dialog",
      "welcome-dialog",
    ]) {
      ok(
        shell.includes("React.lazy") && shell.includes(mod),
        `app-shell.tsx must lazy-load ${mod}`,
      );
    }
    // Mount-once-then-keep-mounted: a lazy dialog's chunk loads on first
    // open, but the dialog then stays mounted while closed so its internal
    // state (script, inputs, query, drafts) survives close/reopen.
    ok(shell.includes("everOpenedDialogs"), "app-shell.tsx must track ever-opened lazy dialogs");
    ok(shell.includes("LAZY_DIALOG_KINDS"), "app-shell.tsx must list the lazy dialog kinds it keeps mounted");
    for (const kind of [
      "script",
      "sample-size-power",
      "simulate-data",
      "marketplace",
      "remote-picker",
      "cloud-settings",
      "clone-graph",
    ]) {
      ok(
        shell.includes(`keepMounted(selector?.kind === "${kind}", "${kind}")`),
        `app-shell.tsx must keep the ${kind} dialog mounted after first open`,
      );
    }
    // CloneGraphDialog's checkbox choices have no reset-on-open, so the
    // kind must also be recorded in LAZY_DIALOG_KINDS — keepMounted alone
    // would unmount it on close and silently reset the choices.
    ok(
      shell.includes('  "clone-graph",'),
      "app-shell.tsx must list clone-graph in LAZY_DIALOG_KINDS so its checkbox choices persist across opens",
    );
    ok(shell.includes('keepMounted(regenDialogOpen, "regen-graphs")'), "app-shell.tsx must keep RegenerateGraphsDialog mounted after first open");
    ok(shell.includes("open={regenDialogOpen}"), "RegenerateGraphsDialog must take the real open flag, not a hardcoded open");
    ok(shell.includes('keepMounted(welcomeOpen, "welcome")'), "app-shell.tsx must keep WelcomeDialog mounted after first open");
    ok(shell.includes("open={welcomeOpen}"), "WelcomeDialog must take the real open flag, not a hardcoded open");
    const sampleSize = readFileSync("src/components/sample-size-power-dialog.tsx", "utf8");
    ok(sampleSize.includes("}, [result, open]);"), "SampleSizePowerDialog must re-plot its kept result into the recreated chart div on reopen");
  });

  check("track 13: Rust --all-targets clippy gate is enforced and Playwright fixtures avoid duplicate roots or missing Tauri callbacks", () => {
    // Seq 739: clippy -D warnings must be enforced on ALL THREE crates in
    // release.yml, not just src-tauri — broker/feedback-server fixes were
    // unenforced and could regress silently. Pre-fix FAIL: release.yml
    // had no broker/feedback-server clippy step at all.
    const release = readFileSync(".github/workflows/release.yml", "utf8");
    for (const crate of ["src-tauri", "broker", "feedback-server"]) {
      ok(
        release.includes(`cargo clippy --locked --manifest-path ${crate}/Cargo.toml --all-targets -- -D warnings`),
        `release.yml must enforce cargo clippy --all-targets -- -D warnings on ${crate}`,
      );
    }
    // Seq 739 (seq 736 widening): the toolchain must be pinned, never
    // floating @stable — a new stable clippy lint must surface on a
    // deliberate pin bump, not first at tag time. Pre-fix FAIL: every
    // job used dtolnay/rust-toolchain@stable.
    ok(
      !/uses:\s*dtolnay\/rust-toolchain@stable/.test(release),
      "release.yml must not float dtolnay/rust-toolchain@stable (pin the toolchain)",
    );
    const toolchainPins = [...release.matchAll(/uses:\s*dtolnay\/rust-toolchain@(\S+)/g)].map((m) => m[1]);
    ok(toolchainPins.length > 0, "release.yml must install the Rust toolchain via dtolnay/rust-toolchain");
    ok(
      toolchainPins.every((pin) => /^\d+\.\d+\.\d+$/.test(pin)),
      `release.yml toolchain must be pinned to an exact version (found: ${toolchainPins.join(", ")})`,
    );
    // Seq 740: the zero-error guard is the shared auto-fixture, and every
    // spec must go through it. Pre-fix FAIL: no tests/ui/fixtures.ts,
    // specs imported @playwright/test directly, pageerror guards covered
    // only a handful of tests, and nothing guarded console.error.
    ok(existsSync("tests/ui/fixtures.ts"), "shared zero-error Playwright fixture tests/ui/fixtures.ts must exist");
    const fixtures = readFileSync("tests/ui/fixtures.ts", "utf8");
    ok(fixtures.includes('page.on("pageerror"'), "fixtures.ts must guard pageerror for every test");
    ok(
      fixtures.includes('page.on("console"') && fixtures.includes('msg.type() === "error"'),
      "fixtures.ts must guard console.error for every test",
    );
    ok(fixtures.includes("{ auto: true }"), "the zero-error fixture must be auto (no spec can opt out by omission)");
    const specFiles = readdirSync("tests/ui").filter((f) => f.endsWith(".spec.ts"));
    ok(specFiles.length > 0, "tests/ui must contain Playwright specs");
    for (const spec of specFiles) {
      const source = readFileSync(`tests/ui/${spec}`, "utf8");
      ok(
        source.includes('from "./fixtures"'),
        `${spec} must import test/expect from ./fixtures (the zero-error guard), not @playwright/test`,
      );
      ok(
        !source.includes('from "@playwright/test"'),
        `${spec} must not import from @playwright/test directly (that bypasses the zero-error guard)`,
      );
    }
    ok(existsSync("tests/ui/mock-ai-transport.ts"), "pure MockAiTransport fixture module must exist");
    const appShellFixture = readFileSync("tests/ui/ai-chat-appshell-fixture.tsx", "utf8");
    ok(
      appShellFixture.includes('./mock-ai-transport"') && !appShellFixture.includes('./ai-chat-fixture"'),
      "ai-chat-appshell-fixture.tsx must import MockAiTransport from ./mock-ai-transport without mounting ai-chat-fixture's createRoot",
    );
    const projectDialogsSpec = readFileSync("tests/ui/project-dialogs.spec.ts", "utf8");
    ok(
      projectDialogsSpec.includes("transformCallback") && projectDialogsSpec.includes("metadata"),
      "project-dialogs.spec.ts Tauri mock must provide transformCallback and metadata",
    );
  });

  check("track 14: Playwright specs cover SampleSizePowerDialog, TableDataExportDialog, GraphView, and FigureView", () => {
    for (const file of [
      "tests/ui/power-and-export.html",
      "tests/ui/power-and-export-fixture.tsx",
      "tests/ui/power-and-export.spec.ts",
      "tests/ui/graph-and-figure.html",
      "tests/ui/graph-and-figure-fixture.tsx",
      "tests/ui/graph-and-figure.spec.ts",
    ]) {
      ok(existsSync(file), `Track 14 Playwright fixture/spec must exist: ${file}`);
    }
    ok(
      readFileSync("tests/ui/power-and-export.spec.ts", "utf8").includes("pageerror"),
      "power-and-export.spec.ts must assert zero pageerrors",
    );
    ok(
      readFileSync("tests/ui/graph-and-figure.spec.ts", "utf8").includes("pageerror"),
      "graph-and-figure.spec.ts must assert zero pageerrors",
    );
  });

  check("track 15: format-sections submodules and checks/cli.ts exist with barrel re-exports", () => {
    for (const file of [
      "src/views/graphs/format-sections-shared.tsx",
      "src/views/graphs/format-sections-stats.tsx",
      "src/views/graphs/format-sections-data.tsx",
      "src/views/graphs/format-sections-style.tsx",
      "tests/checks/cli.ts",
    ]) {
      ok(existsSync(file), `modular file must exist: ${file}`);
    }
    const barrel = readFileSync("src/views/graphs/format-sections.tsx", "utf8");
    ok(barrel.includes("./format-sections-shared") && barrel.includes("./format-sections-stats") && barrel.includes("./format-sections-data") && barrel.includes("./format-sections-style"), "format-sections.tsx must re-export all 4 section modules");
    const checks = readFileSync("tests/checks.ts", "utf8");
    ok(checks.includes("registerCliChecks(check)"), "tests/checks.ts must invoke registerCliChecks");
    // Seq 741: ROADMAP track 15 must not claim the mcp/tests.rs split it
    // never delivered, its line counts must be the real ones (each was
    // off by one), and the dropped split must live in a planned track.
    // Pre-fix FAIL: track 15 said "(Completed)" with no mention of
    // mcp/tests.rs and counts 8/178/962/673/505/123.
    const roadmap = readFileSync("ROADMAP.md", "utf8");
    const track15 = roadmap.slice(roadmap.indexOf("## Track 15"), roadmap.indexOf("## Track 16"));
    ok(track15.includes("mcp/tests.rs"), "ROADMAP track 15 must name the dropped mcp/tests.rs split");
    ok(
      track15.includes("NOT delivered") && track15.includes("Track 20"),
      "ROADMAP track 15 must re-scope the mcp/tests.rs split to Track 20, not claim it",
    );
    // Sweep 117: count the files, don't just assert the strings —
    // the seq-720 merge grew two modules after seq 741 corrected the
    // counts, and a string-only pin passed while the claim was false.
    const lineCount = (path: string) => readFileSync(path, "utf8").split("\n").length - 1;
    for (const [path, label] of [
      ["src/views/graphs/format-sections.tsx", "barrel"],
      ["src/views/graphs/format-sections-shared.tsx", "shared"],
      ["src/views/graphs/format-sections-stats.tsx", "stats"],
      ["src/views/graphs/format-sections-data.tsx", "data"],
      ["src/views/graphs/format-sections-style.tsx", "style"],
      ["tests/checks/cli.ts", "cli"],
    ] as const) {
      const lines = lineCount(path);
      // Sweep 118: anchor the count to its filename — anywhere-in-
      // slice matching lets one module's count satisfy another's pin
      // when the numbers collide.
      const at = track15.indexOf(path);
      const near = at >= 0 ? track15.slice(at, at + 120) : "";
      ok(
        near.includes(`(${lines} L)`) || near.includes(`${lines}-line`),
        `ROADMAP track 15 ${label} line count must match ${path} (${lines} L)`,
      );
    }
    const track20 = roadmap.slice(roadmap.indexOf("## Track 20"));
    ok(
      track20.includes("src-tauri/src/mcp/tests.rs"),
      "ROADMAP Track 20 (Planned) must carry the mcp/tests.rs split scope",
    );
  });

  check("track 16: floating notes MCP tools validate args, dispatch add/update/delete, and update counts", async () => {
    const { executeAddFloatingNote, executeUpdateFloatingNote, executeDeleteFloatingNote } = await import(
      "../../src/store/mcp-graphs"
    );
    const nodes: Record<string, Record<string, unknown>> = {
      t1: { id: "t1", type: "table", name: "Data", parentId: null },
    };
    const deps = {
      getState: () => ({ nodes: nodes as never, rootOrder: ["t1"], childOrder: {}, activeNodeId: "t1" }),
      updateFloatingNotes: (id: string, nextNotes: unknown[]) => {
        if (nextNotes.length) nodes[id].floatingNotes = nextNotes;
        else delete nodes[id].floatingNotes;
      },
    };
    const added = executeAddFloatingNote(
      {
        job_id: "fn1",
        project_id: "p1",
        action: "add-floating-note",
        args: { node_id: "t1", text: "Check outlier", color: "pink" },
        status: "queued",
      } as never,
      deps as never,
    );
    const noteId = (added.result as { note_id: string }).note_id;
    ok(noteId.startsWith("note_"), "added note_id should start with note_");
    strictEqual((nodes.t1.floatingNotes as { text: string; color: string; x: number }[])[0]?.color, "pink");
    strictEqual((nodes.t1.floatingNotes as { text: string; color: string; x: number }[])[0]?.x, 24);

    executeUpdateFloatingNote(
      {
        job_id: "fn2",
        project_id: "p1",
        action: "update-floating-note",
        args: { node_id: "t1", note_id: noteId, text: "Verified outlier", color: "blue", x: 120, y: 80 },
        status: "queued",
      } as never,
      deps as never,
    );
    const updatedNote = (nodes.t1.floatingNotes as { text: string; color: string; x: number; y: number }[])[0]!;
    strictEqual(updatedNote.text, "Verified outlier");
    strictEqual(updatedNote.color, "blue");
    strictEqual(updatedNote.x, 120);
    strictEqual(updatedNote.y, 80);

    executeDeleteFloatingNote(
      {
        job_id: "fn3",
        project_id: "p1",
        action: "delete-floating-note",
        args: { node_id: "t1", note_id: noteId },
        status: "queued",
      } as never,
      deps as never,
    );
    strictEqual(nodes.t1.floatingNotes, undefined, "deleting the last note clears floatingNotes");

    // Seq 744 secondaries: an empty/whitespace note text and negative
    // sheet coordinates (the UI drag clamps at 0) are refused, on add
    // and on update alike.
    const expectThrow = (label: string, fn: () => unknown) => {
      let threw = false;
      try {
        fn();
      } catch {
        threw = true;
      }
      ok(threw, label);
    };
    const job = (action: string, args: Record<string, unknown>) =>
      ({ job_id: "fn-x", project_id: "p1", action, args, status: "queued" }) as never;
    expectThrow("add floating note must refuse empty text", () =>
      executeAddFloatingNote(job("add-floating-note", { node_id: "t1", text: "  " }), deps as never),
    );
    expectThrow("add floating note must refuse negative x", () =>
      executeAddFloatingNote(job("add-floating-note", { node_id: "t1", text: "hi", x: -1 }), deps as never),
    );
    expectThrow("update floating note must refuse empty text", () =>
      executeUpdateFloatingNote(
        job("update-floating-note", { node_id: "t1", note_id: noteId, text: "" }),
        deps as never,
      ),
    );
    expectThrow("update floating note must refuse negative y", () =>
      executeUpdateFloatingNote(
        job("update-floating-note", { node_id: "t1", note_id: noteId, y: -5 }),
        deps as never,
      ),
    );
    // Sweep 114: coordinates past the generous upper bound are refused
    // too (the overflow-hidden layer would pin the note unreachable),
    // on add and on update alike; the bound itself is accepted.
    expectThrow("add floating note must refuse x past 100000", () =>
      executeAddFloatingNote(job("add-floating-note", { node_id: "t1", text: "hi", x: 100001 }), deps as never),
    );
    expectThrow("update floating note must refuse y past 100000", () =>
      executeUpdateFloatingNote(
        job("update-floating-note", { node_id: "t1", note_id: noteId, y: 100001 }),
        deps as never,
      ),
    );
    const atBound = executeAddFloatingNote(
      job("add-floating-note", { node_id: "t1", text: "edge", x: 100000, y: 100000 }),
      deps as never,
    );
    executeDeleteFloatingNote(
      job("delete-floating-note", { node_id: "t1", note_id: (atBound.result as { note_id: string }).note_id }),
      deps as never,
    );
    // Sweep 114: a generated id that collides with a note already on
    // the sheet is regenerated, never duplicated. The stubbed random
    // sequence first yields the seeded id (note_i), then note_9.
    nodes.t1.floatingNotes = [{ id: "note_i", text: "seed", color: "yellow", x: 0, y: 0 }];
    const realRandom = Math.random;
    const sequence = [0.5, 0.25];
    Math.random = () => sequence.shift() ?? 0.75;
    try {
      const collided = executeAddFloatingNote(
        job("add-floating-note", { node_id: "t1", text: "second" }),
        deps as never,
      );
      strictEqual((collided.result as { note_id: string }).note_id, "note_9", "colliding note id must regenerate");
    } finally {
      Math.random = realRandom;
    }
    const ids = (nodes.t1.floatingNotes as { id: string }[]).map((n) => n.id);
    strictEqual(new Set(ids).size, ids.length, "note ids on a sheet must be unique");
    delete nodes.t1.floatingNotes;

    const mcp = readRustMcpSource();
    for (const name of [
      "titer_read_floating_notes",
      "titer_add_floating_note",
      "titer_update_floating_note",
      "titer_delete_floating_note",
    ]) {
      ok(mcp.includes(`name = "${name}"`), `Rust MCP must register ${name}`);
    }
    const dispatch = readFileSync("src/store/mcp-dispatch.ts", "utf8");
    for (const action of ["add-floating-note", "update-floating-note", "delete-floating-note"]) {
      ok(dispatch.includes(`case "${action}":`), `mcp-dispatch.ts must route ${action}`);
    }
    // Sweep 114: the Rust validators carry the same coordinate bound,
    // and every sheet view mounts the notes layer (figure and flow
    // sample included — the tools accept any sheet), with the add
    // button beside it. What's New says sheets, not layouts.
    ok(mcp.includes("FLOATING_NOTE_COORD_MAX: f64 = 100_000.0"), "Rust MCP must bound floating-note coordinates");
    ok(
      mcp.includes("must be a finite number between 0 and 100000"),
      "Rust floating-note coordinate error must name the bound",
    );
    for (const view of [
      "src/views/tables/table-view.tsx",
      "src/views/analyses/analysis-view.tsx",
      "src/views/graphs/graph-view.tsx",
      "src/views/figures/figure-view.tsx",
      "src/views/info/info-sheet-view.tsx",
      "src/views/flow/sample-view.tsx",
    ]) {
      const source = readFileSync(view, "utf8");
      ok(source.includes("<FloatingNotesLayer node={node} />"), `${view} must mount FloatingNotesLayer`);
      ok(source.includes("<AddFloatingNoteButton node={node} />"), `${view} must offer AddFloatingNoteButton`);
    }
    // Sweep 117: the sample sheet's unreadable-reference branch
    // mounts the layer too, so it needs its own button — a
    // source-contains pin cannot see the branch gap.
    const sampleView = readFileSync("src/views/flow/sample-view.tsx", "utf8");
    ok(
      sampleView.split("<AddFloatingNoteButton node={node} />").length - 1 >= 2,
      "sample-view must offer AddFloatingNoteButton in the error branch and the sheet",
    );
    const whatsNew = readFileSync("src/lib/whats-new.ts", "utf8");
    ok(whatsNew.includes("floating notes on your sheets"), "What's New must say floating notes are on sheets");
    ok(!whatsNew.includes("floating notes on your graphs and layouts"), "What's New must not claim layouts carry notes");
  });

  check("track 17: headless CLI defines diff subcommand in tauri.conf.json and diff_project_files in cli.rs", () => {
    const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")) as {
      plugins?: {
        cli?: {
          subcommands?: Record<string, { args?: { name: string; required?: boolean; short?: string }[] }>;
        };
      };
    };
    const diff = conf.plugins?.cli?.subcommands?.diff;
    ok(diff, "plugins.cli must define diff subcommand");
    ok(diff.args?.some((a) => a.name === "left" && a.required), "diff must require left arg");
    ok(diff.args?.some((a) => a.name === "right" && a.required), "diff must require right arg");
    ok(diff.args?.some((a) => a.name === "json" && a.short === "j"), "diff must accept --json / -j");

    const cli = readFileSync("src-tauri/src/cli.rs", "utf8");
    ok(cli.includes("pub fn diff_project_files("), "cli.rs must implement diff_project_files");
  });

  check("track 18: AppShell lazy-loads gated dialogs and document save/convert paths dynamically import prism-write", () => {
    ok(existsSync("src/lib/prism-write-report.ts"), "prism-write-report.ts must exist");
    const shell = readFileSync("src/components/app-shell.tsx", "utf8");
    for (const mod of [
      "startup-guide-dialog",
      "save-prompt-dialog",
      "template-dialog",
      "rename-dialog",
      "conflict-dialog",
      "backup-recovery-dialog",
      "convert-to-nested-dialog",
      "convert-nested-import-dialog",
      "clone-graph-dialog",
      "saved-layouts-dialog",
      "import-dialog",
    ]) {
      ok(shell.includes("React.lazy") && shell.includes(mod), `app-shell.tsx must lazy-load ${mod}`);
    }
    const grid = readFileSync("src/views/tables/grid.tsx", "utf8");
    ok(grid.includes("React.lazy") && grid.includes("import-dialog"), "grid.tsx must also lazy-load import-dialog");
    for (const file of ["src/store/use-document.ts", "src/store/mcp-document.ts", "src/components/converter-dialog.tsx"]) {
      const text = readFileSync(file, "utf8");
      ok(text.includes('import("../lib/prism-write")'), `${file} must dynamically import ../lib/prism-write`);
      ok(!text.includes('from "../lib/prism-write"'), `${file} must not statically import runtime symbols from ../lib/prism-write`);
    }
  });

  check("track 19: Playwright specs cover InfoSheetView, FloatingNotesLayer, ProjectSearch, SimulateDataDialog, and WandDialog", () => {
    for (const file of [
      "tests/ui/notes-info-search.html",
      "tests/ui/notes-info-search-fixture.tsx",
      "tests/ui/notes-info-search.spec.ts",
      "tests/ui/simulate-and-wand.html",
      "tests/ui/simulate-and-wand-fixture.tsx",
      "tests/ui/simulate-and-wand.spec.ts",
    ]) {
      ok(existsSync(file), `Track 19 Playwright fixture/spec must exist: ${file}`);
    }
    ok(readFileSync("tests/ui/notes-info-search.spec.ts", "utf8").includes("pageerror"), "notes-info-search.spec.ts must assert zero pageerrors");
    ok(readFileSync("tests/ui/simulate-and-wand.spec.ts", "utf8").includes("pageerror"), "simulate-and-wand.spec.ts must assert zero pageerrors");
  });

  check("2.0.37 release metadata: What's New covers tracks 10-17, Intel verifier defaults to the cut (seq 737)", () => {
    const entry = WHAT_S_NEW.find((e) => e.version === "2.0.37");
    ok(entry, "WHAT_S_NEW must keep the 2.0.37 entry");
    const text = entry?.items.join("\n") ?? "";
    for (const needle of ["titer_recommend_tests", "pre-fill", "titer inspect", "titer validate", "Floating notes over MCP", "titer diff"]) {
      ok(text.includes(needle), `2.0.37 What's New must mention ${needle}`);
    }
    // Advisor + OpenAI/Gemini tools shipped in 2.0.36; the 2.0.37 entry
    // must not re-announce them as new.
    ok(!text.includes("OpenAI, Google Gemini, DeepSeek"), "2.0.37 What's New must not misdate OpenAI/Gemini tool calling");
    const runner = readFileSync("tests/release-channel.ts", "utf8");
    ok(
      runner.includes('args.get("--intel-mac-version") ?? args.get("--mac-version") ?? version'),
      "release-channel --intel-mac-version must default to the cut version (Intel ships per release)",
    );
    ok(!runner.includes('?? "1.2.0"'), "release-channel must not pin the Intel build to 1.2.0");
  });

  check("sweep 114 release verifier: runner defaults to the full site-linked asset set", () => {
    const runner = readFileSync("tests/release-channel.ts", "utf8");
    ok(
      runner.includes("defaultGithubAssets(expected)"),
      "release-channel default --github-assets must come from defaultGithubAssets (Intel DMG + AppImage at the cut version)",
    );
  });

  check("sweep 113 updater: arm step re-checks the armed claim before writing the marker (seq 692)", () => {
    const updater = readFileSync("src-tauri/src/updater.rs", "utf8");
    ok(updater.includes("arm_update_helper_if_still_claimed"), "updater must arm via the claim re-check");
    ok(
      updater.includes("if armed.as_ref().map(|a| a.marker.as_path()) != Some(marker)"),
      "arm step must abort when a cancelled quit took the armed slot",
    );
  });

  check("track 20: vector-export, mcp/tests, and terminal / launch-dialog modularization are wired", () => {
    for (const file of [
      "src/lib/vector-export-color.ts",
      "src/lib/vector-export-svg.ts",
      "src/lib/vector-export-pdf.ts",
      "src/lib/vector-export-eps.ts",
      "src-tauri/src/mcp/tests/mod.rs",
      "src-tauri/src/mcp/tests/readers.rs",
      "src-tauri/src/mcp/tests/tools_and_jobs.rs",
      "src-tauri/src/mcp/tests/http_smoke.rs",
      "src-tauri/src/mcp/tests/allowlist_and_settings.rs",
      "src-tauri/src/mcp/tests/feedback_and_backup.rs",
      "tests/checks/terminal.ts",
      "tests/checks/launch-dialog.ts",
    ]) {
      ok(existsSync(file), `Track 20 module must exist: ${file}`);
    }
    ok(!existsSync("src-tauri/src/mcp/tests.rs"), "monolithic src-tauri/src/mcp/tests.rs must be removed");
    const barrel = readFileSync("src/lib/vector-export.ts", "utf8");
    for (const sub of [
      "./vector-export-color",
      "./vector-export-svg",
      "./vector-export-pdf",
      "./vector-export-eps",
    ]) {
      ok(barrel.includes(sub), `src/lib/vector-export.ts barrel must re-export ${sub}`);
    }
    const checksSrc = readFileSync("tests/checks.ts", "utf8");
    ok(checksSrc.includes("registerTerminalChecks(check)"), "tests/checks.ts must call registerTerminalChecks(check)");
    ok(checksSrc.includes("registerLaunchDialogChecks(check)"), "tests/checks.ts must call registerLaunchDialogChecks(check)");
  });

  check("track 21: shared clone/naming, plugin error, curve coef, and clipboard helpers are consolidated", async () => {
    const { deepCopy, uniqueName } = await import("../../src/lib/clone-utils");
    const { isRecord, plainError } = await import("../../src/plugins/errors");
    const { coef } = await import("../../src/views/graphs/plot-helpers");
    const { copyTextToClipboard } = await import("../../src/lib/clipboard-text");

    const orig = { nested: [1, 2] };
    const copy = deepCopy(orig);
    copy.nested.push(3);
    strictEqual(orig.nested.length, 2, "deepCopy must decouple nested arrays");
    strictEqual(deepCopy(undefined), undefined, "deepCopy preserves undefined");
    strictEqual(uniqueName("Fit", ["Other"]), "Fit");
    strictEqual(uniqueName("Fit", ["Fit", "Fit 2"]), "Fit 3");
    strictEqual(plainError("boom").message, "boom");
    ok(isRecord({ a: 1 }) && !isRecord(null) && !isRecord([]), "isRecord matches plain objects only");
    strictEqual(coef([{ term: "Slope", estimate: 2.5 } as never], "Slope"), 2.5);
    ok(Number.isNaN(coef([], "Missing")), "coef returns NaN when absent");
    strictEqual(typeof copyTextToClipboard, "function");
  });

  check("track 22: info sheet constants and notes are searchable with #i filter across both search engines", async () => {
    const { parseQuery, searchProject } = await import("../../src/lib/search");
    const { searchProject: searchSidebar } = await import("../../src/lib/project-search");
    const parsed = parseQuery("#i dose");
    deepStrictEqual(parsed.filters, ["i"]);
    strictEqual(parsed.text, "dose");

    const nodes = {
      t1: {
        id: "t1",
        type: "table",
        name: "Assay Data",
        parentId: null,
        data: { columns: ["Title", "Value"], rows: [["r1", "42"]] },
      },
      i1: {
        id: "i1",
        type: "info",
        name: "Plate Protocol",
        parentId: null,
        info: {
          constants: [{ id: "c1", name: "Compound", value: "Erlotinib 10 nM" }],
          notes: "Incubate overnight at 37 C",
        },
      },
    } as never;

    const byName = searchProject(nodes, ["t1", "i1"], "Compound");
    ok(byName.some((h) => h.nodeId === "i1" && h.where === "Constant name"), "finds constant name");
    const byVal = searchProject(nodes, ["t1", "i1"], "Erlotinib");
    ok(byVal.some((h) => h.nodeId === "i1" && h.where === "Constant (Compound)"), "finds constant value");
    const byNote = searchProject(nodes, ["t1", "i1"], "#n overnight");
    ok(byNote.some((h) => h.nodeId === "i1" && h.where === "Info notes"), "finds info notes under #n");
    const infoOnly = searchProject(nodes, ["t1", "i1"], "#i");
    deepStrictEqual(infoOnly.map((h) => h.nodeId), ["i1"], "#i lists only info sheets");
    const notesList = searchProject(nodes, ["t1", "i1"], "#n");
    ok(notesList.some((h) => h.nodeId === "i1" && h.where === "Info notes"), "#n lists info-sheet-only notes");
    strictEqual(searchProject(nodes, ["t1", "i1"], "#c Erlotinib").length, 0, "#c excludes info sheets");

    const sidebarHits = searchSidebar(nodes, ["t1", "i1"], {}, "Erlotinib");
    ok(sidebarHits.some((m) => m.nodeId === "i1" && m.fields.includes("info")), "project-search finds info constant");
    const sidebarNote = searchSidebar(nodes, ["t1", "i1"], {}, "overnight");
    ok(sidebarNote.some((m) => m.nodeId === "i1" && m.fields.includes("note")), "project-search finds info notes");
  });

  check("track 23: formatAnalysisMarkdown produces escaped GFM tables across result sections", async () => {
    const { formatAnalysisMarkdown } = await import("../../src/lib/results-markdown");
    const md = formatAnalysisMarkdown(
      "Group | Compare\nRun 1",
      {
        testType: "anova",
        subtitle: "One-way ANOVA",
        summary: "Groups differed.",
        equation: "Y = a + b*X",
        stats: [
          { label: "F | ratio", value: 9.25 },
          { label: "P value", value: 0.0042, p: true },
          { label: "Missing", value: null },
        ],
        anovaTable: [{ source: "Treatment", df: 2, ss: 40, ms: 20, f: 9.25, p: 0.0042 }],
        coefficients: [{ term: "Slope\n(X)", estimate: 1.5, stdError: 0.2, t: 7.5, p: 0.001 }],
        comparisonsLabel: "Tukey's",
        comparisons: [{ group1: "A|1", group2: "B", diff: 4.2, low: 1.1, high: 7.3, p: 0.01 }],
        groups: [{ name: "A|1", n: 4, mean: 10, sd: 1, sem: 0.5, median: 10 }],
        checks: [{ ok: false, text: "Check variance\nacross groups." }],
        notes: "Computed for lab notebook.",
      },
      { methods: "One-way ANOVA was performed." },
    );
    ok(md.startsWith("# Group \\| Compare Run 1\n"), "title heading newlines collapsed, pipe escaped (sweep 158)");
    ok(md.includes("## Methods\n\nOne-way ANOVA was performed."), "methods section included");
    ok(md.includes("| F \\| ratio |"), "pipe escaped in stats label");
    ok(md.includes("| Missing | — |"), "null value rendered as em-dash");
    ok(md.includes("## ANOVA Table"), "ANOVA table included");
    ok(md.includes("| Slope (X) |"), "coefficient newline collapsed");
    ok(md.includes("## Tukey's"), "custom comparisons label included");
    ok(md.includes("| A\\|1 vs. B |"), "pipe escaped in comparisons");
    ok(md.includes("## Group Descriptives"), "groups table included");
    ok(md.includes("- **Warning:** Check variance across groups."), "assumption check rendered");
    ok(md.includes("## Notes\n\nComputed for lab notebook."), "notes section included");
  });

  check("track 24: headless CLI defines results subcommand wired to cli_results.rs", () => {
    const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")) as {
      plugins?: {
        cli?: {
          subcommands?: Record<string, { args?: { name: string; required?: boolean; short?: string }[] }>;
        };
      };
    };
    const res = conf.plugins?.cli?.subcommands?.results;
    ok(res, "plugins.cli must define results subcommand");
    ok(res.args?.some((a) => a.name === "project" && a.required), "results must require project arg");
    ok(res.args?.some((a) => a.name === "analysis" && a.short === "a"), "results must accept --analysis / -a");
    ok(res.args?.some((a) => a.name === "format" && a.short === "f"), "results must accept --format / -f");
    ok(res.args?.some((a) => a.name === "output" && a.short === "o"), "results must accept --output / -o");

    ok(existsSync("src-tauri/src/cli_results.rs"), "src-tauri/src/cli_results.rs must exist");
    ok(readFileSync("src-tauri/src/cli_results.rs", "utf8").includes("pub fn export_project_results("), "cli_results.rs must export export_project_results");
    const cli = readFileSync("src-tauri/src/cli.rs", "utf8");
    ok(cli.includes('"results"'), "cli.rs argv_needs_console must include results");
    ok(cli.includes('Some("results")'), "cli.rs handle_cli must dispatch results");
  });

  check("track 25: MCP titer_search supports include_content deep search", () => {
    const args = readFileSync("src-tauri/src/mcp/args.rs", "utf8");
    ok(args.includes("pub include_content: bool"), "SearchArgs must define include_content");
    const readers = readFileSync("src-tauri/src/mcp/readers.rs", "utf8");
    ok(readers.includes("pub(super) fn search_nodes_with_options("), "readers.rs must define search_nodes_with_options");
    ok(readers.includes('"info_constant"') && readers.includes('"floating_note"'), "deep search must tag content matches");
    const toolsRead = readFileSync("src-tauri/src/mcp/tools_read.rs", "utf8");
    ok(toolsRead.includes("args.include_content"), "titer_search must pass include_content");
  });

  check("track 26: Keyboard Shortcuts dialog filters shortcuts and is wired under Help menu", async () => {
    const { SHORTCUT_GROUPS, filterShortcutGroups, formatShortcut } = await import("../../src/lib/shortcuts-catalog");
    ok(SHORTCUT_GROUPS.length >= 5, "catalog must group shortcuts into categories");
    strictEqual(formatShortcut("CmdOrCtrl+F", true), "⌘F");
    strictEqual(formatShortcut("CmdOrCtrl+F", false), "Ctrl+F");
    strictEqual(formatShortcut("CmdOrCtrl+Shift+Z", true), "⌘⇧Z");
    strictEqual(formatShortcut("CmdOrCtrl+Alt+T", false), "Ctrl+Alt+T");
    strictEqual(formatShortcut("CmdOrCtrl+Backspace", true), "⌘⌫");

    const findHits = filterShortcutGroups("Find", true);
    ok(findHits.some((g) => g.items.some((i) => i.label === "Find…")), "filter matches label");
    strictEqual(filterShortcutGroups("zzz-no-shortcut", true).length, 0, "empty match returns []");
    ok(readFileSync("src/app-menu.ts", "utf8").includes('"Keyboard Shortcuts…"'), "Help menu lists Keyboard Shortcuts…");
    ok(readFileSync("src/components/app-shell.tsx", "utf8").includes("KeyboardShortcutsDialog"), "AppShell lazy-loads KeyboardShortcutsDialog");
  });

  check("track 27: formatProjectReportMarkdown formats project sections in sidebar order and File menu copies it", async () => {
    const { formatProjectReportMarkdown } = await import("../../src/lib/project-report");
    const md = formatProjectReportMarkdown({
      filePath: "/lab/assay.hlx",
      rootOrder: ["i1", "t1", "g1"],
      childOrder: { t1: ["a1", "a2"] },
      nodes: {
        i1: {
          id: "i1",
          type: "info",
          name: "Experiment Info",
          parentId: null,
          info: {
            constants: [{ id: "c1", name: "Operator", value: "Smit" }],
            notes: "Run on plate A.",
          },
        },
        t1: {
          id: "t1",
          type: "table",
          name: "Dose Response",
          parentId: null,
          tableType: "column",
          frozen: true,
          data: {
            columns: ["Title", "Ctrl", "Drug"],
            rows: [["R1", "10", "20"]],
            notes: "Normalized.",
          },
          floatingNotes: [{ id: "fn1", text: "Check outlier", color: "yellow", x: 10, y: 20, link: "https://example.org" }],
        },
        a1: {
          id: "a1",
          type: "analysis",
          name: "Unpaired t test",
          parentId: "t1",
          analysisType: "compare-two-groups",
          cachedResult: {
            testType: "compare-two-groups",
            subtitle: "Unpaired t test",
            summary: "Drug differed from Ctrl.",
            stats: [
              { label: "t", value: 4.5 },
              { label: "df", value: 8 },
              { label: "P value", value: 0.002, p: true },
            ],
            groups: [
              { name: "Ctrl", n: 5, mean: 10, sd: 1, sem: 0.45, median: 10 },
              { name: "Drug", n: 5, mean: 14, sd: 1.2, sem: 0.54, median: 14 },
            ],
            notes: "",
          },
        },
        a2: {
          id: "a2",
          type: "analysis",
          name: "Pending ANOVA",
          parentId: "t1",
          analysisType: "anova",
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Summary Graph",
          parentId: "t1",
          graphType: "mean-error",
        },
        orphan: {
          id: "orphan",
          type: "analysis",
          name: "Failed Fit",
          parentId: null,
          orphaned: true,
          cachedResult: { error: "Singular gradient" } as never,
        },
      },
    });
    ok(md.startsWith("# assay.hlx\n"), "heading uses file basename");
    ok(md.includes("**Inventory:** 1 table, 3 analyses, 1 graph, 0 figures, 1 info sheet"), "inventory counts all nodes including unreferenced");
    ok(md.includes("## Info Sheets") && md.includes("| Operator | Smit |"), "info sheet constants formatted");
    ok(md.includes("## Data Tables") && md.includes("Type: `column` · Dimensions: 1 × 3 · Frozen"), "table metadata formatted");
    ok(md.includes("### Unpaired t test") && md.includes("#### Summary Statistics"), "analysis headings demoted under ## Analysis Results");
    ok(md.includes("_not computed (no cached result stored)_"), "uncomputed analysis noted");
    ok(md.includes("**error** — Singular gradient"), "errored unreferenced analysis included");
    ok(md.includes("## Floating Notes") && md.includes("- **Dose Response:** Check outlier (<https://example.org>)"), "floating notes listed, URL link as autolink");

    const empty = formatProjectReportMarkdown({ nodes: {}, rootOrder: [], childOrder: {} });
    ok(empty.startsWith("# Untitled Project\n") && empty.includes("_Empty project._"), "empty project handled cleanly");

    const menu = readFileSync("src/app-menu.ts", "utf8");
    ok(menu.includes("Copy Project Report (Markdown)") && menu.includes("formatProjectReportMarkdown"), "File menu wires Copy Project Report (Markdown)");
  });

  check("track 28: headless CLI defines report subcommand wired to cli_report.rs and ROADMAP documents Tracks 25-28", () => {
    const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")) as {
      plugins?: {
        cli?: {
          subcommands?: Record<string, { args?: { name: string; required?: boolean; short?: string }[] }>;
        };
      };
    };
    const rep = conf.plugins?.cli?.subcommands?.report;
    ok(rep, "plugins.cli must define report subcommand");
    ok(rep.args?.some((a) => a.name === "project" && a.required), "report must require project arg");
    ok(rep.args?.some((a) => a.name === "output" && a.short === "o"), "report must accept --output / -o");

    ok(existsSync("src-tauri/src/cli_report.rs"), "src-tauri/src/cli_report.rs must exist");
    ok(
      readFileSync("src-tauri/src/cli_report.rs", "utf8").includes("pub fn export_project_report("),
      "cli_report.rs must export export_project_report",
    );
    const cli = readFileSync("src-tauri/src/cli.rs", "utf8");
    ok(cli.includes('"report"'), "cli.rs argv_needs_console must include report");
    ok(cli.includes('Some("report")'), "cli.rs handle_cli must dispatch report");
    ok(readFileSync("src-tauri/src/main.rs", "utf8").includes("mod cli_report;"), "main.rs must declare mod cli_report");

    const roadmap = readFileSync("ROADMAP.md", "utf8");
    for (const heading of ["## Track 25", "## Track 26", "## Track 27", "## Track 28"]) {
      ok(roadmap.includes(heading), `ROADMAP.md must include ${heading}`);
    }
  });

  check("sweep 156: markdown non-finite/unstable/omitted tables, info constant notes searchable", async () => {
    const { formatAnalysisMarkdown } = await import("../../src/lib/results-markdown");
    const md = formatAnalysisMarkdown("Fit", {
      testType: "nonlinear-regression",
      stats: [
        { label: "Open CI", value: Infinity },
        { label: "Missing", value: NaN },
      ],
      coefficients: [
        { term: "Bmax", estimate: 10, stdError: 1, t: 10, p: 0.001, low: 8, high: 12 },
        { term: "Kd", estimate: 5, stdError: 99, t: 0.05, p: 0.9, unstable: true },
        { term: "Hill", estimate: 1, stdError: 0.1, t: 10, p: 0.001, ambiguous: true },
      ],
      matrix: { labels: ["A"], cells: [[{ r: 1, p: null, low: null, high: null, n: 3 }]] },
      groups: [],
      notes: "",
    } as never);
    ok(md.includes("| Open CI | ∞ |"), "Infinity renders as ∞, not Infinity");
    ok(md.includes("| Missing | — |"), "NaN renders as —, not NaN");
    ok(md.includes("| Bmax | 10 | 1 | 10 |"), "stable coefficient keeps values");
    ok(md.includes("8 to 12"), "coefficient CI included");
    ok(md.includes("| Kd | Unstable | Unstable | — | — | Very wide |"), "unstable coefficient masked like the view");
    ok(md.includes("| Hill | \\~1 | \\~0.1 |"), "ambiguous coefficient ~-prefixed and escaped (sweep 159)");
    ok(md.includes("not included in this copy: correlation matrix"), "omitted tables named, not silent");

    const { searchProject } = await import("../../src/lib/search");
    const { searchProject: searchSidebar } = await import("../../src/lib/project-search");
    const nodes = {
      i1: {
        id: "i1",
        type: "info",
        name: "Protocol",
        parentId: null,
        info: {
          constants: [{ id: "c1", name: "Dose", value: "10 nM", notes: "Prepare fresh weekly" }],
          notes: "",
        },
      },
    } as never;
    ok(
      searchProject(nodes, ["i1"], "fresh weekly").some((h) => h.where === "Constant (Dose) notes"),
      "constant notes searchable in ⌘F search",
    );
    ok(
      searchProject(nodes, ["i1"], "#n fresh").some((h) => h.where === "Constant (Dose) notes"),
      "constant notes searchable under #n",
    );
    ok(
      searchSidebar(nodes, ["i1"], {}, "fresh weekly").some((m) => m.fields.includes("note")),
      "constant notes searchable in sidebar search",
    );
    // CodeRabbit #460 follow-ups.
    ok(
      searchProject(nodes, ["i1"], "#n").some((h) => h.where === "Constant (Dose) notes"),
      "#n listing includes a sheet whose only note is a constant note",
    );
    const cox = formatAnalysisMarkdown("Cox", {
      testType: "cox-proportional-hazards",
      stats: [],
      coefficients: [
        { term: "Drug", estimate: 0.69, stdError: 0.2, t: 3.45, p: 0.001, low: 1.35, high: 2.95, hazardRatio: 2 },
      ],
      normalized: [{ column: "A", rows: [] }],
      groups: [],
      notes: "",
    } as never);
    ok(cox.includes("Estimate (log hazard)"), "Cox estimate scale named");
    ok(cox.includes("95% CI (hazard ratio)"), "Cox CI scale named");
    ok(cox.includes("| Hazard ratio |") || cox.includes("Hazard ratio |"), "hazard ratio column carried");
    ok(cox.includes("normalized values"), "normalized tables named in omission notice");
    ok(
      readFileSync("src/views/info/info-sheet-view.tsx", "utf8").includes("Constant ${i + 1} notes"),
      "info sheet renders constant notes",
    );
  });

  check("2.15.9: sweep157 fixes + seq 955/957/958/960/961 (trend direction, plain words, multi-column resize, text alignment, cut drawings)", () => {
    const emptyTable = { titles: [], columns: [], numeric: [], sets: [], nested: [] } as never;
    const res = (o: object) => ({ stats: [], groups: [], notes: "", ...o }) as never;
    // Seq 957: chi-square trend names the direction from row shares.
    const chiTable = {
      titles: ["low", "mid", "high"],
      columns: [
        { name: "Outcome", cells: [], byRow: [10, 30, 60], values: [10, 30, 60], rows: [0, 1, 2] },
        { name: "Other", cells: [], byRow: [90, 70, 40], values: [90, 70, 40], rows: [0, 1, 2] },
      ],
      numeric: [], sets: [], nested: [],
    } as never;
    const chi = conclusionOf("chi-square", {} as never, res({
      testType: "chi-square",
      stats: [
        { label: "P value", value: 0.4, p: true },
        { label: "Chi-square for trend", value: 9 },
        { label: "P value (test for trend)", value: 0.01, p: true },
      ],
    }), { sets: [{ name: "Outcome" }], how: "list" } as never, chiTable);
    ok(chi?.includes("rises steadily"), `chi trend direction: ${chi}`);
    // Seq 957: survival trend direction from medians; ANOVA slope sign.
    const surv = conclusionOf("survival", {} as never, res({
      testType: "survival", subtitle: "Log-rank test for trend",
      stats: [{ label: "P value", value: 0.01, p: true }],
      survivalGroups: [
        { group: "A", subjects: 10, events: 9, median: 30, low: null, high: null },
        { group: "B", subjects: 10, events: 9, median: 20, low: null, high: null },
        { group: "C", subjects: 10, events: 9, median: 10, low: null, high: null },
      ],
    }), undefined, emptyTable);
    ok(surv?.includes("gets shorter"), `survival trend direction: ${surv}`);
    const anova = conclusionOf("anova", {} as never, res({
      testType: "anova",
      groups: [{ name: "A", mean: 1, sd: 1, sem: 0.3, median: 1, n: 10 }],
      stats: [
        { label: "P value", value: 0.01, p: true },
        { label: "Slope (test for linear trend)", value: -2 },
        { label: "P value (linear trend)", value: 0.02, p: true },
      ],
    }), undefined, emptyTable);
    ok(anova?.includes("means fall steadily"), `anova trend direction: ${anova}`);
    // Seq 955: conclusions where there were none.
    const desc = conclusionOf("descriptive-statistics", {} as never, res({
      testType: "descriptive-statistics",
      groups: [{ name: "A", mean: 5, sd: 1, sem: 0.3, median: 5, n: 10, min: 3, max: 7 }],
    }), undefined, emptyTable);
    ok(desc?.includes("mean 5") && desc.includes("ranging 3 to 7"), `descriptive: ${desc}`);
    const pca = conclusionOf("principal-component-analysis", {} as never, res({
      testType: "principal-component-analysis",
      pcaVariance: [
        { component: "PC1", eigenvalue: 2, sd: 1.4, proportion: 0.6, cumulative: 0.6 },
        { component: "PC2", eigenvalue: 1, sd: 1, proportion: 0.25, cumulative: 0.85 },
      ],
    }), undefined, emptyTable);
    ok(pca?.includes("60%") && pca.includes("85%"), `pca: ${pca}`);
    const km = conclusionOf("k-means", {} as never, res({
      testType: "k-means",
      kmeansClusters: [
        { cluster: "1", centre: [1], n: 4, withinSs: 1 },
        { cluster: "2", centre: [9], n: 6, withinSs: 1 },
      ],
    }), undefined, emptyTable);
    ok(km?.includes("10 rows fall into 2 clusters, of sizes 4, 6"), `kmeans: ${km}`);
    // Seq 955 remainder: binding/enzyme/dose-special/smoother/baseline/transform.
    const coef = (term: string, estimate: number) => ({ term, estimate, stdError: null, t: null, p: null, low: estimate * 0.9, high: estimate * 1.1 });
    const bind = conclusionOf("binding-saturation", {} as never, res({
      testType: "binding-saturation", coefficients: [coef("Bmax", 100), coef("Kd", 5)],
    }), undefined, emptyTable);
    ok(bind?.includes("maximum of 100") && bind.includes("Kd"), `binding: ${bind}`);
    const enz = conclusionOf("enzyme-inhibition", {} as never, res({
      testType: "enzyme-inhibition", coefficients: [coef("Ki", 2), coef("Km", 10), coef("Vmax", 50)],
    }), undefined, emptyTable);
    ok(enz?.includes("Ki = 2") && enz.includes("Vmax = 50"), `enzyme: ${enz}`);
    const dose = conclusionOf("dose-response-special", {} as never, res({
      testType: "dose-response-special",
      stats: [{ label: "EC50 (control)", value: 10 }, { label: "Kb (nM)", value: 3 }, { label: "Dose ratio (Inh)", value: 4 }],
    }), undefined, emptyTable);
    ok(dose?.includes("EC50 = 10") && dose.includes("Kb = 3"), `dose-special: ${dose}`);
    const smooth = conclusionOf("spline-lowess", {} as never, res({
      testType: "spline-lowess",
      stats: [{ label: "Span (f)", value: 0.5 }, { label: "Residual sum of squares", value: 12 }, { label: "Complete pairs", value: 20 }],
    }), undefined, emptyTable);
    ok(smooth?.includes("20 points"), `spline: ${smooth}`);
    const base = conclusionOf("remove-baseline", {} as never, res({
      testType: "remove-baseline", stats: [{ label: "Baseline for “A”", value: 7 }],
    }), undefined, emptyTable);
    ok(base?.includes("starts from zero"), `baseline: ${base}`);
    const tr = conclusionOf("normalize", {} as never, res({ testType: "normalize" }), undefined, emptyTable);
    ok(tr?.includes("original table is unchanged"), `transform: ${tr}`);
    // Seq 958: multi-column width in one step.
    const data = { columns: ["Title", "A", "B", "C"], rows: [] } as never;
    const widened = setColumnWidths(data, [1, 2, 3], 120) as { widths?: Record<string, number> };
    deepStrictEqual(widened.widths, { A: 120, B: 120, C: 120 }, "all selected columns same width");
    const fitted = setColumnWidths(data, [1, 2], (c: number) => c * 50) as { widths?: Record<string, number> };
    deepStrictEqual(fitted.widths, { A: 50, B: 100 }, "double-click fit per column");
    // Seq 960: alignment survives the drawing transfer; export honors it.
    const payload = serializeDrawingTransfer(
      [{ id: "d1", kind: "text", x: 0, y: 0, width: 100, height: 40, text: "hi", textAlign: "center" } as never],
      ["d1"],
    );
    strictEqual(parseDrawingTransfer(payload, () => "d2")?.[0]?.textAlign, "center", "alignment in transfer");
    ok(readFileSync("src/lib/drawing-object-export.ts", "utf8").includes('align: o.textAlign ?? "left"'), "export alignment");
    ok(readFileSync("src/components/drawing-objects.tsx", "utf8").includes('aria-label="Text alignment"'), "alignment control");
    // Seq 961: cut through the same transfer, delete after write lands.
    const layer = readFileSync("src/components/drawing-objects.tsx", "utf8");
    ok(layer.includes("cutSelectionToClipboard") && layer.includes("titer:drawing-cut"), "cut wired");
    ok(readFileSync("src/app-menu.ts", "utf8").includes("titer:drawing-cut"), "Edit > Cut transfers drawings");
    // Sweep 157: gate move guarded by param pair; report title escaped.
    ok(
      readFileSync("src/views/graphs/flow-gate-edit.tsx", "utf8").includes(
        "gateBounds(gate.predicate, xParam, yParam) && gateContains",
      ),
      "gate move only on its own parameter pair",
    );
    const report = formatProjectReportMarkdown({
      filePath: "/tmp/a|b.hlx", nodes: {}, rootOrder: [], childOrder: {},
    });
    ok(report.startsWith("# a\\|b.hlx"), `report title escaped: ${report.split("\n")[0]}`);
  });

  check("sweep 157: markdown carries DF/Dependency columns, Data analyzed, descriptive extras", async () => {
    const { formatAnalysisMarkdown } = await import("../../src/lib/results-markdown");
    const md = formatAnalysisMarkdown("Mixed", {
      testType: "mixed-effects",
      analyzed: {
        sets: [
          { name: "Control", n: 12 },
          { name: "Treated", n: 11 },
        ],
        how: "vs",
        detail: "8 pairs",
        left: ["Empty"],
      },
      stats: [],
      coefficients: [
        { term: "Intercept", estimate: 10, stdError: 1, t: 10, df: 12, p: 0.001, low: 8, high: 12, dependency: 0.75 },
      ],
      showDependency: true,
      groups: [
        {
          name: "Control", n: 12, mean: 10, sd: 1, sem: 0.5, median: 10,
          ciLow: 8, ciHigh: 12, cv: 10, geoMean: 9.5, min: 7, q1: 8.5, q3: 11.5, max: 13,
        },
      ],
      notes: "",
    } as never);
    ok(md.includes("## Data analyzed"), "Data analyzed section carried, not dropped");
    ok(md.includes("Control (n = 12) vs. Treated (n = 11)"), "analyzed sets with counts carried");
    ok(md.includes("Not included: Empty"), "analyzed left-out sets named");
    ok(md.includes("| DF |"), "coefficient DF column carried (view showDf predicate)");
    ok(md.includes("| Dependency |"), "coefficient Dependency column carried (view showDependency predicate)");
    ok(md.includes("| Intercept | 10 | 1 | 10 | 12 |"), "DF value in view column order (after statistic)");
    ok(md.includes("0.75 |"), "dependency value carried");
    ok(md.includes("95% CI of mean"), "descriptive CI column carried");
    ok(md.includes("| %CV |"), "descriptive %CV column carried");
    ok(md.includes("Geometric mean"), "descriptive geometric mean column carried");
    ok(md.includes("25th percentile") && md.includes("75th percentile"), "descriptive quartile columns carried");
    ok(md.includes("8 to 12") && md.includes("9.5"), "descriptive extra values carried");
    // Predicates mirror the view: dependency values alone (the run did
    // not ask for the column) and no DF values show neither column,
    // and groups without extras keep the six-column table.
    const bare = formatAnalysisMarkdown("Bare", {
      testType: "nonlinear-regression",
      stats: [],
      coefficients: [{ term: "Bmax", estimate: 10, stdError: 1, t: 10, p: 0.001, dependency: 0.75 }],
      groups: [{ name: "A", n: 4, mean: 10, sd: 1, sem: 0.5, median: 10 }],
      notes: "",
    } as never);
    ok(!bare.includes("| Dependency |"), "no Dependency column unless showDependency asked for it");
    ok(!bare.includes("| DF |"), "no DF column when no coefficient carries df");
    ok(!bare.includes("Geometric mean"), "no descriptive extra columns when groups carry none");
    ok(!bare.includes("## Data analyzed"), "no Data analyzed section when the result has none");
    // CodeQL: backslashes escape before pipes, so "A\|B" cannot
    // become an escaped backslash plus a live table delimiter.
    const escaped = formatAnalysisMarkdown("Escaped", {
      testType: "anova",
      analyzed: { sets: [{ name: "A\\|B", n: 1 }], how: "list", left: [] },
      stats: [{ label: "A\\|B", value: 1 }],
      groups: [],
      notes: "",
    } as never);
    ok(escaped.includes("A\\\\\\|B (n = 1)"), "analyzed name backslash+pipe escaped");
    ok(escaped.includes("| A\\\\\\|B | 1 |"), "stat label backslash+pipe escaped");
  });

  check("sweep 157: platform shortcuts, report sections/parents, note escaping, MCP deep-search docs", async () => {
    const { filterShortcutGroups, formatShortcut } = await import("../../src/lib/shortcuts-catalog");
    const flat = (mac: boolean) => filterShortcutGroups("", mac).flatMap((g) => g.items);
    const win = flat(false);
    const winLabels = win.map((i) => i.label);
    // Windows: Shift+S is Save As; Duplicate/Close All are mac-only.
    ok(winLabels.includes("Save As…"), "windows lists Save As");
    ok(!winLabels.includes("Duplicate"), "windows has no Duplicate");
    ok(!winLabels.includes("Close All"), "windows has no Close All");
    strictEqual(win.filter((i) => i.label === "Save As…").length, 1, "one Save As on windows");
    strictEqual(
      formatShortcut(win.find((i) => i.label === "Save As…")!.accelerator, false),
      "Ctrl+Shift+S",
    );
    const mac = flat(true);
    const macLabels = mac.map((i) => i.label);
    ok(macLabels.includes("Duplicate") && macLabels.includes("Close All"), "mac keeps Duplicate/Close All");
    strictEqual(mac.filter((i) => i.label === "Save As…").length, 1, "one Save As on mac");
    strictEqual(
      formatShortcut(mac.find((i) => i.label === "Save As…")!.accelerator, true),
      "⌘⌥⇧S",
    );
    for (const label of ["New Project", "Open…", "Previous Tab", "Fill Down", "Show/Hide Notes", "Inspector", "User Guide"]) {
      ok(winLabels.includes(label) && macLabels.includes(label), `catalog lists ${label} on both platforms`);
    }
    // No duplicate rows: the dialog keys rows by category+label, and
    // a duplicated entry is a React key collision (gate 2.15.10).
    for (const macPlatform of [true, false]) {
      const keys = filterShortcutGroups("", macPlatform).flatMap((g) =>
        g.items.map((i) => `${g.category}:${i.label}`),
      );
      strictEqual(new Set(keys).size, keys.length, "shortcut catalog has no duplicate rows");
    }
    // Dedupe identical modifiers off macOS; ⌃/⌘ stay distinct on macOS.
    strictEqual(formatShortcut("Ctrl+CmdOrCtrl+=", false), "Ctrl+=");
    strictEqual(formatShortcut("Ctrl+CmdOrCtrl+=", true), "⌃⌘=");
    strictEqual(formatShortcut("CmdOrCtrl+CmdOrCtrl+S", false), "Ctrl+S");

    const { formatProjectReportMarkdown } = await import("../../src/lib/project-report");
    const md = formatProjectReportMarkdown({
      rootOrder: ["i1", "t1", "t2", "g1", "f1", "s1"],
      childOrder: { t1: ["a1"], t2: ["a2"] },
      nodes: {
        i1: {
          id: "i1", type: "info", name: "Info", parentId: null,
          info: { constants: [], notes: "# Not a heading\n> not a quote\n- not a list" },
        },
        t1: {
          id: "t1", type: "table", name: "Alpha", parentId: null, tableType: "column",
          data: { columns: ["Title", "A"], rows: [["R1", "1"]] },
          floatingNotes: [
            { id: "fn1", text: "# Floating", color: "yellow", x: 1, y: 2, link: "see \\fig (2) notes" },
            { id: "fn2", text: "Linked", color: "yellow", x: 1, y: 3, link: "https://example.org" },
          ],
        },
        t2: {
          id: "t2", type: "table", name: "Beta", parentId: null, tableType: "column",
          data: { columns: ["Title", "A"], rows: [] },
        },
        a1: {
          id: "a1", type: "analysis", name: "Fit", parentId: "t1",
          analysisType: "compare-two-groups",
          cachedResult: {
            testType: "compare-two-groups", subtitle: "Fit", summary: "Done.",
            stats: [{ label: "t", value: 4.5 }],
            groups: [
              { name: "Ctrl", n: 5, mean: 10, sd: 1, sem: 0.45, median: 10 },
              { name: "Drug", n: 5, mean: 14, sd: 1.2, sem: 0.54, median: 14 },
            ],
            notes: "",
          },
        },
        a2: { id: "a2", type: "analysis", name: "Fit", parentId: "t2", analysisType: "anova" },
        g1: {
          id: "g1", type: "graph", name: "Graph A", parentId: "t1",
          graphType: "mean-error", notes: "Graph note.",
        },
        f1: { id: "f1", type: "figure", name: "Figure 1", parentId: null, panels: [], notes: "Figure note." },
        s1: {
          id: "s1", type: "sample", name: "Sample A", parentId: null, notes: "Sample note.",
          flowSample: {
            sampleId: "s1", sourcePath: "a.fcs", sourceKind: "fcs",
            name: "Sample A", eventCount: 10000, parameters: [],
          },
        },
      },
    });
    ok(md.includes("## Graphs") && md.includes("### Graph A (`g1`)"), "graphs section listed");
    ok(md.includes("Type: `mean-error` · Parent: **Alpha** (`t1`)"), "graph type + parent");
    ok(md.includes("**Sheet Notes:** Graph note."), "graph sheet notes");
    ok(md.includes("## Figures") && md.includes("### Figure 1 (`f1`)"), "figures section listed");
    ok(md.includes("**Sheet Notes:** Figure note."), "figure sheet notes");
    ok(md.includes("## Samples") && md.includes("### Sample A (`s1`)"), "samples section listed");
    ok(md.includes("Source: a.fcs (fcs)") && md.includes("Events: 10000"), "sample source/events");
    ok(md.includes("**Sheet Notes:** Sample note."), "sample sheet notes");
    ok(md.includes("_Table cell values are not included in this report._"), "cell values omission named");
    // Same-named analyses distinguishable by parent table + id, computed or not.
    ok(md.includes("Parent table: **Alpha** (`t1`) · Analysis ID: `a1`"), "computed analysis parent+id");
    ok(md.includes("Parent table: **Beta** (`t2`) · Analysis ID: `a2`"), "uncomputed analysis parent+id");
    // Raw note structure escaped, not injected.
    ok(md.includes("\\# Not a heading") && !md.includes("\n# Not a heading"), "note heading escaped");
    ok(md.includes("\\> not a quote") && md.includes("\\- not a list"), "note quote/list escaped");
    ok(md.includes("\\# Floating"), "floating note text escaped");
    ok(md.includes("(see \\\\fig \\(2\\) notes)") && !md.includes("<see fig"), "non-URL floating link plain, backslash+parens escaped");
    ok(md.includes("(<https://example.org>)"), "URL floating link as autolink");

    // MCP deep search: description + args document include_content and
    // the matched_in vocabulary; table data notes are searched.
    const toolsRead = readFileSync("src-tauri/src/mcp/tools_read.rs", "utf8");
    ok(toolsRead.includes("include_content=true"), "titer_search description mentions include_content");
    for (const vocab of ["matched_in", "table_notes", "info_constant", "info_notes", "floating_note"]) {
      ok(toolsRead.includes(vocab), `titer_search description names ${vocab}`);
    }
    ok(
      readFileSync("src-tauri/src/mcp/readers.rs", "utf8").includes('"table_notes"'),
      "deep search tags table data notes",
    );
    ok(
      readFileSync("src-tauri/src/mcp/args.rs", "utf8").includes("table data notes"),
      "SearchArgs documents table data notes",
    );
  });

  check("sweep 157: export/report/results CLI guards (overwrite, exit codes, EPIPE)", () => {
    const cli = readFileSync("src-tauri/src/cli.rs", "utf8");
    // export (single + --all) routes through the project-overwrite guard.
    // Pin each export call site with its policy argument: the bare names
    // also occur in the definition, convert/results/report, and cli.rs
    // tests, so a substring anywhere would pass even if an export call
    // site regressed to a raw write or the wrong policy.
    ok(
      /write_cli_output_policy\(\s*&path,\s*&project,\s*project_identity,\s*CliOutputPolicy::Stream,\s*text\.as_bytes\(\),\s*\)/.test(cli),
      "export --out must use the guarded CLI output writer (Stream)",
    );
    ok(
      /write_cli_output_policy\(\s*&file_path\.to_string_lossy\(\),\s*project,\s*project_identity,\s*CliOutputPolicy::PublishFile,\s*content\.as_bytes\(\),\s*\)/.test(cli),
      "export --all must publish through the guarded CLI output writer (PublishFile)",
    );
    ok(!cli.includes("fs::write(&path, text.as_bytes())"), "export --out must not raw fs::write");
    ok(!cli.includes("fs::write(&file_path, content.as_bytes())"), "export --all must not raw fs::write");
    // report exits 1 like its sibling verbs, never 2.
    const report = cli.slice(cli.indexOf('Some("report")'), cli.indexOf('Some(other)'));
    ok(report.includes("exit_app(app, 1)"), "report failures must exit 1");
    ok(!report.includes("exit_app(app, 2)"), "report failures must not exit 2");
    // results/report stdout goes through the BrokenPipe-safe helper.
    ok(cli.includes("fn print_stdout("), "cli.rs must define print_stdout");
    ok(cli.includes("ErrorKind::BrokenPipe"), "print_stdout must treat BrokenPipe as quiet success");
    ok(!cli.includes('print!("{rendered}")'), "results/report must not print! rendered output");
    // CodeRabbit #464: direct writes go through a pre-opened
    // validated handle (never a pathname reopen a swap could aim at
    // the project), and the staging temp is owner-only from creation.
    ok(cli.includes("open_validated_direct"), "direct writes use the validated handle");
    ok(!cli.includes("fs::write(out,"), "no pathname-reopen direct write");
    ok(cli.includes("options.mode(0o600)"), "staging temp created owner-only");
  });

  check("sweep 159 conclusions: chi row fallback, smoothed derivative/integral, capped p-value list", () => {
    const emptyTable = { titles: [], columns: [], numeric: [], sets: [], nested: [] } as never;
    const res = (o: object) => ({ stats: [], groups: [], notes: "", ...o }) as never;
    // Chi trend across columns: the first complete row is row 3 and
    // its title is empty, so the fallback must name "Row 3", not
    // "Row 1".
    const col = (name: string, byRow: (number | null)[]) => ({
      name, cells: [], byRow, values: byRow.filter((v) => v != null), rows: [],
    });
    const chi = conclusionOf("chi-square", {} as never, res({
      testType: "chi-square",
      stats: [
        { label: "P value", value: 0.01 },
        { label: "Chi-square for trend", value: 9 },
        { label: "P value (test for trend)", value: 0.003 },
      ],
    }), { sets: [{ name: "A" }, { name: "B" }, { name: "C" }] } as never, {
      titles: ["x", "y", "", ""],
      columns: [col("A", [null, null, 1, 9]), col("B", [null, 3, 5, 5]), col("C", [4, 9, 9, 1])],
      numeric: [], sets: [], nested: [],
    } as never);
    ok(chi?.includes("“Row 3”") && chi.includes("across the columns"), `chi row fallback: ${chi}`);
    ok(!chi?.includes("“Row 1”"), `chi row fallback: ${chi}`);
    // A derivative/integral with smoothResults is smoothed after
    // the operation; without it, no smoothing is claimed.
    const deriv = conclusionOf("smooth-differentiate-integrate", { smoothResults: true } as never, res({
      testType: "smooth-differentiate-integrate",
      stats: [{ label: "First derivative(Y) — N", value: 9 }],
    }), undefined, emptyTable);
    ok(deriv?.includes("The first derivative was computed for “Y” and then smoothed"), `smoothed derivative: ${deriv}`);
    const integral = conclusionOf("smooth-differentiate-integrate", { smoothResults: true } as never, res({
      testType: "smooth-differentiate-integrate",
      stats: [{ label: "Cumulative integral(Y) — N", value: 9 }],
    }), undefined, emptyTable);
    ok(integral?.includes("The cumulative integral was computed for “Y” and then smoothed"), `smoothed integral: ${integral}`);
    const plain = conclusionOf("smooth-differentiate-integrate", {} as never, res({
      testType: "smooth-differentiate-integrate",
      stats: [{ label: "First derivative(Y) — N", value: 9 }],
    }), undefined, emptyTable);
    ok(plain && !plain.includes("smoothed"), `unsmoothed derivative: ${plain}`);
    // Capped p-value list: one conjunction only ("…, “J”, and
    // 3 more"), never the doubled "and “J”, and 3 more".
    const rows = Array.from({ length: 13 }, (_, i) => ({
      label: String.fromCharCode(65 + i), rank: i + 1, p: 0.001, adjusted: 0.01, flagged: true,
    }));
    const capped = conclusionOf("p-value-stack", {} as never, res({
      testType: "p-value-stack", pValueRows: rows,
    }), undefined, emptyTable);
    ok(capped?.includes("“I”, “J”, and 3 more"), `capped list: ${capped}`);
    ok(!capped?.includes("and “J”, and"), `capped list: ${capped}`);
  });
}

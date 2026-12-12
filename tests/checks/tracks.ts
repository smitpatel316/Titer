/// <reference types="node" />
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { pruneGuidanceAnswers, visibleGuidanceQuestions } from "../../src/lib/guidance";
import { pickerValueForAnalysis, tableTypesSupportingAnalysis } from "../../src/views/analyses";
import { readRustMainSource } from "../rust-source";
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

    strictEqual(pickerValueForAnalysis("anova"), "compare-many-groups");
    strictEqual(pickerValueForAnalysis("kruskal-wallis"), "compare-many-groups");
    strictEqual(pickerValueForAnalysis("rm-anova"), "compare-many-groups");
    strictEqual(pickerValueForAnalysis("friedman"), "compare-many-groups");
    strictEqual(pickerValueForAnalysis("survival"), "survival");
    ok(tableTypesSupportingAnalysis("survival").includes("survival"));
    ok(tableTypesSupportingAnalysis("survival").includes("multiple"));
    ok(tableTypesSupportingAnalysis("chi-square").includes("contingency"));

    const dialog = readFileSync("src/components/test-advisor-dialog.tsx", "utf8");
    ok(dialog.includes("visibleGuidanceQuestions"), "advisor dialog uses branch question helper");
    ok(dialog.includes("recommendTests"), "advisor dialog uses guidance decision engine");
    ok(dialog.includes("pickerValueForAnalysis"), "advisor dialog launches through analysis picker mapping");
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
      release.includes("cargo clippy --locked --manifest-path src-tauri/Cargo.toml -- -D warnings"),
      "release.yml must enforce cargo clippy -- -D warnings on src-tauri",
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
}

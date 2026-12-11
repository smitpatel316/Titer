# Titer Next Roadmap

Planned on 2026-12-11 against `main` (`12534bd1`, v2.0.35), building on the completed codebase audit (`BACKLOG.md`: `BL-01`–`BL-24`, ESLint gate, vendored `webr-repo/`, and `main.rs`/`mcp.rs` modularization).

---

## Track 1 — Guided Statistical Test Advisor UI ("Which test should I run?") *(Shipping now)*

- **Motivation:** `src/lib/guidance.ts` already implements the complete `recommendTests()` decision engine and `GUIDANCE_QUESTIONS` taxonomy (30+ pinned test-selection scenarios covering compare, associate, predict, survival, distribution, curve fitting, and dimensionality reduction/clustering), plus plain-language explanations in `src/stats/report/conclusion.ts`. However, users had no UI dialog to consult the advisor or launch a recommended analysis directly onto their open table.
- **Scope:**
  - Export branch-aware question filtering (`visibleGuidanceQuestions`, `pruneGuidanceAnswers`) in `src/lib/guidance.ts`.
  - Add table-compatibility & picker mapping helpers (`pickerValueForAnalysis`, `tableTypesSupportingAnalysis`) in `src/views/analyses/index.ts`.
  - Add `TestAdvisorDialog` (`src/components/test-advisor-dialog.tsx`), reachable from **Analysis ▸ Which test should I run?…** (`src/app-menu.ts`) and from the **New Analysis** modal header (`src/components/app-shell.tsx`), with one-click launching on compatible open tables and direct Shapiro-Wilk normality-check shortcuts.

---

## Track 2 — Hosted AI Chat Tool Calling for OpenAI & Google Gemini *(Shipping now)*

- **Motivation:** After `seq 684` added Anthropic hosted tool support, `list_hosted_tool_models` in `src-tauri/src/ai_provider.rs` enabled in-app chat tools (Tier 1–4 MCP tools) only for `OpenRouter` and `Anthropic`, leaving `OpenAI` and `Google Gemini` users text-only despite `genai` supporting both tool-calling adapters.
- **Scope:**
  - Add `list_openai_tool_models` (`GET {base}models` with Bearer auth, filtering text models and excluding legacy non-tool families `gpt-3.5-turbo-instruct`, `o1-mini`, `o1-preview`) in `src-tauri/src/ai_provider.rs`.
  - Add `list_gemini_tool_models` (`GET {base}models` with `x-goog-api-key` auth, requiring `generateContent` capability and text Gemini models) in `src-tauri/src/ai_provider.rs`.
  - Dispatch `AiProvider::OpenAi` and `AiProvider::Gemini` in `list_hosted_tool_models` with full synthetic HTTP server tests mirroring `anthropic_tool_models_come_from_the_models_list`.

---

## Track 3 — Zero-Warning ESLint & Keyboard Accessibility Sweep *(Next batch)*

- **Motivation:** `eslint.config.mjs` currently exits cleanly with **0 errors**, leaving **79 warnings** (37 `react-hooks/exhaustive-deps` across `use-document.ts`, `app-menu.ts`, `project-sidebar.tsx`, etc., plus 42 `jsx-a11y` interactive-element/focus warnings across `grid.tsx`, `figure-view.tsx`, `graph-view.tsx`, `analysis-results-view.tsx`, and modal backdrops).
- **Scope:**
  - Audit and fix genuine hook dependency bugs vs safe `useCallback`/`useRef` stabilizations across the 37 hook warnings.
  - Give custom interactive canvas/grid/tab controls proper keyboard handlers + focusability (`analysis-results-view.tsx` `tablist`, `grid.tsx` grid headers/options, `drawing-objects.tsx`, `figure-view.tsx`, `graph-view.tsx`).
  - Tighten `eslint.config.mjs` (`jsx-a11y` rules promoted back to `"error"`) and expand `tests/ui/` Playwright keyboard navigation specs.

---

## Track 4 — Frontend Monolith Decomposition, CLI Export Expansion & Cloud/Plugin Ecosystem *(Subsequent batch)*

- **Motivation:** While Rust (`main.rs`, `mcp.rs`) has been decomposed into focused submodules, several TypeScript modules remain multi-thousand-line hotspots (`src/views/analyses/wizards.ts` 6.7k L, `src/store/use-document.ts` 4.0k L, `src/stats/xy/nonlinear-regression.ts` 3.7k L, `src/store/mcp-dispatch.ts` 3.4k L). Headless CLI (`src-tauri/src/cli.rs`), multi-provider cloud storage, and M5 plugin UI integration also have clear expansion paths.
- **Scope:**
  - Split `wizards.ts`, `use-document.ts`, `nonlinear-regression.ts`, and `mcp-dispatch.ts` into domain submodules with zero regression across `checks.ts` and `mcp-coverage-180.ts`.
  - Extend headless `titer export` (`src-tauri/src/cli.rs`) to support `--format tsv|json` and `--all`.
  - Generalize additional hosted AI providers (`DeepSeek`, `Qwen`, `Kimi`, `GLM`), additional cloud providers beyond Box, and complete M5 plugin marketplace review/host wiring (`src/plugins/`).

// Curated scientific workflow prompts exposed via MCP `prompts/list` & `prompts/get` (Roadmap A5-1).
use rmcp::{
    model::{
        GetPromptRequestParams, GetPromptResponse, GetPromptResult, ListPromptsResult, Prompt,
        PromptArgument, PromptMessage, Role,
    },
    ErrorData,
};

fn arg_str<'a>(request: &'a GetPromptRequestParams, key: &str) -> Option<&'a str> {
    request
        .arguments
        .as_ref()
        .and_then(|map| map.get(key))
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

fn opt_arg(name: &str, description: &str) -> PromptArgument {
    PromptArgument::new(name)
        .with_description(description)
}

pub(super) fn list_prompts() -> ListPromptsResult {
    ListPromptsResult::with_all_items(vec![
        Prompt::new(
            "analyze-dose-response",
            Some("Fit a concentration-response curve (e.g. 4PL IC50/EC50), check assumptions, and build a publication plot."),
            Some(vec![
                opt_arg("table_name", "Optional XY table name or id to analyze."),
                opt_arg("model", "Optional curve model id (defaults to 4PL sigmoidal)."),
            ]),
        ),
        Prompt::new(
            "audit-assumptions",
            Some("Audit normality, variance homogeneity, outliers, and missing values before recommending a statistical test."),
            Some(vec![
                opt_arg("table_name", "Optional table name or id to audit."),
                opt_arg("analysis_name", "Optional existing analysis name or id."),
            ]),
        ),
        Prompt::new(
            "prepare-nature-figure",
            Some("Harmonize fonts, palette, ticks, and multi-panel layout to Nature single (89 mm) or full (183 mm) column width."),
            Some(vec![
                opt_arg("graph_names", "Optional comma-separated graph names or ids."),
                opt_arg("span", "Optional column span: 'single' (89 mm) or 'full' (183 mm)."),
            ]),
        ),
        Prompt::new(
            "compare-two-groups",
            Some("Compare two groups with assumption checks, effect sizes, 95% CI, and an individual-values graph."),
            Some(vec![opt_arg("table_name", "Optional column table name or id.")]),
        ),
        Prompt::new(
            "reproduce-in-r",
            Some("Export a standalone reproducible R script and Methods-section summary for an analysis."),
            Some(vec![opt_arg("analysis_name", "Optional analysis name or id.")]),
        ),
    ])
}

pub(super) fn get_prompt(request: &GetPromptRequestParams) -> Result<GetPromptResponse, ErrorData> {
    let (description, text) = match request.name.as_str() {
        "analyze-dose-response" => {
            let table = arg_str(request, "table_name").unwrap_or("the active XY dose-response table");
            let model = arg_str(request, "model").unwrap_or("sigmoidal 4PL (variable slope)");
            (
                "Dose-response curve fitting workflow",
                format!(
                    "Use Titer MCP tools to inspect open projects (`titer_list_projects`), locate {table}, verify X/Y units and log transformation, run `nonlinear-regression` with model `{model}`, inspect R², IC50/EC50 95% CI and residual checks, and propose a clean XY curve graph."
                ),
            )
        }
        "audit-assumptions" => {
            let table = arg_str(request, "table_name").unwrap_or("the active table");
            let analysis = arg_str(request, "analysis_name").unwrap_or("the planned comparison");
            (
                "Statistical assumption audit workflow",
                format!(
                    "Inspect {table} with Titer MCP tools. Before interpreting {analysis}, check sample size per group, missing/excluded cells, Shapiro-Wilk normality, variance homogeneity, and potential outliers. Explain whether a parametric, Welch, or non-parametric test is most appropriate."
                ),
            )
        }
        "prepare-nature-figure" => {
            let graphs = arg_str(request, "graph_names").unwrap_or("the relevant project graphs");
            let span = arg_str(request, "span").unwrap_or("full");
            let width_mm = if span.eq_ignore_ascii_case("single") { 89 } else { 183 };
            (
                "Nature-style multi-panel figure workflow",
                format!(
                    "Inspect {graphs} and harmonize typography, line weights, outward ticks, open frames, and colorblind-safe Okabe-Ito palette for a Nature {span} figure ({width_mm} mm wide, 5 pt ticks, 7 pt axis labels, >= 300 DPI). Report any legibility warnings before exporting."
                ),
            )
        }
        "compare-two-groups" => {
            let table = arg_str(request, "table_name").unwrap_or("the active two-group column table");
            (
                "Two-group comparison workflow",
                format!(
                    "Inspect {table}, confirm whether observations are paired or independent, check normality and variance assumptions, run `compare-two-groups`, and summarize the exact statistic, df, P value, mean/median difference, 95% CI, and effect size."
                ),
            )
        }
        "reproduce-in-r" => {
            let analysis = arg_str(request, "analysis_name").unwrap_or("the active analysis");
            (
                "Reproducible R script and Methods export workflow",
                format!(
                    "Locate {analysis} in the open Titer project, read its results and parameters, export a standalone executable R script with pinned R/webR/package versions (or summarize the Methods sentence), and confirm how to verify numerical parity locally."
                ),
            )
        }
        other => {
            return Err(ErrorData::invalid_params(
                format!("Unknown MCP prompt: {other}"),
                None,
            ));
        }
    };

    Ok(GetPromptResult::new(vec![PromptMessage::new_text(Role::User, text)])
        .with_description(description)
        .into())
}

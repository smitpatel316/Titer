//! Headless CLI analysis-results export (`titer results <project> ...`).
//!
//! Reads cached analysis results from a `.hlx` project or `.pzt` template
//! in sidebar order and formats them as Markdown, JSON, or CSV without
//! launching the GUI or booting webR.

use crate::cli::{
    check_duplicate_node_ids, check_project_extension, csv_escape, project_and_nodes,
    read_project_file,
};
use serde_json::{Map, Value};

#[derive(Debug, Clone)]
struct AnalysisEntry {
    id: String,
    name: String,
    analysis_type: String,
    subtitle: Option<String>,
    status: &'static str,
    summary: Option<String>,
    equation: Option<String>,
    error: Option<String>,
    // label, formatted, raw (JSON keeps the exact value), and every
    // other stat-row field verbatim (sweep 161: the `p: true`
    // P-value flag — and any further row field — must reach JSON,
    // not vanish between label/value).
    stats: Vec<(String, String, Value, Map<String, Value>)>,
    notes: Option<String>,
    // Sweep 160: every other cachedResult field, verbatim, for the
    // JSON export (groups/comparisons/coefficients/anovaTable/
    // checks/analyzed and the rest) — script consumers must not get
    // a silently partial result.
    extra_sections: Map<String, Value>,
    // Fixed labels of the sections Markdown/CSV do not render, for
    // the explicit not-included notice (never user text).
    omitted_labels: Vec<&'static str>,
}

pub(crate) fn md_cell(text: &str) -> String {
    // Backslashes first, like the TS mdCell (CodeQL): "\|" must not
    // become an escaped backslash plus a live table delimiter.
    let cleaned = text
        .replace(['\r', '\n'], " ")
        .replace('\\', "\\\\")
        .replace('|', "\\|");
    // Sweep 158/161: a name like "[x](url)", "**x**", "<b>x</b>"
    // or "$x$" is text, not a link/emphasis/HTML/math, in
    // headings and table cells.
    let cleaned: String = cleaned
        .chars()
        .flat_map(|c| {
            if "*_`[]<>~&$".contains(c) { // sweep 159/161: ~, & and $ are live too
                vec!['\\', c]
            } else {
                vec![c]
            }
        })
        .collect();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        "—".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Text inside a code span (id, type, equation): a backtick or a
/// CR/LF in a hand-edited value must not break out of the span
/// (sweep 159; shared with the project report).
pub(crate) fn code_id(id: &str) -> String {
    id.replace(['`', '\r', '\n'], "'")
}

/// A pipe-less GFM table delimiter row ("---|---", ":-- | --:"):
/// it turns the line above it into a table header (sweep 159).
fn is_table_delimiter(trimmed: &str) -> bool {
    let body = trimmed.trim_end();
    let body = body.strip_suffix('|').unwrap_or(body);
    body.contains('|')
        && body.split('|').all(|cell| {
            let cell = cell.trim();
            let cell = cell.strip_prefix(':').unwrap_or(cell);
            let cell = cell.strip_suffix(':').unwrap_or(cell);
            !cell.is_empty() && cell.chars().all(|c| c == '-')
        })
}

/// Inline-escape a note/summary line (sweep 160/161, TS parity):
/// "[x](url)", "<img>", "`code`", "~~gone~~", "&" and "$math$"
/// are the user's text, not live markup — but the note markers **bold**,
/// *italic* and __underline__ stay live, so * and _ are not
/// escaped. A character already backslash-escaped (odd run of
/// backslashes) is left alone, so pre-escaped text never doubles.
fn note_inline_escape(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut slashes = 0usize;
    for c in line.chars() {
        if "<>[]`~&$".contains(c) && slashes.is_multiple_of(2) {
            out.push('\\');
        }
        out.push(c);
        if c == '\\' {
            slashes += 1;
        } else {
            slashes = 0;
        }
    }
    out
}

/// Leading indent in columns, tabs expanding to the next multiple
/// of 4 (sweep 160, TS parity): " \t# Head" is 4 columns — an
/// indented code block — even though it is neither 4 spaces nor
/// a leading tab.
fn indent_columns(line: &str) -> usize {
    let mut col = 0usize;
    for c in line.chars() {
        match c {
            ' ' => col += 1,
            '\t' => col += 4 - (col % 4),
            _ => break,
        }
    }
    col
}

/// Escape a note line's leading Markdown structure (#, >, -, …): the
/// user's text, not report structure (sweep 157). Shared with the
/// project report so summary/notes escape identically (sweep 159).
pub(crate) fn escape_note_text(text: &str) -> String {
    // Parity with the TS escapeNoteText (sweep 158/159): headings,
    // quotes, lists (bulleted and numbered), fences, setext/thematic
    // lines, pipe-less table delimiters, link/footnote reference
    // definitions, indented code and raw HTML are structure, not
    // note text. A lone \r is a line ending too (sweep 159):
    // str::lines splits only on \n / \r\n.
    let normalized = text.replace("\r\n", "\n").replace('\r', "\n");
    normalized
        .lines()
        .map(|raw_line| {
            if indent_columns(raw_line) >= 4 {
                // Dedent to three spaces (sweep 158/160, TS parity):
                // 4+ columns (tabs expanded) is a CommonMark indented
                // code block, and a backslash inside it stays literal.
                // The dedented remainder still needs its own structure
                // escaped (recursion inline-escapes it).
                let rest = raw_line.trim_start();
                if rest.is_empty() {
                    return raw_line.to_string();
                }
                return format!("   {}", escape_note_text(rest));
            }
            // Sweep 160: inline markup first, so a leading "<", "[",
            // "`" or "~" (HTML block, link/footnote reference
            // definition, fence) is already escaped and the
            // structural checks below cannot double-escape it.
            let line_owned = note_inline_escape(raw_line);
            let line = line_owned.as_str();
            let trimmed = line.trim_start();
            let lead = line.len() - trimmed.len();
            // Char-aware (sweep 158): `at` is a byte offset into
            // `trimmed`; slicing one byte panicked on a multibyte
            // first character (e.g. an indented "élan").
            let escape_at = |at: usize| {
                let ch_len = trimmed[at..].chars().next().map_or(0, char::len_utf8);
                format!(
                    "{}\\{}{}",
                    &line[..lead + at],
                    &trimmed[at..at + ch_len],
                    &trimmed[at + ch_len..]
                )
            };
            // Thematic breaks (***/___/---, optionally spaced) and
            // GFM table lines are structure too (sweep 158).
            let thematic = {
                let mut chars = trimmed.chars().filter(|c| !c.is_whitespace());
                match chars.next() {
                    Some(c @ ('*' | '_' | '-')) => {
                        trimmed.matches(c).count() >= 3 && chars.all(|x| x == c)
                    }
                    _ => false,
                }
            };
            if thematic || trimmed.starts_with('|') {
                return escape_at(0);
            }
            // Sweep 159: pipe-less table delimiter rows and setext
            // underlines of any length ("=", "==", "--" — the old
            // patterns needed 3+) are structure too. (Link/footnote
            // reference definitions, HTML blocks and fences need no
            // check here: note_inline_escape above already escaped
            // their leading "[", "<", "`" and "~".)
            let setext = {
                let t = trimmed.trim_end();
                !t.is_empty() && (t.chars().all(|c| c == '=') || t.chars().all(|c| c == '-'))
            };
            if setext || is_table_delimiter(trimmed) {
                return escape_at(0);
            }
            // Sweep 160/161: a leading "$$" opens a GitHub math
            // block; note_inline_escape above already escaped every
            // "$", so this only guards a pre-escaped variant.
            if let Some(rest) = trimmed.strip_prefix("$$") {
                return format!("{}\\$\\${rest}", &line[..lead]);
            }
            match trimmed.chars().next() {
                Some('#') => {
                    let hashes = trimmed.chars().take_while(|c| *c == '#').count();
                    if hashes <= 6
                        && trimmed[hashes..].chars().next().is_none_or(|c| c.is_whitespace())
                    {
                        escape_at(0)
                    } else {
                        line.to_string()
                    }
                }
                Some('>') => escape_at(0),
                Some(c @ ('-' | '+' | '*')) => {
                    let rest = &trimmed[1..];
                    if rest.is_empty()
                        || rest.starts_with(char::is_whitespace)
                        || (c == '-'
                            && trimmed.chars().all(|c| c == '-' || c.is_whitespace())
                            && trimmed.matches('-').count() >= 3)
                    {
                        escape_at(0)
                    } else {
                        line.to_string()
                    }
                }
                Some(c) if c.is_ascii_digit() => {
                    let digits = trimmed.chars().take_while(|c| c.is_ascii_digit()).count();
                    let rest = &trimmed[digits..];
                    // Sweep 160: a bare ordered marker ("1.", "1)"
                    // with no trailing space) is an empty list item.
                    if (rest.starts_with('.') || rest.starts_with(')'))
                        && (rest[1..].is_empty()
                            || rest[1..].starts_with(char::is_whitespace))
                    {
                        escape_at(digits)
                    } else {
                        line.to_string()
                    }
                }
                _ => line.to_string(),
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

pub(crate) fn format_json_value(v: &Value) -> String {
    match v {
        Value::Null => "—".to_string(),
        // Sweep 156: the exact literal from the file — the old %.6/%.4e
        // formatting silently rounded exported values (1234567 -> 1.2346e6).
        Value::Number(n) => n.to_string(),
        Value::String(s) => s.clone(),
        Value::Bool(b) => b.to_string(),
        other => other.to_string(),
    }
}

/// The analysis type a cached result must match, mirroring the
/// desktop loader (project-file.ts): a well-formed plugin id
/// (`plugin:<plugin>:<analysis>`, exact case) wins; a malformed
/// plugin id is dropped and the built-in `analysisType` is used,
/// lowercased — so a hand-edited `"ANOVA"` node still matches its
/// saved `"anova"` result (CodeRabbit #464). Blank ids are missing.
pub(crate) fn analysis_type_of(node: &Value) -> Option<String> {
    if let Some(plugin_id) = node.get("pluginAnalysisId").and_then(Value::as_str) {
        let mut parts = plugin_id.split(':');
        if let (Some("plugin"), Some(plugin), Some(analysis), None) =
            (parts.next(), parts.next(), parts.next(), parts.next())
        {
            if !plugin.is_empty() && !analysis.is_empty() {
                return Some(plugin_id.to_string());
            }
        }
    }
    node.get("analysisType")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_lowercase)
}

/// Shared plausibility bar for a cached result (sweep 157): the app
/// reader (readCachedResult, project-file.ts) only trusts a saved
/// result whose testType is this analysis, with readable stats
/// (every stat an object with a string label and a present
/// null/string/finite-number value), a groups array and string
/// notes. A node with no resolvable type id is implausible even if
/// testType is "unknown" — there is nothing to match against.
pub(crate) fn cached_result_plausible(node: &Value, obj: &Value) -> bool {
    obj.is_object()
        && analysis_type_of(node)
            .is_some_and(|t| obj.get("testType").and_then(Value::as_str) == Some(t.as_str()))
        && obj.get("stats").and_then(Value::as_array).is_some_and(|stats| {
            stats.iter().all(|s| {
                s.is_object()
                    && s.get("label").and_then(Value::as_str).is_some()
                    && match s.get("value") {
                        Some(Value::Null) | Some(Value::String(_)) => true,
                        Some(Value::Number(n)) => n.as_f64().is_some_and(f64::is_finite),
                        _ => false,
                    }
            })
        })
        && obj.get("groups").and_then(Value::as_array).is_some()
        && obj.get("notes").and_then(Value::as_str).is_some()
}

pub(crate) const MALFORMED_CACHED_RESULT: &str =
    "cached result couldn't be read by this version (stale or malformed) — open the project in Titer and recompute";

/// A stored error string, normalized once for every format: newlines
/// flattened, trimmed, and blank becomes "unknown error" (sweep 157).
pub(crate) fn normalized_cached_error(obj: &Value) -> Option<String> {
    let err = obj.get("error").and_then(Value::as_str)?;
    let cleaned = err.replace(['\r', '\n'], " ");
    let trimmed = cleaned.trim();
    Some(if trimmed.is_empty() {
        "unknown error".to_string()
    } else {
        trimmed.to_string()
    })
}

/// A string field trimmed, with blank dropped, so Markdown/JSON/CSV
/// agree on subtitle/summary/equation/notes (sweep 157).
pub(crate) fn trimmed_field(obj: &Value, key: &str) -> Option<String> {
    obj.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

/// Cached-result sections the CLI Markdown/CSV exports do not render
/// (sweep 160), key -> fixed notice label. Mirrors the tables the TS
/// results Markdown renders (analyzed/groups/comparisons/
/// coefficients/anovaTable/checks) plus its omitted-tables list
/// (results-markdown.ts), so a CLI export never silently passes as
/// the whole result. Labels are constants — no user text reaches
/// the notice, so no escaping is needed there.
const RESULT_SECTIONS: &[(&str, &str)] = &[
    ("analyzed", "data analyzed"),
    ("groups", "group descriptives"),
    ("comparisons", "multiple comparisons"),
    ("coefficients", "coefficients"),
    ("anovaTable", "ANOVA table"),
    ("checks", "assumption checks"),
    ("normality", "normality"),
    ("matrix", "correlation matrix"),
    ("effectSizes", "effect sizes"),
    ("vif", "multicollinearity (VIF)"),
    ("covariance", "covariance matrix"),
    ("residuals", "residuals"),
    ("residualDiagnostics", "residual diagnostics"),
    ("fit", "best-fit values"),
    ("curve", "fitted curve"),
    ("interpolated", "interpolated unknowns"),
    ("varianceComponents", "variance components"),
    ("correlations", "correlations"),
    ("areas", "areas under curve"),
    ("gofCategories", "goodness-of-fit categories"),
    ("survivalGroups", "survival groups"),
    ("hazardRatios", "hazard ratios"),
    ("rocCurve", "ROC curve"),
    ("pcaVariance", "PCA variance"),
    ("pcaLoadings", "PCA loadings"),
    ("pcaScores", "PCA scores"),
    ("kmeansClusters", "K-means clusters"),
    ("kmeansAssignments", "K-means assignments"),
    ("hclustClusters", "hierarchical clusters"),
    ("hclustAssignments", "hierarchical assignments"),
    ("choosingK", "choosing K"),
    ("frequencyBins", "frequency distribution"),
    ("curveOutliers", "curve outliers"),
    ("fractionsOfTotal", "fractions of total"),
    ("rowMeans", "row means"),
    ("outlierGroups", "outlier groups"),
    ("fitted", "fitted values"),
    ("normalized", "normalized values"),
    ("transformed", "transformed values"),
    ("transposed", "transposed table"),
    ("extracted", "extracted table"),
    ("cleanedData", "cleaned data"),
    ("convertedColumns", "converted columns"),
    ("prunedRows", "pruned rows"),
    ("baselineRemoved", "baseline-removed values"),
    ("columnMath", "column math"),
    ("pValueRows", "stack of P values"),
    ("kmeansConsensus", "K-means consensus"),
    ("kmeansConsensusRecommendations", "K-means consensus recommendations"),
    ("hclustDendrogram", "hierarchical dendrogram"),
    ("derivedCurves", "derived curves"),
    ("generatedCurves", "generated curves"),
    ("parameterValues", "parameter values"),
    ("monteCarlo", "Monte Carlo"),
    ("difference", "difference"),
];

/// Companion fields that only qualify a section above (its label,
/// effect/statistic naming, fit parameters): present alongside their
/// section they add no separate omitted table; present alone they
/// are still data the export drops, so they count as other data.
const RESULT_COMPANIONS: &[(&str, &str)] = &[
    ("comparisonsLabel", "comparisons"),
    ("comparisonsEffect", "comparisons"),
    ("comparisonsQValues", "comparisons"),
    ("statisticLabel", "coefficients"),
    ("showDependency", "coefficients"),
    ("ligandConcentration", "fit"),
    ("customEquation", "fit"),
    ("centeredX", "fit"),
    ("centeredXs", "fit"),
    ("pValueAdjustedLabel", "pValueRows"),
    ("pValueFlagLabel", "pValueRows"),
];

/// Fields the CLI exports already carry in their own right.
const RESULT_REPRESENTED: &[&str] = &[
    "testType", "subtitle", "summary", "equation", "stats", "notes", "error",
];

fn section_present(obj: &Value, key: &str) -> bool {
    // TS predicate: present and, for arrays, non-empty.
    match obj.get(key) {
        Some(Value::Null) | None => false,
        Some(Value::Array(rows)) => !rows.is_empty(),
        Some(_) => true,
    }
}

/// A cached field carries data worth naming/preserving (sweep 161):
/// null, an empty array/object and a blank string are the absence
/// of data, not "other result data" — but `false` and `0` are
/// values. Guards the omitted notice's other-data check and which
/// colliding/non-string fields nest under cached_result_extra
/// below. It does not guard an original cached_result_extra: that
/// key is preserved whenever it exists, empty/null/blank included
/// (CodeRabbit #495).
fn value_present(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::Array(rows) => !rows.is_empty(),
        Value::Object(map) => !map.is_empty(),
        Value::String(s) => !s.trim().is_empty(),
        Value::Bool(_) | Value::Number(_) => true,
    }
}

/// Cached-result keys that collide with the JSON export's own
/// top-level fields (sweep 161): a hand-edited cachedResult
/// carrying its own "id"/"name"/"analysis_type"/"status" must not
/// rewrite the export's — nor vanish silently (the old or_insert
/// discarded it). They nest under cached_result_extra instead.
const RESULT_COLLIDING: &[&str] = &["id", "name", "analysis_type", "status"];

/// Represented fields whose non-string value the exports drop
/// (sweep 161): trimmed_field/normalized_cached_error only read
/// strings, so a numeric/object subtitle, summary, equation or
/// error vanished from every format — excluded from the JSON
/// passthrough as "represented" yet never actually carried.
/// String values are represented (trimmed) and stay top-level.
const RESULT_STRING_FIELDS: &[&str] = &["subtitle", "summary", "equation", "error"];

/// True when `obj` carries a colliding or unrepresented field
/// with a present value — data Markdown/CSV do not render, so
/// the omitted notice must name it (sweep 161).
fn has_unrepresented_fields(obj: &Value) -> bool {
    obj.as_object().is_some_and(|map| {
        map.iter().any(|(key, value)| {
            value_present(value)
                && (RESULT_COLLIDING.contains(&key.as_str())
                    || (RESULT_STRING_FIELDS.contains(&key.as_str()) && !value.is_string()))
        })
    })
}

/// Fixed labels of every cached-result section present in `obj`
/// that the Markdown/CSV exports do not render (sweep 160), plus
/// "other result data" for any field outside the known sections —
/// a hand-edited or newer field must not vanish silently either.
pub(crate) fn omitted_result_labels(obj: &Value) -> Vec<&'static str> {
    let mut labels: Vec<&'static str> = RESULT_SECTIONS
        .iter()
        .filter(|(key, _)| section_present(obj, key))
        .map(|(_, label)| *label)
        .collect();
    // Sweep 161: an unknown/companion field only counts when it
    // carries a present value — a null/empty hand-edited field is
    // not "other result data" the export is hiding. Colliding and
    // non-string represented fields count too: Markdown/CSV render
    // neither, so the notice names them.
    let has_other = has_unrepresented_fields(obj)
        || obj.as_object().is_some_and(|map| {
            map.iter().any(|(key, value)| {
                value_present(value)
                    && !RESULT_REPRESENTED.contains(&key.as_str())
                    && !RESULT_SECTIONS.iter().any(|(section, _)| section == key)
                    && !RESULT_COMPANIONS
                        .iter()
                        .any(|(companion, parent)| companion == key && section_present(obj, parent))
            })
        });
    if has_other {
        labels.push("other result data");
    }
    labels
}

/// Every cached-result field the JSON export does not already carry
/// under its own name, verbatim (sweep 160): groups, comparisons,
/// coefficients, anovaTable, checks, analyzed, their companions and
/// any further section, so JSON consumers get the full result.
/// Sweep 161: fields that collide with the export's own top-level
/// names (id/name/analysis_type/status) and non-string represented
/// fields (subtitle/summary/equation/error, which the string
/// readers drop) nest under cached_result_extra instead of being
/// discarded by format_json's or_insert or excluded as
/// "represented" — present values only (value_present), mirroring
/// the notice. An original cached_result_extra is the exception:
/// it nests inside the new one whenever the key exists, even when
/// empty/null/blank (CodeRabbit #495). Other unrepresented fields
/// pass through verbatim at the top level regardless of presence.
pub(crate) fn extra_result_sections(obj: &Value) -> Map<String, Value> {
    let mut extra = Map::new();
    let mut nested = Map::new();
    if let Some(map) = obj.as_object() {
        for (key, value) in map {
            if RESULT_COLLIDING.contains(&key.as_str())
                || (RESULT_STRING_FIELDS.contains(&key.as_str()) && !value.is_string())
            {
                if value_present(value) {
                    nested.insert(key.clone(), value.clone());
                }
            } else if key != "cached_result_extra"
                && !RESULT_REPRESENTED.contains(&key.as_str())
            {
                extra.insert(key.clone(), value.clone());
            }
        }
        // A cachedResult that itself carries cached_result_extra:
        // pass it through untouched when nothing nests; when fields
        // do nest, keep the original inside the nest (its key
        // cannot collide with a nested field name) so neither
        // overwrites the other.
        if let Some(original) = map.get("cached_result_extra") {
            if nested.is_empty() {
                extra.insert("cached_result_extra".to_string(), original.clone());
            } else {
                // CodeRabbit #495: preserve the original whenever the
                // key exists, empty/null/blank included — it passed
                // through unchanged before the nesting existed.
                nested.insert("cached_result_extra".to_string(), original.clone());
            }
        }
    }
    if !nested.is_empty() {
        extra.insert(
            "cached_result_extra".to_string(),
            Value::Object(nested),
        );
    }
    extra
}

/// The not-included notice, mirroring the TS copy wording
/// ("Additional result tables in Titer are not included in this
/// copy: …") with "export" for the CLI formats (sweep 160).
pub(crate) fn omitted_notice(labels: &[&str]) -> Option<String> {
    (!labels.is_empty()).then(|| {
        format!(
            "_Additional result tables in Titer are not included in this export: {}._",
            labels.join(", ")
        )
    })
}

fn ordered_analysis_ids(project: &Map<String, Value>, nodes: &Map<String, Value>) -> Vec<String> {
    let mut out = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let child_order = project.get("childOrder").and_then(Value::as_object);

    if let Some(root_order) = project.get("rootOrder").and_then(Value::as_array) {
        for root_id in root_order.iter().filter_map(Value::as_str) {
            if let Some(node) = nodes.get(root_id) {
                if node.get("type").and_then(Value::as_str) == Some("analysis")
                    && seen.insert(root_id.to_string())
                {
                    out.push(root_id.to_string());
                }
            }
            if let Some(children) = child_order
                .and_then(|co| co.get(root_id))
                .and_then(Value::as_array)
            {
                for cid in children.iter().filter_map(Value::as_str) {
                    if let Some(node) = nodes.get(cid) {
                        if node.get("type").and_then(Value::as_str) == Some("analysis")
                            && seen.insert(cid.to_string())
                        {
                            out.push(cid.to_string());
                        }
                    }
                }
            }
        }
    }

    let mut rest: Vec<String> = nodes
        .iter()
        .filter(|(id, node)| {
            !seen.contains(id.as_str())
                && node.get("type").and_then(Value::as_str) == Some("analysis")
        })
        .map(|(id, _)| id.clone())
        .collect();
    // Sweep 156: analyses missing from rootOrder/childOrder (hand-edited
    // or older files) belong under their parent table, as the app reader
    // appends them — not sorted by opaque id at the very end.
    rest.sort();
    for id in rest {
        let parent = nodes
            .get(&id)
            .and_then(|n| n.get("parentId"))
            .and_then(Value::as_str);
        // CodeRabbit #461: a parent table with no listed analyses never
        // enters `out`, so anchor on its rootOrder slot instead — insert
        // after the last listed analysis at or before that slot.
        let root_slot = |id: &str| -> Option<usize> {
            project
                .get("rootOrder")
                .and_then(Value::as_array)
                .and_then(|roots| roots.iter().position(|r| r.as_str() == Some(id)))
        };
        let insert_at = parent.and_then(|pid| {
            let direct = out
                .iter()
                .rposition(|existing| {
                    existing == pid
                        || nodes
                            .get(existing)
                            .and_then(|n| n.get("parentId"))
                            .and_then(Value::as_str)
                            == Some(pid)
                })
                .map(|pos| pos + 1);
            direct.or_else(|| {
                let parent_slot = root_slot(pid)?;
                let slot_of = |existing: &str| -> Option<usize> {
                    root_slot(existing).or_else(|| {
                        nodes
                            .get(existing)
                            .and_then(|n| n.get("parentId"))
                            .and_then(Value::as_str)
                            .and_then(root_slot)
                    })
                };
                Some(
                    out.iter()
                        .rposition(|existing| {
                            slot_of(existing).is_some_and(|slot| slot <= parent_slot)
                        })
                        .map_or(0, |pos| pos + 1),
                )
            })
        });
        match insert_at {
            Some(pos) => out.insert(pos, id),
            None => out.push(id),
        }
    }
    out
}

fn entry_from_node(id: &str, node: &Value) -> AnalysisEntry {
    let name = node
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or(id)
        .to_string();
    let analysis_type = analysis_type_of(node).unwrap_or_else(|| "unknown".to_string());

    let cached = node.get("cachedResult").filter(|v| !v.is_null());
    match cached {
        None => AnalysisEntry {
            id: id.to_string(),
            name,
            analysis_type,
            subtitle: None,
            status: "not_computed",
            summary: None,
            equation: None,
            error: None,
            stats: Vec::new(),
            notes: None,
            extra_sections: Map::new(),
            omitted_labels: Vec::new(),
        },
        Some(obj) => {
            // Sweep 156/157: a non-object or otherwise implausible
            // cachedResult (corrupt/hand-edited/stale file) must not
            // report status "ready" — mirror the app reader's bar
            // (cached_result_plausible) so stale/foreign numbers never
            // export as current. A stored error string still wins.
            if !cached_result_plausible(node, obj) && normalized_cached_error(obj).is_none() {
                return AnalysisEntry {
                    id: id.to_string(),
                    name,
                    analysis_type,
                    subtitle: None,
                    status: "error",
                    summary: None,
                    equation: None,
                    error: Some(MALFORMED_CACHED_RESULT.to_string()),
                    stats: Vec::new(),
                    notes: None,
                    extra_sections: Map::new(),
                    omitted_labels: Vec::new(),
                };
            }
            // Note: app-written files never store an error here
            // (cachedResult is the last successful result), so a failing
            // analysis reports its old success or not_computed; this
            // branch only serves hand-written files (sweep 156).
            if let Some(err) = normalized_cached_error(obj) {
                return AnalysisEntry {
                    id: id.to_string(),
                    name,
                    analysis_type,
                    subtitle: None,
                    status: "error",
                    summary: None,
                    equation: None,
                    error: Some(err),
                    stats: Vec::new(),
                    notes: None,
                    extra_sections: Map::new(),
                    omitted_labels: Vec::new(),
                };
            }
            let subtitle = trimmed_field(obj, "subtitle");
            let summary = trimmed_field(obj, "summary");
            let equation = trimmed_field(obj, "equation");
            let notes = trimmed_field(obj, "notes");
            let mut stats = Vec::new();
            if let Some(arr) = obj.get("stats").and_then(Value::as_array) {
                for row in arr {
                    let label = row
                        .get("label")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    // Sweep 160: keep empty-label rows, as the
                    // report does — Markdown renders the label as
                    // — (md_cell), JSON/CSV keep the exact "".
                    let raw = row.get("value").cloned().unwrap_or(Value::Null);
                    let val = format_json_value(&raw);
                    // Sweep 161: carry the row's remaining fields
                    // (the `p` P-value flag above all) for JSON.
                    let mut row_extra = Map::new();
                    if let Some(row_obj) = row.as_object() {
                        for (key, value) in row_obj {
                            if key != "label" && key != "value" {
                                row_extra.insert(key.clone(), value.clone());
                            }
                        }
                    }
                    stats.push((label, val, raw, row_extra));
                }
            }
            AnalysisEntry {
                id: id.to_string(),
                name,
                analysis_type,
                subtitle,
                status: "ready",
                summary,
                equation,
                error: None,
                stats,
                notes,
                extra_sections: extra_result_sections(obj),
                omitted_labels: omitted_result_labels(obj),
            }
        }
    }
}

fn format_markdown(path: &str, entries: &[AnalysisEntry]) -> String {
    let mut parts = vec![format!("# Analysis Results — {}", md_cell(path))];
    if entries.is_empty() {
        parts.push("_No analyses found in this project._".to_string());
        return format!("{}\n", parts.join("\n\n"));
    }
    for e in entries {
        let mut block = vec![format!("## {} (`{}`)", md_cell(&e.name), code_id(&e.id))];
        if let Some(sub) = &e.subtitle {
            block.push(format!("_{}_", md_cell(sub)));
        }
        // Sweep 160: the analysis type always shows — a subtitle
        // is additional, it does not replace the type.
        block.push(format!("Type: `{}`", code_id(&e.analysis_type)));
        match e.status {
            "not_computed" => block.push("Status: _not computed (no cached result stored)_".to_string()),
            "error" => block.push(format!(
                "Status: **error** — {}",
                md_cell(e.error.as_deref().unwrap_or("unknown error"))
            )),
            _ => {
                if let Some(summary) = &e.summary {
                    if !summary.trim().is_empty() {
                        block.push(format!("**Summary:** {}", escape_note_text(summary.trim())));
                    }
                }
                if let Some(eq) = &e.equation {
                    if !eq.trim().is_empty() {
                        block.push(format!("**Equation:** `{}`", code_id(eq.trim())));
                    }
                }
                if !e.stats.is_empty() {
                    let mut table = vec![
                        "| Metric | Value |".to_string(),
                        "| --- | --- |".to_string(),
                    ];
                    for (label, value, _, _) in &e.stats {
                        table.push(format!("| {} | {} |", md_cell(label), md_cell(value)));
                    }
                    block.push(table.join("\n"));
                }
                if let Some(notes) = &e.notes {
                    block.push(format!("**Notes:** {}", escape_note_text(notes.trim())));
                }
                if let Some(notice) = omitted_notice(&e.omitted_labels) {
                    block.push(notice);
                }
            }
        }
        parts.push(block.join("\n\n"));
    }
    format!("{}\n", parts.join("\n\n"))
}

fn format_json(path: &str, entries: &[AnalysisEntry]) -> Result<String, String> {
    let analyses: Vec<Value> = entries
        .iter()
        .map(|e| {
            let stats: Vec<Value> = e
                .stats
                .iter()
                .map(|(label, _, raw, row_extra)| {
                    let mut row = serde_json::json!({ "label": label, "value": raw });
                    // Sweep 161: the row's other fields (`p: true`
                    // P-value flag, …) ride along verbatim; they
                    // were collected excluding label/value, so they
                    // cannot rewrite either.
                    if let Some(map) = row.as_object_mut() {
                        for (key, value) in row_extra {
                            map.entry(key.clone()).or_insert_with(|| value.clone());
                        }
                    }
                    row
                })
                .collect();
            let mut analysis = serde_json::json!({
                "id": e.id,
                "name": e.name,
                "analysis_type": e.analysis_type,
                "subtitle": e.subtitle,
                "status": e.status,
                "summary": e.summary,
                "equation": e.equation,
                "error": e.error,
                "stats": stats,
                "notes": e.notes,
            });
            // Sweep 160/161: pass the full remaining cached result
            // through under its own field names (groups,
            // comparisons, coefficients, anovaTable, checks,
            // analyzed, …) — never overriding the fields above,
            // so a hand-edited "status"/"stats" key inside
            // cachedResult cannot rewrite the export's own.
            // Colliding/unrepresented fields already nest under
            // cached_result_extra (extra_result_sections), so this
            // or_insert no longer discards them.
            if let Some(map) = analysis.as_object_mut() {
                for (key, value) in &e.extra_sections {
                    map.entry(key.clone()).or_insert_with(|| value.clone());
                }
            }
            analysis
        })
        .collect();
    serde_json::to_string_pretty(&serde_json::json!({
        "project": path,
        "analysis_count": analyses.len(),
        "analyses": analyses,
    }))
    .map(|s| format!("{s}\n"))
    .map_err(|e| format!("Could not serialize results JSON: {e}"))
}

/// One CSV cell: spreadsheet formula guard (a name/label starting with
/// =, +, -, @ from a shared project file must not become a live formula;
/// mirrors prism-script's csvField) plus the shared quoting.
fn csv_cell(field: &str) -> String {
    // CodeRabbit #461: spreadsheets also evaluate "\t=1+1" / " =1+1" —
    // test the first character after leading spaces/tabs.
    let trimmed = field.trim_start_matches([' ', '\t']);
    let first = trimmed.chars().next();
    let numeric = trimmed.parse::<f64>().is_ok();
    let guarded = match first {
        Some('=') | Some('@') => format!("'{field}"),
        Some('+') | Some('-') if !numeric => format!("'{field}"),
        _ => field.to_string(),
    };
    csv_escape(&guarded)
}

fn format_csv(entries: &[AnalysisEntry]) -> String {
    let mut lines = vec!["analysis_id,analysis_name,analysis_type,status,label,value".to_string()];
    for e in entries {
        let mut metadata_emitted = false;
        // CodeRabbit #461: metadata rows are results too — emit them
        // even when stats is empty (e.g. area-under-curve subtitle/notes).
        for (label, value) in [
            ("subtitle", &e.subtitle),
            ("summary", &e.summary),
            ("equation", &e.equation),
            ("notes", &e.notes),
        ] {
            if let Some(value) = value.as_deref().filter(|s| !s.trim().is_empty()) {
                metadata_emitted = true;
                lines.push(format!(
                    "{},{},{},{},{},{}",
                    csv_cell(&e.id),
                    csv_cell(&e.name),
                    csv_cell(&e.analysis_type),
                    csv_cell(e.status),
                    csv_cell(label),
                    csv_cell(value),
                ));
            }
        }
        // Sweep 160: name the sections CSV does not carry, as a
        // metadata row, instead of silently omitting them.
        if !e.omitted_labels.is_empty() {
            metadata_emitted = true;
            lines.push(format!(
                "{},{},{},{},{},{}",
                csv_cell(&e.id),
                csv_cell(&e.name),
                csv_cell(&e.analysis_type),
                csv_cell(e.status),
                csv_cell("additional_result_tables_not_included"),
                csv_cell(&e.omitted_labels.join(", ")),
            ));
        }
        if e.stats.is_empty() {
            // Sweep 156: the error text belongs in the value column,
            // labelled "error" — not stuffed into the label column.
            // Sweep 157: the blank placeholder row only stands in when
            // nothing else was emitted — metadata rows already carry
            // the analysis, a phantom blank row after them is noise.
            let row = match &e.error {
                Some(err) => Some(("error", err.as_str())),
                None if !metadata_emitted => Some(("", "")),
                None => None,
            };
            if let Some((label, value)) = row {
                lines.push(format!(
                    "{},{},{},{},{},{}",
                    csv_cell(&e.id),
                    csv_cell(&e.name),
                    csv_cell(&e.analysis_type),
                    csv_cell(e.status),
                    csv_cell(label),
                    csv_cell(value)
                ));
            }
        } else {
            for (label, value, _, _) in &e.stats {
                lines.push(format!(
                    "{},{},{},{},{},{}",
                    csv_cell(&e.id),
                    csv_cell(&e.name),
                    csv_cell(&e.analysis_type),
                    csv_cell(e.status),
                    csv_cell(label),
                    csv_cell(value),
                ));
            }
        }
    }
    format!("{}\n", lines.join("\n"))
}

/// Export cached analysis results from a `.hlx` project or `.pzt` template.
pub fn export_project_results(
    path: &str,
    analysis_filter: Option<&str>,
    format: &str,
) -> Result<String, String> {
    let fmt = format.trim().to_ascii_lowercase();
    if !matches!(fmt.as_str(), "markdown" | "md" | "json" | "csv") {
        return Err(format!(
            "Unsupported format \"{format}\" — expected one of: markdown, json, csv."
        ));
    }
    let _ = check_project_extension(path, "results")?;
    let (bytes, val) = read_project_file(path)?;
    check_duplicate_node_ids(path, &bytes)?;
    let (project, nodes) = project_and_nodes(path, &val)?;

    let all_entries: Vec<AnalysisEntry> = ordered_analysis_ids(project, nodes)
        .into_iter()
        .filter_map(|id| nodes.get(&id).map(|node| entry_from_node(&id, node)))
        .collect();

    let selected: Vec<AnalysisEntry> = match analysis_filter.map(str::trim).filter(|s| !s.is_empty()) {
        None => all_entries,
        Some(needle) => {
            if let Some(exact) = all_entries.iter().find(|e| e.id == needle) {
                vec![exact.clone()]
            } else {
                let lower = needle.to_lowercase(); // sweep 156: Unicode names
                let by_name: Vec<AnalysisEntry> = all_entries
                    .iter()
                    .filter(|e| e.name.to_lowercase() == lower)
                    .cloned()
                    .collect();
                if by_name.len() > 1 {
                    let ids = by_name
                        .iter()
                        .map(|e| e.id.as_str())
                        .collect::<Vec<_>>()
                        .join(", ");
                    return Err(format!(
                        "\"{needle}\" matches {} analyses in \"{path}\" ({ids}) — filter by id with -a <id>.",
                        by_name.len()
                    ));
                }
                if by_name.is_empty() {
                    let available = if all_entries.is_empty() {
                        "(none)".to_string()
                    } else {
                        all_entries
                            .iter()
                            .map(|e| format!("{} ({})", e.name, e.id))
                            .collect::<Vec<_>>()
                            .join(", ")
                    };
                    return Err(format!(
                        "No analysis matching \"{needle}\" in \"{path}\". Available: {available}"
                    ));
                }
                by_name
            }
        }
    };

    match fmt.as_str() {
        "json" => format_json(path, &selected),
        "csv" => Ok(format_csv(&selected)),
        _ => Ok(format_markdown(path, &selected)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn write_fixture(name: &str, contents: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("titer-cli-results-{}-{}", name, std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let path = dir.join("sample.hlx");
        std::fs::write(&path, contents).expect("write fixture");
        path
    }

    fn sample_json() -> String {
        serde_json::json!({
            "app": "titer",
            "project": {
                "rootOrder": ["t1"],
                "childOrder": { "t1": ["a1", "a2", "a3"] },
                "nodes": {
                    "t1": { "id": "t1", "type": "table", "name": "Data", "parentId": null },
                    "a1": {
                        "id": "a1",
                        "type": "analysis",
                        "name": "T-test | Main",
                        "parentId": "t1",
                        "analysisType": "compare-two-groups",
                        "cachedResult": {
                            "testType": "compare-two-groups",
                            "groups": [],
                            "subtitle": "Unpaired t test",
                            "summary": "Groups differed.",
                            "equation": "diff = 4.2",
                            "stats": [
                                { "label": "t", "value": 3.5 },
                                { "label": "P value", "value": 0.0082 }
                            ],
                            "notes": "Two-tailed"
                        }
                    },
                    "a2": {
                        "id": "a2",
                        "type": "analysis",
                        "name": "Pending ANOVA",
                        "parentId": "t1",
                        "analysisType": "anova"
                    },
                    "a3": {
                        "id": "a3",
                        "type": "analysis",
                        "name": "Failed Fit",
                        "parentId": "t1",
                        "analysisType": "nonlinear-regression",
                        "cachedResult": { "error": "Singular gradient" }
                    }
                }
            }
        })
        .to_string()
    }

    #[test]
    fn exports_markdown_json_and_csv_in_sidebar_order() {
        let path = write_fixture("formats", &sample_json());
        let p = path.to_str().unwrap();

        let md = export_project_results(p, None, "markdown").expect("markdown");
        assert!(md.contains("## T-test \\| Main (`a1`)"));
        assert!(md.contains("| t | 3.5 |"));
        assert!(md.contains("_not computed"));
        assert!(md.contains("Singular gradient"));
        let a1_pos = md.find("(`a1`)").unwrap();
        let a2_pos = md.find("(`a2`)").unwrap();
        let a3_pos = md.find("(`a3`)").unwrap();
        assert!(a1_pos < a2_pos && a2_pos < a3_pos);

        let js: Value =
            serde_json::from_str(&export_project_results(p, None, "json").expect("json")).expect("parse");
        assert_eq!(js["analysis_count"], 3);
        assert_eq!(js["analyses"][0]["status"], "ready");
        assert_eq!(js["analyses"][0]["stats"][0]["value"], 3.5); // raw number, not a formatted string
        assert_eq!(js["analyses"][1]["status"], "not_computed");
        assert_eq!(js["analyses"][2]["status"], "error");

        let csv = export_project_results(p, None, "csv").expect("csv");
        assert!(csv.starts_with("analysis_id,analysis_name,analysis_type,status,label,value\n"));
        assert!(csv.contains("a1,T-test | Main,compare-two-groups,ready,t,3.5"));
        assert!(csv.contains("a2,Pending ANOVA,anova,not_computed,,"));
        assert!(csv.contains("a3,Failed Fit,nonlinear-regression,error,error,Singular gradient"));

        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn filters_by_id_and_case_insensitive_name() {
        let path = write_fixture("filter", &sample_json());
        let p = path.to_str().unwrap();

        let by_id = export_project_results(p, Some("a1"), "json").expect("by id");
        let parsed: Value = serde_json::from_str(&by_id).unwrap();
        assert_eq!(parsed["analysis_count"], 1);
        assert_eq!(parsed["analyses"][0]["id"], "a1");

        let by_name = export_project_results(p, Some("pending anova"), "json").expect("by name");
        let parsed: Value = serde_json::from_str(&by_name).unwrap();
        assert_eq!(parsed["analysis_count"], 1);
        assert_eq!(parsed["analyses"][0]["id"], "a2");

        let err = export_project_results(p, Some("missing"), "markdown").unwrap_err();
        assert!(err.contains("No analysis matching") && err.contains("a1"));

        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn malformed_cached_result_is_error_not_ready() {
        let bad = sample_json().replace(
            "\"cachedResult\":{\"subtitle\"",
            "\"cachedResult\":\"oops\",\"subtitle\"",
        );
        // sample_json is compact serde output; fall back to a direct build
        let contents = if bad.contains("oops") {
            bad
        } else {
            serde_json::json!({"app":"titer","project":{"rootOrder":["a1"],"childOrder":{},
                "nodes":{"a1":{"id":"a1","type":"analysis","name":"Bad","parentId":null,
                "analysisType":"anova","cachedResult":"oops"}}}}).to_string()
        };
        let path = write_fixture("malformed", &contents);
        let js: Value =
            serde_json::from_str(&export_project_results(path.to_str().unwrap(), None, "json").expect("json"))
                .expect("parse");
        assert_eq!(js["analyses"][0]["status"], "error");
        assert!(js["analyses"][0]["error"].as_str().unwrap().contains("malformed"));
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn csv_guards_tab_prefixed_formula_and_keeps_numbers() {
        assert_eq!(csv_cell("\t=1+1"), "'\t=1+1");
        assert_eq!(csv_cell(" =1+1"), "' =1+1");
        assert_eq!(csv_cell("\t@SUM(A1)"), "'\t@SUM(A1)");
        assert_eq!(csv_cell("-1.5"), "-1.5");
        assert_eq!(csv_cell(" -1.5"), " -1.5");
    }

    #[test]
    fn csv_metadata_rows_even_when_stats_empty() {
        let contents = serde_json::json!({"app":"titer","project":{"rootOrder":["a1"],"childOrder":{},
            "nodes":{"a1":{"id":"a1","type":"analysis","name":"AUC","parentId":null,
            "analysisType":"area-under-curve",
            "cachedResult":{"testType":"area-under-curve","groups":[],"stats":[],
            "subtitle":"Area under curve","notes":"\t=1+1"}}}}}).to_string();
        let path = write_fixture("auc", &contents);
        let csv = export_project_results(path.to_str().unwrap(), None, "csv").expect("csv");
        assert!(csv.contains("ready,subtitle,Area under curve"), "{csv}");
        // Notes are trimmed at entry (sweep 157), so the tab is gone
        // before the CSV formula guard quotes the leading "=".
        assert!(csv.contains("ready,notes,'=1+1"), "{csv}");
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn orphan_analysis_lands_under_parent_table_with_no_listed_children() {
        // t1 has no childOrder entry; orphan a9 (parent t1) must come
        // before t2's listed analysis a2, not at the very end.
        let project = serde_json::json!({
            "rootOrder": ["t1", "t2"],
            "childOrder": { "t2": ["a2"] },
            "nodes": {
                "t1": {"id":"t1","type":"table","name":"One","parentId":null},
                "t2": {"id":"t2","type":"table","name":"Two","parentId":null},
                "a2": {"id":"a2","type":"analysis","name":"Listed","parentId":"t2"},
                "a9": {"id":"a9","type":"analysis","name":"Orphan","parentId":"t1"}
            }
        });
        let obj = project.as_object().unwrap();
        let nodes = obj["nodes"].as_object().unwrap();
        assert_eq!(ordered_analysis_ids(obj, nodes), vec!["a9", "a2"]);
    }

    #[test]
    fn plausibility_bar_rejects_missing_value_unknown_type_and_prefers_plugin_id() {
        // Sweep 157: a stat with no `value` key is unreadable.
        let node = serde_json::json!({"analysisType":"anova"});
        let no_value = serde_json::json!({"testType":"anova","groups":[],"notes":"",
            "stats":[{"label":"F"}]});
        assert!(!cached_result_plausible(&node, &no_value));
        // Neither id present: testType "unknown" matches nothing.
        let anonymous = serde_json::json!({});
        let unknown = serde_json::json!({"testType":"unknown","groups":[],"notes":"",
            "stats":[{"label":"F","value":1}]});
        assert!(!cached_result_plausible(&anonymous, &unknown));
        // A well-formed plugin id wins over analysisType (app
        // resolution order), exact case.
        let plugin = serde_json::json!({"analysisType":"anova","pluginAnalysisId":"plugin:my:thing"});
        let by_plugin = serde_json::json!({"testType":"plugin:my:thing","groups":[],"notes":"",
            "stats":[{"label":"F","value":1}]});
        let by_analysis = serde_json::json!({"testType":"anova","groups":[],"notes":"",
            "stats":[{"label":"F","value":1}]});
        assert!(cached_result_plausible(&plugin, &by_plugin));
        assert!(!cached_result_plausible(&plugin, &by_analysis));
        assert_eq!(analysis_type_of(&plugin).as_deref(), Some("plugin:my:thing"));
        // A malformed plugin id is dropped by the desktop loader; the
        // built-in type is lowercased, so "ANOVA" matches its saved
        // "anova" result (CodeRabbit #464).
        let malformed = serde_json::json!({"analysisType":"ANOVA","pluginAnalysisId":"my-plugin"});
        assert_eq!(analysis_type_of(&malformed).as_deref(), Some("anova"));
        assert!(cached_result_plausible(&malformed, &by_analysis));
    }

    #[test]
    fn csv_no_phantom_blank_row_after_metadata_and_blank_fields_normalized() {
        // Sweep 157: metadata + empty stats => exactly the metadata
        // rows, no trailing blank placeholder. Whitespace subtitle is
        // dropped at entry so Markdown falls back to the Type line and
        // JSON agrees (subtitle null, summary/equation trimmed).
        let contents = serde_json::json!({"app":"titer","project":{"rootOrder":["a1"],"childOrder":{},
            "nodes":{"a1":{"id":"a1","type":"analysis","name":"AUC","parentId":null,
            "analysisType":"area-under-curve",
            "cachedResult":{"testType":"area-under-curve","groups":[],"stats":[],
            "subtitle":"  ","summary":"  Done. ","equation":" y = x ","notes":""}}}}}).to_string();
        let path = write_fixture("phantom", &contents);
        let p = path.to_str().unwrap();
        let csv = export_project_results(p, None, "csv").expect("csv");
        assert_eq!(
            csv,
            "analysis_id,analysis_name,analysis_type,status,label,value\n\
             a1,AUC,area-under-curve,ready,summary,Done.\n\
             a1,AUC,area-under-curve,ready,equation,y = x\n"
        );
        let md = export_project_results(p, None, "markdown").expect("md");
        assert!(md.contains("Type: `area-under-curve`"), "{md}");
        assert!(!md.contains("_—_"), "{md}");
        let js: Value =
            serde_json::from_str(&export_project_results(p, None, "json").expect("json")).expect("parse");
        assert_eq!(js["analyses"][0]["subtitle"], Value::Null);
        assert_eq!(js["analyses"][0]["summary"], "Done.");
        assert_eq!(js["analyses"][0]["equation"], "y = x");
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn blank_error_normalizes_to_unknown_error() {
        let contents = serde_json::json!({"app":"titer","project":{"rootOrder":["a1"],"childOrder":{},
            "nodes":{"a1":{"id":"a1","type":"analysis","name":"Bad","parentId":null,
            "analysisType":"anova","cachedResult":{"error":""}}}}}).to_string();
        let path = write_fixture("blank-error", &contents);
        let p = path.to_str().unwrap();
        let js: Value =
            serde_json::from_str(&export_project_results(p, None, "json").expect("json")).expect("parse");
        assert_eq!(js["analyses"][0]["status"], "error");
        assert_eq!(js["analyses"][0]["error"], "unknown error");
        let csv = export_project_results(p, None, "csv").expect("csv");
        assert!(csv.contains("error,error,unknown error"), "{csv}");
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn full_sections_in_json_notice_in_markdown_csv_and_empty_label_kept() {
        // Sweep 160: groups/comparisons/coefficients/anovaTable/
        // checks/analyzed (and any further section) pass through
        // JSON verbatim; Markdown/CSV name what they do not carry
        // instead of silently omitting it; the type shows alongside
        // the subtitle; an empty-label stat row is kept (Markdown
        // —, JSON/CSV exact "").
        let contents = serde_json::json!({"app":"titer","project":{"rootOrder":["a1"],"childOrder":{},
            "nodes":{"a1":{"id":"a1","type":"analysis","name":"ANOVA","parentId":null,
            "analysisType":"anova",
            "cachedResult":{"testType":"anova","subtitle":"One-way ANOVA",
            "analyzed":{"sets":[{"name":"Ctrl","n":3}],"how":"vs"},
            "groups":[{"name":"Ctrl","n":3,"mean":1.5}],
            "comparisons":[{"group1":"Ctrl","group2":"Drug","diff":2.0,"p":0.01}],
            "comparisonsLabel":"Tukey",
            "coefficients":[{"term":"Drug","estimate":2.0}],
            "anovaTable":[{"source":"Treatment","df":1,"f":9.0}],
            "checks":[{"ok":true,"text":"Normality ok"}],
            "normality":[{"name":"Ctrl","p":0.5}],
            "futureSection":{"x":1},
            "stats":[{"label":"","value":1.5},{"label":"F","value":9.0}],
            "notes":""}}}}}).to_string();
        let path = write_fixture("sections160", &contents);
        let p = path.to_str().unwrap();

        let js: Value =
            serde_json::from_str(&export_project_results(p, None, "json").expect("json"))
                .expect("parse");
        let a = &js["analyses"][0];
        assert_eq!(a["groups"][0]["mean"], 1.5, "{a}");
        assert_eq!(a["comparisons"][0]["diff"], 2.0, "{a}");
        assert_eq!(a["comparisonsLabel"], "Tukey", "{a}");
        assert_eq!(a["coefficients"][0]["term"], "Drug", "{a}");
        assert_eq!(a["anovaTable"][0]["f"], 9.0, "{a}");
        assert_eq!(a["checks"][0]["text"], "Normality ok", "{a}");
        assert_eq!(a["analyzed"]["sets"][0]["name"], "Ctrl", "{a}");
        assert_eq!(a["normality"][0]["p"], 0.5, "{a}");
        assert_eq!(a["futureSection"]["x"], 1, "{a}");
        assert_eq!(a["stats"][0]["label"], "", "{a}");

        let md = export_project_results(p, None, "markdown").expect("md");
        assert!(md.contains("_One-way ANOVA_"), "{md}");
        assert!(md.contains("Type: `anova`"), "{md}");
        assert!(md.contains("| — | 1.5 |"), "{md}");
        assert!(
            md.contains(
                "_Additional result tables in Titer are not included in this export: \
                 data analyzed, group descriptives, multiple comparisons, coefficients, \
                 ANOVA table, assumption checks, normality, other result data._"
            ),
            "{md}"
        );

        let csv = export_project_results(p, None, "csv").expect("csv");
        assert!(
            csv.contains(
                "a1,ANOVA,anova,ready,additional_result_tables_not_included,\"data analyzed, group descriptives, multiple comparisons, coefficients, ANOVA table, assumption checks, normality, other result data\""
            ),
            "{csv}"
        );
        assert!(csv.contains("a1,ANOVA,anova,ready,,1.5"), "{csv}");
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn stat_row_extra_fields_and_unrepresented_cached_fields_reach_json_161() {
        // Sweep 161: a stat row's `p: true` flag (and any further
        // row field) reaches JSON; non-string subtitle/summary/
        // equation/error and colliding id/name/analysis_type/
        // status nest under cached_result_extra instead of
        // vanishing, the export's own fields win, and Markdown/CSV
        // name the unrendered data in the omitted notice.
        let contents = serde_json::json!({"app":"titer","project":{"rootOrder":["a1"],"childOrder":{},
            "nodes":{"a1":{"id":"a1","type":"analysis","name":"ANOVA","parentId":null,
            "analysisType":"anova",
            "cachedResult":{"testType":"anova","groups":[],"notes":"",
            "subtitle":123,"summary":{"text":"Done"},"equation":["y = x"],"error":456,
            "id":"cached-id","name":"Cached Name","analysis_type":"cached-type","status":"cached-status",
            "cached_result_extra":{"kept":true},
            "stats":[{"label":"P value","value":0.01,"p":true,"stars":"**"}]}}}}}).to_string();
        let path = write_fixture("extra161", &contents);
        let p = path.to_str().unwrap();

        let js: Value =
            serde_json::from_str(&export_project_results(p, None, "json").expect("json"))
                .expect("parse");
        let a = &js["analyses"][0];
        assert_eq!(a["stats"][0]["p"], true, "{a}");
        assert_eq!(a["stats"][0]["stars"], "**", "{a}");
        assert_eq!(a["id"], "a1", "{a}");
        assert_eq!(a["name"], "ANOVA", "{a}");
        assert_eq!(a["analysis_type"], "anova", "{a}");
        assert_eq!(a["status"], "ready", "{a}");
        // Sweep 162: key presence too — a missing key indexes as
        // Null, so the equality alone would pass vacuously.
        assert!(a.get("subtitle").is_some(), "{a}");
        assert_eq!(a["subtitle"], Value::Null, "{a}");
        let extra = &a["cached_result_extra"];
        assert_eq!(extra["subtitle"], 123, "{a}");
        assert_eq!(extra["summary"]["text"], "Done", "{a}");
        assert_eq!(extra["equation"][0], "y = x", "{a}");
        assert_eq!(extra["error"], 456, "{a}");
        assert_eq!(extra["id"], "cached-id", "{a}");
        assert_eq!(extra["name"], "Cached Name", "{a}");
        assert_eq!(extra["analysis_type"], "cached-type", "{a}");
        assert_eq!(extra["status"], "cached-status", "{a}");
        assert_eq!(extra["cached_result_extra"]["kept"], true, "{a}");
        // CodeRabbit #495: an empty/null/blank original
        // cached_result_extra is preserved inside the nest too.
        // Sweep 162: assert the key exists — indexing a missing
        // key yields Null, so the equality alone passes vacuously
        // for the Null original.
        for original in [
            serde_json::json!({}),
            serde_json::Value::Null,
            serde_json::json!([]),
            serde_json::json!("  "),
        ] {
            let obj = serde_json::json!({"id": "cached-id", "cached_result_extra": original});
            let extra = extra_result_sections(&obj);
            let nest = &extra["cached_result_extra"];
            assert!(
                nest.get("cached_result_extra").is_some(),
                "original cached_result_extra key preserved: {obj} -> {extra:?}"
            );
            assert_eq!(nest["cached_result_extra"], original, "{obj}");
            assert_eq!(nest["id"], "cached-id", "{obj}");
        }

        let md = export_project_results(p, None, "markdown").expect("md");
        assert!(
            md.contains(
                "_Additional result tables in Titer are not included in this export: \
                 other result data._"
            ),
            "{md}"
        );
        let csv = export_project_results(p, None, "csv").expect("csv");
        assert!(
            csv.contains("a1,ANOVA,anova,ready,additional_result_tables_not_included,other result data"),
            "{csv}"
        );
        let _ = std::fs::remove_dir_all(path.parent().unwrap());

        // Sweep 161: null/empty unknown or companion fields are not
        // "other result data"; a present value (false/0 included)
        // still counts, and a companion beside its section does not.
        for obj in [
            serde_json::json!({"future": null}),
            serde_json::json!({"future": []}),
            serde_json::json!({"future": {}}),
            serde_json::json!({"future": "  "}),
            serde_json::json!({"comparisonsLabel": null}),
            serde_json::json!({"subtitle": null, "status": ""}),
            serde_json::json!({"comparisons": [{"diff": 1}], "comparisonsLabel": "Tukey"}),
        ] {
            let labels = omitted_result_labels(&obj);
            assert!(
                !labels.contains(&"other result data"),
                "{obj} -> {labels:?}"
            );
        }
        for obj in [
            serde_json::json!({"future": 0}),
            serde_json::json!({"future": false}),
            serde_json::json!({"comparisonsLabel": "Tukey"}),
            serde_json::json!({"subtitle": 123}),
            serde_json::json!({"status": "cached"}),
        ] {
            let labels = omitted_result_labels(&obj);
            assert!(labels.contains(&"other result data"), "{obj} -> {labels:?}");
        }
    }

    #[test]
    fn rejects_invalid_format_and_prism_extension() {
        let fmt_err = export_project_results("/tmp/x.hlx", None, "xml").unwrap_err();
        assert!(fmt_err.contains("markdown, json, csv"));

        let prism_err = export_project_results("/tmp/x.prism", None, "json").unwrap_err();
        assert!(prism_err.contains(".prism") || prism_err.contains("Prism"));
    }

    #[test]
    fn markdown_escapes_sibling_fields_and_note_structure() {
        // Sweep 159: setext underlines of any length, pipe-less
        // table delimiters, link/footnote reference definitions
        // and lone-\r line endings are structure, not note text;
        // summary/notes/equation/id/type are text, not Markdown;
        // ~ and & are live in md_cell.
        assert_eq!(escape_note_text("="), "\\=");
        assert_eq!(escape_note_text("=="), "\\==");
        assert_eq!(escape_note_text("--"), "\\--");
        assert_eq!(escape_note_text("a|b\n---|---"), "a|b\n\\---|---");
        assert_eq!(escape_note_text(":-- | --:"), "\\:-- | --:");
        // Sweep 160: inline escaping also escapes the closing
        // bracket (was "\\[x]: …" before).
        assert_eq!(
            escape_note_text("[x]: https://example.org"),
            "\\[x\\]: https://example.org"
        );
        assert_eq!(escape_note_text("[^1]: note"), "\\[^1\\]: note");
        assert_eq!(escape_note_text("intro\r# Head"), "intro\n\\# Head");
        assert_eq!(escape_note_text("intro\r\n# Head"), "intro\n\\# Head");
        assert_eq!(escape_note_text("plain note"), "plain note");
        // Sweep 160: bare ordered markers, leading $$ math, tab-stop
        // indent, and inline markup (note markers stay live; an
        // already-escaped bracket never doubles).
        assert_eq!(escape_note_text("1."), "1\\.");
        assert_eq!(escape_note_text("1)"), "1\\)");
        assert_eq!(escape_note_text("$$"), "\\$\\$");
        // Sweep 161: every "$" escapes (inline $..$ math is text
        // too), not just a leading "$$" block opener.
        assert_eq!(escape_note_text("$$x$$"), "\\$\\$x\\$\\$");
        assert_eq!(escape_note_text("cost $5 and $10"), "cost \\$5 and \\$10");
        assert_eq!(md_cell("$x$"), "\\$x\\$");
        assert_eq!(escape_note_text(" \t# Head"), "   \\# Head");
        assert_eq!(
            escape_note_text("**bold** *italic* __underline__ [x](url) <img> `code` ~~gone~~ R&D"),
            "**bold** *italic* __underline__ \\[x\\](url) \\<img\\> \\`code\\` \\~\\~gone\\~\\~ R\\&D"
        );
        assert_eq!(escape_note_text("\\[x](url)"), "\\[x\\](url)");
        assert_eq!(md_cell("R&D ~5"), "R\\&D \\~5");
        assert_eq!(md_cell("a\rb"), "a b");
        assert_eq!(code_id("a`b\rc\nd"), "a'b'c'd");

        let entry = AnalysisEntry {
            id: "a`1\n# id".to_string(),
            name: "Fit".to_string(),
            analysis_type: "ano`va\n# type".to_string(),
            subtitle: None,
            status: "ready",
            summary: Some("intro\n# SummaryHead".to_string()),
            equation: Some("y=`x`\n# EquationHead".to_string()),
            error: None,
            stats: Vec::new(),
            notes: Some("[x]: https://example.org\n---".to_string()),
            extra_sections: Map::new(),
            omitted_labels: Vec::new(),
        };
        let md = format_markdown("study.hlx", &[entry]);
        assert!(md.contains("## Fit (`a'1'# id`)"), "{md}");
        assert!(md.contains("Type: `ano'va'# type`"), "{md}");
        assert!(md.contains("\\# SummaryHead"), "{md}");
        assert!(md.contains("**Equation:** `y='x''# EquationHead`"), "{md}");
        assert!(md.contains("\\[x\\]: https://example.org"), "{md}");
        assert!(!md.contains("\n# SummaryHead"), "{md}");
        assert!(!md.contains("\n# EquationHead"), "{md}");
        assert!(!md.contains("\n[x]:"), "{md}");
    }
}

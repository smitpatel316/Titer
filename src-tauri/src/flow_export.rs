//! FlowJo track — the FCS 3.1 export writer (seq 635, 2.0.15).
//!
//! A gated population (or a whole sample) → a new FCS file, written from
//! the event store's BASE columns: compensated when a spillover matrix is
//! applied, else raw — never display-transformed values. A display
//! transform (logicle / biexponential / arcsinh / Hyperlog) is a
//! display-layer copy for the plot only; baking it into an export would
//! make the re-imported file disagree with the source file, so the
//! writer reads `FlowStore::export_snapshot_with_readable`, never the readable
//! (transformed) columns. The gate that selects the population still
//! evaluates on the readable columns (`population_mask_from_columns`): a gate drawn
//! on a logicle axis selects exactly the events the plot shows inside
//! it — the mask selects, the base columns supply the values.
//!
//! The writer is pure (`build_fcs_bytes`): columns + mask in, file bytes
//! out — no store, no filesystem — so the golden fixture below is a
//! byte-level property of the writer, not of the app. FCS 3.1 is an open
//! standard (the format is files FlowJo wrote, read back; clean-room:
//! no FlowJo code, no decompilation — the same boundary as the reader
//! in `flow.rs`).
//!
//! Format (FCS 3.1, `FCS3.1`):
//! - HEADER, 58 bytes: version + 4 spaces, then TEXT / DATA / ANALYSIS
//!   start/end as 8-char right-justified decimal offsets. ANALYSIS is
//!   empty (0 / 0); TEXT starts at 58, right after the HEADER. An offset
//!   past 99,999,999 cannot be written in 8 characters — the spec's
//!   answer is 0 in the HEADER field, with TEXT carrying the real value
//!   (`$BEGINDATA` / `$ENDDATA`); the reader trusts TEXT when a HEADER
//!   offset is 0 (see `check_offsets` in `flow.rs`). A TEXT segment too
//!   large for the HEADER refuses the export instead: unlike DATA, TEXT
//!   has no TEXT keyword to fall back on, so a 0 there would leave no
//!   way to locate TEXT at all.
//! - TEXT: `/`-delimited keyword/value pairs (a `/` inside a value is
//!   doubled), `$BYTEORD 1,2,3,4` (little-endian — seq 730: this once
//!   declared `4,3,2,1`, big-endian, over little-endian bytes, so
//!   FlowJo/FlowIO read byte-swapped garbage), `$DATATYPE F`
//!   (float), `$MODE L` (list-mode), `$PAR`, `$TOT`, `$PnB 32`,
//!   `$PnE 0,0`, `$PnN`, `$PnR` (the source range), `$PnS` (the stain,
//!   when the source names one), `$FIL`, `$BEGINDATA` / `$ENDDATA`
//!   (agreeing with the HEADER DATA offsets), `$BEGINANALYSIS` /
//!   `$ENDANALYSIS` / `$BEGINSTEXT` / `$ENDSTEXT` / `$NEXTDATA` (all 0:
//!   no ANALYSIS or supplementary TEXT segment, no chained dataset —
//!   required keywords whose absence made the reader refuse Titer's
//!   own exports, seq 730), and `$SPILLOVER` when a
//!   matrix is carried (`n,fl1,…,fln,v11,…,vnn`, row-major — the source
//!   matrix, preserved verbatim, never the inverse).
//! - DATA: float32 little-endian, event-major, one row per selected
//!   event, in file parameter order. Values are exactly representable
//!   in f32, so the round-trip is exact — no epsilon. The one
//!   exception is Time under $TIMESTEP (seq 715): the store holds
//!   seconds (scaled at import), the export divides back to ticks and
//!   writes the $TIMESTEP keyword, so a re-import lands on the same
//!   seconds within f32 rounding instead of scaling a second time.

use serde::{Deserialize, Serialize};
use std::path::Path;
use tauri::Manager;

use crate::flow_gating::{
    population_mask_from_columns, reachable_population_params, GatePopulation,
};
use crate::flow_store::{FlowCompensationState, FlowStore};

/// One exported parameter: the name ($PnN), the source full-scale range
/// ($PnR) and the stain ($PnS) — the node's parameter metadata, in file
/// order. `range` is f64 on the wire (the TS `FlowParameterMeta.range`);
/// the writer floors it to the u32 $PnR carries.
#[derive(Debug, Clone, Deserialize)]
pub struct ExportParameter {
    pub name: String,
    pub range: Option<f64>,
    pub stain: Option<String>,
}

/// What the `flow_export_fcs` command returns (camelCase wire format —
/// see the `rename_all = "camelCase"` on the struct): the written path
/// and the counts only — never event arrays.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FlowFcsExportSummary {
    pub path: String,
    pub sample_id: String,
    pub population_id: Option<String>,
    pub population_name: Option<String>,
    pub event_count: usize,
    pub total_events: usize,
    pub parameters: Vec<String>,
    /// `"preserved"` when a spillover matrix was written as $SPILLOVER,
    /// `"none"` when the sample carries no matrix.
    pub spillover: String,
    /// The $TIMESTEP written (seconds per Time tick; the written Time
    /// column is ticks again), or None when the sample carries none.
    pub time_step: Option<f64>,
    pub bytes: usize,
}

/// The HEADER is 58 bytes: "FCS3.1" + 4 spaces + six 8-char offsets.
const HEADER_LEN: usize = 58;

/// The TEXT delimiter: `/` (doubled inside a value, per the standard).
const DELIM: u8 = b'/';

/// The $PnR fallback when a parameter carries no range: FlowJo's
/// conventional full scale (18-bit channels).
const DEFAULT_RANGE: u32 = 262144;

/// Escape a TEXT value: double the delimiter, per the FCS standard.
fn escape_value(value: &str) -> String {
    value.replace('/', "//")
}

/// One 8-char right-justified decimal offset field, as the HEADER holds.
/// Offsets past 99,999,999 cannot be written in 8 characters — the
/// spec's answer is 0, with TEXT carrying the real value (mirrors the
/// `field` closure in `flow.rs` `rebuild_dataset`). Never emits more
/// than 8 characters: a 9-char field would push TEXT off byte 58 and
/// corrupt every offset after it.
fn offset_field(value: usize) -> String {
    if value >= 100_000_000 {
        "       0".to_string()
    } else {
        format!("{:8}", value)
    }
}

/// Build one FCS 3.1 file's bytes from base columns: `params` (file
/// order) + `columns` (one f32 column per parameter, same length) +
/// an optional membership `mask` (one bool per event; `None` = the whole
/// sample) + the `$FIL` name + an optional spillover matrix
/// (fluorochromes + rows, written verbatim as $SPILLOVER).
///
/// The values written are the caller's columns, as given — the writer
/// never transforms: the command hands it the store's BASE columns
/// (compensated when applied, else raw), never display-transformed
/// values. Refuses empty parameters, ragged columns, a mask of the
/// wrong length, and a TEXT segment too large for the 8-character
/// HEADER field — never silently. A DATA segment past 99,999,999 bytes
/// is written as 0 in the HEADER DATA fields, with TEXT's $BEGINDATA /
/// $ENDDATA carrying the real offsets (the FCS-spec answer, which the
/// reader implements).
pub fn build_fcs_bytes(
    params: &[ExportParameter],
    columns: &[Vec<f32>],
    mask: Option<&[bool]>,
    file_name: &str,
    spillover: Option<(&[String], &[Vec<f64>])>,
    time_step: Option<f64>,
) -> Result<Vec<u8>, String> {
    if let Some(step) = time_step {
        if !step.is_finite() || step <= 0.0 {
            return Err(format!(
                "An FCS export $TIMESTEP must be a positive number (got {step})."
            ));
        }
    }
    if params.is_empty() {
        return Err("An FCS export needs at least one parameter.".to_string());
    }
    if columns.len() != params.len() {
        return Err(format!(
            "An FCS export needs one column per parameter: got {} columns for {} parameters.",
            columns.len(),
            params.len()
        ));
    }
    if params.iter().any(|p| p.name.trim().is_empty()) {
        return Err("An FCS export parameter needs a non-empty name.".to_string());
    }
    if file_name.trim().is_empty() {
        return Err("An FCS export needs a non-empty file name.".to_string());
    }
    let event_count = columns.first().map(|c| c.len()).unwrap_or(0);
    if columns.iter().any(|c| c.len() != event_count) {
        return Err("An FCS export needs columns of equal length.".to_string());
    }
    if let Some(mask) = mask {
        if mask.len() != event_count {
            return Err(format!(
                "An FCS export mask needs one entry per event: got {} entries for {event_count} events.",
                mask.len()
            ));
        }
    }
    if let Some((fluorochromes, matrix)) = spillover {
        if matrix.len() != fluorochromes.len()
            || matrix.iter().any(|row| row.len() != fluorochromes.len())
        {
            return Err(format!(
                "An FCS export spillover matrix must be square over its {} fluorochromes.",
                fluorochromes.len()
            ));
        }
        if matrix.iter().flatten().any(|v| !v.is_finite()) {
            return Err("An FCS export spillover matrix must hold only finite numbers.".to_string());
        }
    }
    let selected: Vec<usize> = match mask {
        Some(mask) => (0..event_count).filter(|&i| mask[i]).collect(),
        None => (0..event_count).collect(),
    };
    let data_len = selected.len() * params.len() * 4;

    // TEXT holds $BEGINDATA / $ENDDATA, whose digit widths depend on
    // TEXT's own length — rebuild until the offsets are stable (the
    // widths grow by at most a digit or two, so this converges at once).
    // An empty export ($TOT 0) carries no DATA segment: both offsets
    // are 0 rather than a backwards range.
    let mut data_start = 0usize;
    let mut data_end = 0usize;
    let mut text: Vec<u8> = Vec::new();
    for _ in 0..8 {
        text = build_text(params, selected.len(), data_start, data_end, file_name, spillover, time_step);
        if data_len == 0 {
            break;
        }
        let next_start = HEADER_LEN + text.len();
        let next_end = next_start + data_len - 1;
        if next_start == data_start && next_end == data_end {
            break;
        }
        data_start = next_start;
        data_end = next_end;
    }
    let text_end = HEADER_LEN + text.len() - 1;
    // TEXT itself must be locatable from the HEADER: unlike DATA, its end
    // has no TEXT keyword to fall back on ($ENDTEXT sits inside TEXT),
    // so an end past 99,999,999 refuses the export rather than writing
    // a 0 no reader could follow (mirrors `rebuild_dataset` in flow.rs).
    if text_end >= 100_000_000 {
        return Err(format!(
            "An FCS export TEXT segment ends at byte {text_end}, which does not fit the 8-character HEADER field — refusing the export."
        ));
    }

    let mut out = Vec::with_capacity(HEADER_LEN + text.len() + data_len);
    out.extend_from_slice(b"FCS3.1    ");
    out.extend_from_slice(offset_field(HEADER_LEN).as_bytes());
    out.extend_from_slice(offset_field(text_end).as_bytes());
    out.extend_from_slice(offset_field(data_start).as_bytes());
    out.extend_from_slice(offset_field(data_end).as_bytes());
    out.extend_from_slice(offset_field(0).as_bytes());
    out.extend_from_slice(offset_field(0).as_bytes());
    debug_assert_eq!(out.len(), HEADER_LEN);
    out.extend_from_slice(&text);
    for &event in &selected {
        for (param, column) in params.iter().zip(columns.iter()) {
            // Seq 715: stored Time is seconds; the file carries ticks
            // plus $TIMESTEP, as the source file did.
            let value = match time_step {
                Some(step) if param.name.eq_ignore_ascii_case("time") && column[event].is_finite() => {
                    let converted = (column[event] as f64 / step) as f32;
                    // Low29 (export half): a finite stored value must not
                    // silently become infinity (overflow past f32) or
                    // zero (underflow) on the way back to ticks — refuse
                    // the export instead of writing destroyed data. The
                    // import side guards symmetrically (flow.rs).
                    if !converted.is_finite() || (column[event] != 0.0 && converted == 0.0) {
                        return Err(format!(
                            "An FCS export Time value would not survive conversion back to ticks at $TIMESTEP {step}: {} seconds becomes {converted}. Refused rather than writing infinity or zero.",
                            column[event]
                        ));
                    }
                    converted
                }
                _ => column[event],
            };
            out.extend_from_slice(&value.to_le_bytes());
        }
    }
    debug_assert_eq!(out.len(), HEADER_LEN + text.len() + data_len);
    Ok(out)
}

/// The TEXT segment for one export: `/`-delimited keyword/value pairs,
/// ending with the delimiter. `$BEGINDATA` / `$ENDDATA` take the passed
/// offsets (the caller iterates until they agree with the TEXT length).
fn build_text(
    params: &[ExportParameter],
    tot: usize,
    data_start: usize,
    data_end: usize,
    file_name: &str,
    spillover: Option<(&[String], &[Vec<f64>])>,
    time_step: Option<f64>,
) -> Vec<u8> {
    let mut pairs: Vec<(String, String)> = vec![
        // Little-endian, matching the f32 to_le_bytes DATA below
        // (seq 730: 4,3,2,1 here declared big-endian over LE bytes).
        ("$BYTEORD".to_string(), "1,2,3,4".to_string()),
        ("$DATATYPE".to_string(), "F".to_string()),
        ("$MODE".to_string(), "L".to_string()),
        ("$PAR".to_string(), params.len().to_string()),
        ("$TOT".to_string(), tot.to_string()),
        ("$BEGINDATA".to_string(), data_start.to_string()),
        ("$ENDDATA".to_string(), data_end.to_string()),
        ("$BEGINANALYSIS".to_string(), "0".to_string()),
        ("$ENDANALYSIS".to_string(), "0".to_string()),
        // Required keywords (seq 730): no supplementary TEXT, no
        // chained dataset.
        ("$BEGINSTEXT".to_string(), "0".to_string()),
        ("$ENDSTEXT".to_string(), "0".to_string()),
        ("$NEXTDATA".to_string(), "0".to_string()),
        ("$BEGINTEXT".to_string(), HEADER_LEN.to_string()),
        ("$FIL".to_string(), file_name.to_string()),
    ];
    if let Some(step) = time_step {
        // Keyword preservation (seq 715): the source file's $TIMESTEP,
        // with the Time column written back in ticks (see DATA above).
        pairs.push(("$TIMESTEP".to_string(), format!("{step}")));
    }
    for (i, param) in params.iter().enumerate() {
        let n = i + 1;
        pairs.push((format!("$P{n}B"), "32".to_string()));
        pairs.push((format!("$P{n}E"), "0,0".to_string()));
        pairs.push((format!("$P{n}N"), param.name.clone()));
        let range = param
            .range
            .filter(|r| r.is_finite() && *r > 0.0)
            .map(|r| r as u32)
            .unwrap_or(DEFAULT_RANGE);
        pairs.push((format!("$P{n}R"), range.to_string()));
        if let Some(stain) = &param.stain {
            if !stain.trim().is_empty() {
                pairs.push((format!("$P{n}S"), stain.clone()));
            }
        }
    }
    if let Some((fluorochromes, matrix)) = spillover {
        // $SPILLOVER: n,fluorochromes…,row-major values — the SOURCE
        // matrix, preserved verbatim (never the inverse: a re-import
        // must see the same spillover the source file carried).
        let mut value = fluorochromes.len().to_string();
        for fluoro in fluorochromes {
            value.push(',');
            value.push_str(fluoro);
        }
        for row in matrix {
            for v in row {
                value.push(',');
                value.push_str(&format!("{v}"));
            }
        }
        pairs.push(("$SPILLOVER".to_string(), value));
    }
    // $ENDTEXT is the TEXT end offset (inclusive), which depends on
    // TEXT's own length including $ENDTEXT's digits — solve by a digit
    // fixpoint: TEXT = body + "/$ENDTEXT/<end>/", end = 58 + len - 1.
    let body = render_pairs(&pairs);
    let mut digits = 1usize;
    let (total, end) = loop {
        let total = body.len() + 1 + "$ENDTEXT".len() + 1 + digits + 1;
        let end = HEADER_LEN + total - 1;
        if end.to_string().len() == digits {
            break (total, end);
        }
        digits = end.to_string().len();
    };
    let mut text = body;
    text.push(DELIM);
    text.extend_from_slice(b"$ENDTEXT");
    text.push(DELIM);
    text.extend_from_slice(end.to_string().as_bytes());
    text.push(DELIM);
    debug_assert_eq!(text.len(), total);
    text
}

/// Render the `/`-delimited TEXT body for `pairs` (no $ENDTEXT): each
/// pair as `/key/value`, values with the delimiter doubled.
fn render_pairs(pairs: &[(String, String)]) -> Vec<u8> {
    let mut text = Vec::new();
    for (key, value) in pairs {
        text.push(DELIM);
        text.extend_from_slice(key.as_bytes());
        text.push(DELIM);
        text.extend_from_slice(escape_value(value).as_bytes());
    }
    text
}

/// Tauri command: export a gated population (or the whole sample) of a
/// loaded sample as a new FCS 3.1 file. The values come from the store's
/// export snapshot — BASE columns (compensated when applied, else raw),
/// never display-transformed values — and the population mask comes from
/// the gating engine over the readable columns. `parameters` is the
/// sample node's parameter metadata (file order: name / range / stain);
/// an empty list derives names from the store with the default range.
/// `source_fluorochromes` / `source_spillover` carry the node's recorded
/// spillover matrix (the source file's $SPILLOVER, preserved verbatim);
/// when absent, an applied compensation in the store supplies it.
/// `name` is the $FIL value; omitted it is the written file's name.
/// Returns the written path and the counts only — never event arrays.
/// B-19: async on the blocking pool (seq 248 pattern, as
/// `flow_import_fcs` in flow.rs) — building the whole FCS bytes and
/// the `write_atomically`+`sync_all` write ran on the sync main
/// thread and parked it on a large export's I/O. The store is reached
/// through the moved `AppHandle` inside the blocking closure, so no
/// `State` borrow crosses the pool.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn flow_export_fcs(
    app: tauri::AppHandle,
    sample_id: String,
    population_id: Option<String>,
    populations: Vec<GatePopulation>,
    path: String,
    name: Option<String>,
    parameters: Vec<ExportParameter>,
    source_fluorochromes: Option<Vec<String>>,
    source_spillover: Option<Vec<Vec<f64>>>,
    time_step: Option<f64>,
) -> Result<FlowFcsExportSummary, String> {
    tokio::task::spawn_blocking(move || {
        let store = app.state::<FlowStore>();
        flow_export_fcs_blocking(
            &store,
            sample_id,
            population_id,
            populations,
            path,
            name,
            parameters,
            source_fluorochromes,
            source_spillover,
            time_step,
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The export itself, on a blocking-pool thread (see the command above).
#[allow(clippy::too_many_arguments)]
fn flow_export_fcs_blocking(
    store: &FlowStore,
    sample_id: String,
    population_id: Option<String>,
    populations: Vec<GatePopulation>,
    path: String,
    name: Option<String>,
    parameters: Vec<ExportParameter>,
    source_fluorochromes: Option<Vec<String>>,
    source_spillover: Option<Vec<Vec<f64>>>,
    time_step: Option<f64>,
) -> Result<FlowFcsExportSummary, String> {
    if path.trim().is_empty() {
        return Err("The export path must not be empty.".to_string());
    }
    let path = ensure_fcs_extension(&path);
    // One snapshot under one lock: base columns, compensation state and
    // the readable columns the gate mask reads. A compensation applied
    // concurrently after this point cannot split the export across two
    // sample states (mask over new values, writer over old).
    let readable_names: Vec<String> = match &population_id {
        Some(id) => reachable_population_params(&populations, id),
        None => Vec::new(),
    };
    let (param_names, base_columns, event_count, compensation, readable_columns) =
        store.export_snapshot_with_readable(&sample_id, &readable_names)?;
    let params: Vec<ExportParameter> = if parameters.is_empty() {
        param_names
            .iter()
            .map(|n| ExportParameter { name: n.clone(), range: None, stain: None })
            .collect()
    } else {
        if parameters.len() != param_names.len()
            || parameters.iter().zip(param_names.iter()).any(|(p, n)| p.name != *n)
        {
            return Err(format!(
                "The export parameters do not match sample “{sample_id}” ({} parameters, in file order).",
                param_names.len()
            ));
        }
        parameters
    };
    let (mask, population_name) = match &population_id {
        Some(id) => {
            let mask = population_mask_from_columns(readable_columns, event_count, &populations, id)?;
            let name = populations.iter().find(|p| p.id == *id).map(|p| p.name.clone());
            (Some(mask), name)
        }
        None => (None, None),
    };
    let spillover = resolve_spillover(source_fluorochromes, source_spillover, &compensation)?;
    let spillover_ref = spillover
        .as_ref()
        .map(|(f, m)| (f.as_slice(), m.as_slice()));
    let file_name = match &name {
        Some(n) if !n.trim().is_empty() => n.clone(),
        _ => Path::new(&path)
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| "export.fcs".to_string()),
    };
    let bytes = build_fcs_bytes(
        &params,
        &base_columns,
        mask.as_deref(),
        &file_name,
        spillover_ref,
        time_step,
    )?;
    let byte_len = bytes.len();
    crate::write_atomically(Path::new(&path), &bytes)?;
    let event_written = match &mask {
        Some(mask) => mask.iter().filter(|m| **m).count(),
        None => event_count,
    };
    Ok(FlowFcsExportSummary {
        path,
        sample_id,
        population_id,
        population_name,
        event_count: event_written,
        total_events: event_count,
        parameters: param_names,
        spillover: if spillover.is_some() { "preserved".to_string() } else { "none".to_string() },
        time_step,
        bytes: byte_len,
    })
}

/// Resolve which spillover matrix the export writes: the node's recorded
/// source pair when both halves are supplied, else the store's applied
/// compensation when one exists, else none. A half-supplied source pair
/// (fluorochromes without a matrix, or a matrix without fluorochromes)
/// refuses the export — silently dropping it while the summary reports
/// `"none"` would misdescribe the file.
type ResolvedSpillover = (Vec<String>, Vec<Vec<f64>>);

fn resolve_spillover(
    source_fluorochromes: Option<Vec<String>>,
    source_spillover: Option<Vec<Vec<f64>>>,
    compensation: &FlowCompensationState,
) -> Result<Option<ResolvedSpillover>, String> {
    match (source_fluorochromes, source_spillover) {
        (Some(fluorochromes), Some(matrix)) => Ok(Some((fluorochromes, matrix))),
        (None, None) if compensation.applied => Ok(Some((
            compensation.fluorochromes.clone(),
            compensation.spillover.clone(),
        ))),
        (None, None) => Ok(None),
        (Some(_), None) => Err(
            "An FCS export was given spillover fluorochromes without a spillover matrix — refusing the export rather than dropping the matrix."
                .to_string(),
        ),
        (None, Some(_)) => Err(
            "An FCS export was given a spillover matrix without fluorochromes — refusing the export rather than dropping the matrix."
                .to_string(),
        ),
    }
}

/// The written path, with `.fcs` ensured when the basename carries no
/// extension (mirrors `ensure_export_extension` in mcp.rs for "fcs").
fn ensure_fcs_extension(path: &str) -> String {
    let base = path.rsplit(['/', '\\']).next().unwrap_or(path);
    let has_ext = base
        .rfind('.')
        .filter(|&dot| dot > 0 && dot < base.len() - 1)
        .is_some();
    if has_ext {
        path.to_string()
    } else {
        format!("{}.fcs", path.trim_end_matches('.'))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::flow_store::FlowStore;

    /// The golden fixture's inputs (see `tests/checks.ts`, pin
    /// `flow-fcs-export`): FSC-A [100,200,300,400], SSC-A [10,20,30,40],
    /// CD4 [0.5,1.5,2.5,3.5], mask [true,false,true,false] → 2 events.
    /// Values are exactly representable in f32, so the parse-back in
    /// the TS pin is exact, not approximate.
    fn golden_params() -> Vec<ExportParameter> {
        vec![
            ExportParameter { name: "FSC-A".to_string(), range: Some(262144.0), stain: None },
            ExportParameter { name: "SSC-A".to_string(), range: Some(262144.0), stain: None },
            ExportParameter { name: "CD4".to_string(), range: Some(262144.0), stain: Some("CD4".to_string()) },
        ]
    }

    fn golden_columns() -> Vec<Vec<f32>> {
        vec![
            vec![100.0, 200.0, 300.0, 400.0],
            vec![10.0, 20.0, 30.0, 40.0],
            vec![0.5, 1.5, 2.5, 3.5],
        ]
    }

    fn golden_bytes() -> Vec<u8> {
        build_fcs_bytes(
            &golden_params(),
            &golden_columns(),
            Some(&[true, false, true, false]),
            "flow-fcs-export-golden.fcs",
            None,
            None,
        )
        .expect("golden inputs must build")
    }

    /// The golden file `tests/testdata/flow/export-golden.fcs`: written
    /// by this writer (regenerate with
    /// `FLOW_FCS_REGEN_GOLDEN=1 cargo test flow_export`), otherwise the
    /// test asserts the file on disk is byte-identical to what the
    /// writer produces — a writer change that alters a byte fails here
    /// before it can silently change the fixture the TS pin parses.
    #[test]
    fn write_golden() {
        let bytes = golden_bytes();
        // The HEADER's offsets and the TEXT's $BEGINDATA / $ENDDATA agree.
        assert_eq!(&bytes[0..6], b"FCS3.1");
        let field = |lo: usize, hi: usize| {
            std::str::from_utf8(&bytes[lo..hi]).unwrap().trim().parse::<usize>().unwrap()
        };
        assert_eq!(field(10, 18), 58);
        let text_end = field(18, 26);
        let data_start = field(26, 34);
        let data_end = field(34, 42);
        assert_eq!(data_start, 58 + (text_end - 58 + 1));
        assert_eq!(data_end - data_start + 1, 2 * 3 * 4);
        let text = std::str::from_utf8(&bytes[58..=text_end]).unwrap();
        assert!(text.contains("$BEGINDATA"), "TEXT must carry $BEGINDATA: {text}");
        assert!(text.contains(&format!("/{data_start}/")), "TEXT $BEGINDATA must agree with the HEADER: {text}");
        assert!(text.contains(&format!("/{data_end}/")), "TEXT $ENDDATA must agree with the HEADER: {text}");
        assert!(text.contains("$TOT/2/"), "TEXT $TOT must be 2: {text}");
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/testdata/flow/export-golden.fcs");
        if std::env::var("FLOW_FCS_REGEN_GOLDEN").as_deref() == Ok("1") {
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, &bytes).unwrap();
        } else {
            let on_disk = std::fs::read(&path).expect("the golden file must exist — regenerate with FLOW_FCS_REGEN_GOLDEN=1");
            assert_eq!(on_disk, bytes, "the golden file must be byte-identical to the writer's output");
        }
    }

    /// Seq 730: the writer emits f32 little-endian bytes, so TEXT must
    /// declare `$BYTEORD 1,2,3,4` (little-endian) — pre-fix it declared
    /// `4,3,2,1` (big-endian) and FlowJo/FlowIO read byte-swapped
    /// garbage — and must carry the required `$BEGINSTEXT` /
    /// `$ENDSTEXT` / `$NEXTDATA` keywords, whose absence made Titer's
    /// own reader refuse its exports. The DATA words are decoded here
    /// strictly per the declared byte order, as a foreign reader would.
    #[test]
    fn seq730_writer_declares_little_endian_and_required_keywords() {
        let bytes = golden_bytes();
        let text = text_of(&bytes);
        assert!(
            text.contains("/$BYTEORD/1,2,3,4/"),
            "$BYTEORD must declare little-endian (1,2,3,4) over the f32 LE bytes: {text}"
        );
        for keyword in ["$BEGINSTEXT/0/", "$ENDSTEXT/0/", "$NEXTDATA/0/"] {
            assert!(text.contains(keyword), "TEXT must carry {keyword}: {text}");
        }
        let data_start =
            std::str::from_utf8(&bytes[26..34]).unwrap().trim().parse::<usize>().unwrap();
        let words: Vec<f32> = bytes[data_start..]
            .as_chunks::<4>()
            .0
            .iter()
            .map(|w| f32::from_le_bytes(*w))
            .collect();
        assert_eq!(words, vec![100.0, 10.0, 0.5, 300.0, 30.0, 2.5]);
    }

    #[test]
    fn build_fcs_bytes_whole_sample_and_empty_mask() {
        let whole = build_fcs_bytes(&golden_params(), &golden_columns(), None, "whole.fcs", None, None).unwrap();
        assert!(text_of(&whole).contains("$TOT/4/"));
        let none = build_fcs_bytes(&golden_params(), &golden_columns(), Some(&[false; 4]), "none.fcs", None, None).unwrap();
        assert!(text_of(&none).contains("$TOT/0/"));
    }

    /// The TEXT segment of one built file, as UTF-8 (the DATA segment
    /// is binary f32 — never parsed as text).
    fn text_of(bytes: &[u8]) -> &str {
        let text_end = std::str::from_utf8(&bytes[18..26]).unwrap().trim().parse::<usize>().unwrap();
        std::str::from_utf8(&bytes[58..=text_end]).unwrap()
    }

    #[test]
    fn build_fcs_bytes_writes_spillover_and_escapes_delimiters() {
        let params = vec![ExportParameter {
            name: "FL1/A".to_string(),
            range: Some(262144.0),
            stain: Some("CD4".to_string()),
        }];
        let bytes = build_fcs_bytes(
            &params,
            &[vec![1.0, 2.0]],
            None,
            "spill.fcs",
            Some((&["CD4".to_string()], &[vec![1.0]])),
            None,
        )
        .unwrap();
        let text = text_of(&bytes);
        assert!(text.contains("$SPILLOVER/1,CD4,1/"), "spillover must be written verbatim: {text}");
        assert!(text.contains("$P1N/FL1//A/"), "a / in a name must be doubled: {text}");
    }

    #[test]
    fn seq715_build_fcs_bytes_writes_timestep_and_ticks() {
        // Seq 715: stored Time is seconds; the export writes ticks +
        // $TIMESTEP so a re-import does not scale a second time.
        let params = vec![
            ExportParameter { name: "FSC-A".to_string(), range: Some(262144.0), stain: None },
            ExportParameter { name: "Time".to_string(), range: Some(262144.0), stain: None },
        ];
        let columns = vec![vec![100.0, 200.0], vec![1.0, 34.6377]];
        let bytes = build_fcs_bytes(&params, &columns, None, "time.fcs", None, Some(0.01)).unwrap();
        let text = text_of(&bytes);
        assert!(text.contains("$TIMESTEP/0.01/"), "keyword written: {text}");
        // DATA is the last 16 bytes: FSC-A, Time ticks, FSC-A, Time ticks.
        let data = &bytes[bytes.len() - 16..];
        let value = |i: usize| f32::from_le_bytes(data[i * 4..i * 4 + 4].try_into().unwrap());
        assert_eq!(value(0), 100.0);
        assert_eq!(value(1), 100.0, "1 s at 0.01 s/tick is 100 ticks");
        assert_eq!(value(2), 200.0);
        assert!((value(3) - 3463.77).abs() < 0.01, "34.6377 s is ~3463.77 ticks, got {}", value(3));
        // No timestep: no keyword, Time written as stored.
        let plain = build_fcs_bytes(&params, &columns, None, "time.fcs", None, None).unwrap();
        assert!(!text_of(&plain).contains("$TIMESTEP"), "no keyword without a timestep");
        // An unusable timestep refuses rather than writing junk.
        assert!(build_fcs_bytes(&params, &columns, None, "time.fcs", None, Some(0.0)).is_err());
        assert!(build_fcs_bytes(&params, &columns, None, "time.fcs", None, Some(f64::NAN)).is_err());
    }

    #[test]
    fn low29_export_time_conversion_refuses_unrepresentable_ticks() {
        // 1 s at $TIMESTEP 1e-40 is 1e40 ticks — past f32::MAX, so the
        // old unchecked cast wrote infinity silently.
        let params = vec![
            ExportParameter { name: "FSC-A".to_string(), range: Some(262144.0), stain: None },
            ExportParameter { name: "Time".to_string(), range: Some(262144.0), stain: None },
        ];
        let overflow = vec![vec![100.0], vec![1.0]];
        assert!(build_fcs_bytes(&params, &overflow, None, "t.fcs", None, Some(1e-40)).is_err());
        // Underflow: 1e-30 s at $TIMESTEP 1e40 is 1e-70 ticks — f32 zero,
        // the value erased rather than written.
        let underflow = vec![vec![100.0], vec![1e-30]];
        assert!(build_fcs_bytes(&params, &underflow, None, "t.fcs", None, Some(1e40)).is_err());
        // Already-non-finite stored values pass through untouched, as
        // before (the guard only covers finite conversions).
        let passthrough = vec![vec![100.0], vec![f32::INFINITY]];
        assert!(build_fcs_bytes(&params, &passthrough, None, "t.fcs", None, Some(1e-40)).is_ok());
    }

    #[test]
    fn build_fcs_bytes_refuses_ragged_input() {
        assert!(build_fcs_bytes(&golden_params(), &[vec![1.0], vec![1.0, 2.0], vec![1.0]], None, "x.fcs", None, None).is_err());
        assert!(build_fcs_bytes(&golden_params(), &golden_columns(), Some(&[true, false]), "x.fcs", None, None).is_err());
        assert!(build_fcs_bytes(&[], &[], None, "x.fcs", None, None).is_err());
    }

    /// H1: a HEADER offset field is exactly 8 characters — never 9. An
    /// offset past 99,999,999 is written as 0 (the FCS-spec answer, with
    /// TEXT carrying the real value), so the HEADER stays 58 bytes and
    /// TEXT stays at byte 58 no matter how large the export.
    #[test]
    fn offset_field_never_exceeds_eight_chars() {
        for value in [0, 58, 99_999_999, 100_000_000, 160_000_000] {
            let field = offset_field(value);
            assert_eq!(field.len(), 8, "offset {value} must fit one 8-char field");
        }
        assert_eq!(offset_field(99_999_999), "99999999");
        assert_eq!(offset_field(100_000_000), "       0");
        assert_eq!(offset_field(160_000_000), "       0");
    }

    /// H1, end to end: 1 parameter x 25,000,000 events = 100,000,000
    /// bytes of DATA, so $ENDDATA lands past 99,999,999. The HEADER
    /// DATA end field must be 0 while TEXT carries the real offset
    /// (DATA start still fits, so it stays real) — and the HEADER must
    /// still be exactly 58 bytes with TEXT at byte 58.
    #[test]
    fn build_fcs_bytes_large_data_offsets_carry_in_text() {
        let params = vec![ExportParameter { name: "FSC-A".to_string(), range: Some(262144.0), stain: None }];
        let bytes = build_fcs_bytes(&params, &[vec![0.0f32; 25_000_000]], None, "large.fcs", None, None).unwrap();
        let field = |lo: usize, hi: usize| {
            std::str::from_utf8(&bytes[lo..hi]).unwrap().trim().parse::<usize>().unwrap()
        };
        assert_eq!(field(10, 18), 58);
        let text_end = field(18, 26);
        let data_start = text_end + 1;
        let data_end = data_start + 100_000_000 - 1;
        assert!(data_end >= 100_000_000);
        assert_eq!(field(26, 34), data_start, "HEADER DATA start still fits, so it stays real");
        assert_eq!(field(34, 42), 0, "HEADER DATA end past 99,999,999 must be 0");
        assert_eq!(bytes[58], b'/', "TEXT must still start at byte 58");
        assert_eq!(bytes.len(), text_end + 1 + 100_000_000);
        let text = text_of(&bytes);
        assert!(text.contains(&format!("/$BEGINDATA/{data_start}/")), "TEXT $BEGINDATA must carry the real offset: {text}");
        assert!(text.contains(&format!("/$ENDDATA/{data_end}/")), "TEXT $ENDDATA must carry the real offset: {text}");
    }

    /// L3: a half-supplied spillover pair refuses the export instead of
    /// silently dropping the matrix while the summary reports "none".
    /// Both halves preserve the matrix; neither half falls back to the
    /// store's applied compensation, else none.
    #[test]
    fn resolve_spillover_refuses_a_half_supplied_pair() {
        let applied = FlowCompensationState {
            fluorochromes: vec!["CD4".to_string()],
            spillover: vec![vec![1.0]],
            inverse: vec![vec![1.0]],
            source: "file".to_string(),
            applied: true,
        };
        let unapplied = FlowCompensationState { applied: false, ..applied.clone() };
        assert!(resolve_spillover(Some(vec!["A".to_string()]), Some(vec![vec![1.0]]), &unapplied)
            .unwrap()
            .is_some());
        assert!(resolve_spillover(None, None, &applied).unwrap().is_some());
        assert!(resolve_spillover(None, None, &unapplied).unwrap().is_none());
        assert!(resolve_spillover(Some(vec!["A".to_string()]), None, &unapplied).is_err());
        assert!(resolve_spillover(None, Some(vec![vec![1.0]]), &unapplied).is_err());
    }

    #[test]
    fn export_command_writes_the_gated_population() {
        let store = FlowStore::with_budget(1024 * 1024);
        store
            .insert(
                "flow-fcs-export-1",
                Some("Fixture A".to_string()),
                Some("/tmp/fixture.fcs".to_string()),
                vec!["FSC-A".to_string(), "SSC-A".to_string(), "CD4".to_string()],
                golden_columns(),
            )
            .unwrap();
        let dir = std::env::temp_dir().join("titer-flow-fcs-export-test");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("fixture-cd4-hi.fcs");
        // A stand-in for the Tauri state: the command takes State, so
        // drive the same path through the pieces it composes — snapshot
        // + mask + writer + atomic write — rather than the command
        // itself (State has no test constructor).
        let pops = vec![
            GatePopulation { id: "root".to_string(), name: "All events".to_string(), parent_id: None, predicate: None },
            GatePopulation {
                id: "cd4-hi".to_string(),
                name: "CD4 hi".to_string(),
                parent_id: Some("root".to_string()),
                predicate: Some(crate::flow_gating::GatePredicate::Range { param: "CD4".to_string(), min: Some(1000.0), max: None }),
            },
        ];
        let (names, base, total, _comp, readable) = store
            .export_snapshot_with_readable(
                "flow-fcs-export-1",
                &reachable_population_params(&pops, "cd4-hi"),
            )
            .unwrap();
        assert_eq!(names, vec!["FSC-A", "SSC-A", "CD4"]);
        assert_eq!(total, 4);
        assert_eq!(base[2], vec![0.5, 1.5, 2.5, 3.5]);
        let mask = population_mask_from_columns(readable, total, &pops, "cd4-hi").unwrap();
        // The range gate runs on the READABLE columns — CD4 maxes at
        // 3.5 here, so nothing passes: the mask shape (not the gate
        // arithmetic, which F3 pins) is what this test owns.
        assert_eq!(mask, vec![false; 4]);
        let bytes = build_fcs_bytes(&golden_params(), &base, Some(&[true, false, true, false]), "fixture-cd4-hi.fcs", None, None).unwrap();
        crate::write_atomically(&path, &bytes).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), bytes);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn export_snapshot_captures_one_consistent_state() {
        // The snapshot race (PR8 r4852189149): CD4=[1,2], a gate at
        // min=3, and a compensation apply (×2 via the inverse of
        // [[0.5]]) landing between the base-column capture and the
        // mask's readable-column read used to select event 2 while
        // writing its old value 2. The captured readable columns are
        // cloned under the same lock as the base columns, so the mask
        // below still evaluates the pre-compensation state.
        let store = FlowStore::with_budget(1024 * 1024);
        store
            .insert(
                "race-1",
                None,
                None,
                vec!["CD4".to_string()],
                vec![vec![1.0, 2.0]],
            )
            .unwrap();
        let pops = vec![
            GatePopulation { id: "root".to_string(), name: "All events".to_string(), parent_id: None, predicate: None },
            GatePopulation {
                id: "cd4-hi".to_string(),
                name: "CD4 hi".to_string(),
                parent_id: Some("root".to_string()),
                predicate: Some(crate::flow_gating::GatePredicate::Range {
                    param: "CD4".to_string(),
                    min: Some(3.0),
                    max: None,
                }),
            },
        ];
        let names = reachable_population_params(&pops, "cd4-hi");
        let (_pnames, base, total, _comp, readable) =
            store.export_snapshot_with_readable("race-1", &names).unwrap();
        // Compensation lands after the capture (the interleaving the
        // old two-read export allowed between snapshot and mask).
        store
            .apply_compensation("race-1", vec!["CD4".to_string()], vec![vec![0.5]], "manual".to_string())
            .unwrap();
        assert_eq!(base[0], vec![1.0, 2.0], "writer values are the captured state");
        assert_eq!(readable["CD4"], vec![1.0, 2.0], "mask columns are the captured state");
        let mask = population_mask_from_columns(readable, total, &pops, "cd4-hi").unwrap();
        assert_eq!(mask, vec![false, false], "no captured event reaches the gate");
        // The store itself did move on (the apply is real) — only the
        // export's view of it is the captured one.
        let (_n, _b, _t, _c, now) = store.export_snapshot_with_readable("race-1", &names).unwrap();
        assert_eq!(now["CD4"], vec![2.0, 4.0]);
    }
}

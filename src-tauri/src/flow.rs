//! FlowJo track — FCS 2.0–3.2 reader (seq 443, F1c).
//!
//! Wires the ADOPTED `flow-fcs` 0.6.0 crate (verdict re-pinned in
//! tests/checks.ts, flow-f0) into F1a's event store (`flow_store.rs`). One public entry point:
//! `flow_import_fcs` (Tauri command) / `import_fcs_file` (plain function) —
//! a real FCS file goes in, its events land in the store, and only a
//! summary comes back (never event arrays).
//!
//! The crate is a *reader only* here. In particular:
//! - NEVER the crate's logicle/biexponential for display or gating — its
//!   `Biexponential` is arcsinh with the width ignored (evaluation §9).
//!   Transforms are a later lane's job; this lane applies none.
//! - NEVER the crate's compensation either: `$SPILLOVER`/`$SPILL`/`$COMP`
//!   is *reported* in the import summary (so the sample node can carry it)
//!   but not applied to the stored events.
//!
//! The six ADOPT conditions (evaluation doc) are implemented here:
//! 1. No logicle/biexponential use (see above).
//! 2. The `.fcs` extension gate: files with any other (or no) extension
//!    are staged under a `.fcs` name in a temp dir before opening.
//! 3. 24/8/64-bit int + ASCII data: refused up front with a clear
//!    "unsupported $DATATYPE/$PnB" error, never a crash or silent misread.
//! 4. No `specta`/`typescript` features (Cargo.toml declares only
//!    `compensation`).
//! 5. Short `$BYTEORD` forms (`"1,2"` / `"2,1"`) are normalised to the
//!    full forms before opening.
//! 6. HEADER-vs-TEXT DATA offsets are pre-validated and the file is
//!    REFUSED on disagreement — the crate trusts a non-zero wrong HEADER
//!    offset blindly and silently returns garbage values.
//!
//! Two more normalisations the evaluation's gap list requires:
//! - Blank (space-filled) HEADER ANALYSIS offsets are treated as 0
//!   (FCS §3.8 explicitly allows spaces for unused offsets); the crate's
//!   header parser fails on them.
//! - A bare legacy `SPILL` keyword (no `$`) is renamed to `$SPILL`
//!   (dropped when `$SPILL`/`$SPILLOVER` is already present).
//!
//! Three more from the FlowJo real-data legs (seq 730/731/732, public
//! corpus: Attune G11.fcs, FACSCalibur data1.fcs, coulter.lmd,
//! variable_int_example.fcs):
//! - FCS 3.x files missing required offset keywords
//!   (`$BEGINSTEXT`/`$ENDSTEXT`/`$NEXTDATA`, …) get them added with
//!   their no-op defaults — the crate refuses the file without them,
//!   which is how Titer's own pre-seq-730 exports became unreadable.
//! - TEXT segments space-padded to a block boundary, or missing their
//!   closing delimiter (a dangling final key included), parse leniently
//!   and are rebuilt canonically in the staged copy.
//! - Legacy log-amp / gain scaling (seq 709): `$PnE` decades > 0
//!   linearise as `f2 · 10^(f1·x/$PnR)` and `$PnG` gain ≠ 0,1 divides
//!   (FACSCalibur/FACScan FCS 2.0; FlowIO/FlowKit preprocessing — the
//!   public data1.fcs FL1-H median 252 channels is 9.647 linear, FSC-H
//!   258/3.67). Applied to the decoded columns and recorded as a
//!   normalisation; digital-linear files (PnE 0,0 / PnG 1 or 0) are
//!   untouched, and a malformed calibration (f2 ≤ 0, negative gain,
//!   absurd decades, overflow) warns and leaves the raw column.
//! - Integer DATA words carrying flag bits above the `$PnR` range are
//!   masked to the range bits in the staged copy, in the integer
//!   domain: the crate converts 32-bit words to f32 before masking, so
//!   the flag bits rounded the value's low bits first (seq 732).
//!
//! Seq 715 ($TIMESTEP): the Time parameter is stored in ticks, with
//! `$TIMESTEP` seconds per tick (0.01 on the real LSRII file, so raw
//! ticks read 100x the seconds FlowJo shows). The reader scales the
//! Time column to seconds at import and reports the keyword in the
//! summary, so the sample node records it and an FCS export writes
//! ticks + `$TIMESTEP` back (`flow_export.rs`) instead of
//! double-scaling on re-import. An unusable $TIMESTEP (empty,
//! non-numeric, non-positive) warns and leaves Time in ticks, like an
//! unreadable spillover matrix — never a silent 100x axis.
//!
//! How staging works: the file is parsed (HEADER + TEXT per dataset in
//! the `$NEXTDATA` chain), the guard + datatype checks run on the parsed
//! values, and only when a normalisation (or the extension gate) requires
//! it is a staged copy written — TEXT rebuilt with the normalised
//! keywords, every offset that points past TEXT shifted by the TEXT
//! length delta (to a fixpoint, since digit counts can change), and all
//! other bytes (gaps, DATA, ANALYSIS, later datasets, trailing CRC)
//! copied verbatim. A clean `.fcs` file is opened in place, never copied.

use flow_fcs::Fcs;
use serde::Serialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use crate::flow_store::{FlowSampleInfo, FlowStore};

/// Maximum datasets walked in a `$NEXTDATA` chain (loop guard).
const MAX_DATASETS: usize = 16;

/// One parameter's metadata, as the file spells it.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FcsParameterMeta {
    /// Parameter name ($PnN).
    pub name: String,
    /// Bits per value ($PnB).
    pub bits: usize,
    /// Full-scale range in raw channel units ($PnR).
    pub range: usize,
    /// Stain / fluorochrome ($PnS), when the file names one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stain: Option<String>,
}

/// The spillover matrix a file carries ($SPILLOVER / $SPILL / $COMP),
/// reported — never applied — so the sample node can carry it.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FcsSpilloverSummary {
    /// Fluorochromes, in the matrix's row/column order.
    pub fluorochromes: Vec<String>,
    pub rows: usize,
    pub cols: usize,
    /// The matrix itself, rows in `fluorochromes` order.
    pub matrix: Vec<Vec<f32>>,
}

/// One dataset in the file, as opened.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FcsDatasetSummary {
    pub index: usize,
    pub parameters: usize,
    pub events: usize,
}

/// What `flow_import_fcs` returns: a summary only, never event arrays.
/// The store holds the events; the project holds a sample node built
/// from this (see `src/flow/fcs.ts`).
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FcsImportSummary {
    /// The event-store sample id (== the sample node's id, by convention).
    pub sample_id: String,
    pub name: String,
    pub source_path: String,
    /// FCS version string, e.g. "FCS3.0".
    pub version: String,
    /// The 0-based index of the dataset imported from the file's
    /// `$NEXTDATA` chain (0 for a single-dataset file).
    pub dataset: usize,
    /// Events loaded into the store (the selected dataset).
    pub event_count: usize,
    pub parameters: Vec<FcsParameterMeta>,
    /// Every dataset in the `$NEXTDATA` chain (the import loads the selected one).
    pub datasets: Vec<FcsDatasetSummary>,
    /// The file's spillover matrix, when it carries one (not applied).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub spillover: Option<FcsSpilloverSummary>,
    /// Instrument ($CYT), when the file names one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub instrument: Option<String>,
    /// Seconds per Time tick ($TIMESTEP), when the file carries a usable
    /// one. The stored Time column is already scaled to seconds
    /// (seq 715); this is the keyword, preserved for export.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub time_step: Option<f64>,
    /// What staging changed about the file before opening (empty when the
    /// file opened in place).
    pub normalisations: Vec<String>,
    /// Non-fatal notes (e.g. `$TOT` vs decoded-count mismatch, a
    /// `$NEXTDATA` chain that could not be fully read).
    pub warnings: Vec<String>,
    /// What the store holds now for this sample.
    pub store: FlowSampleInfo,
}

/// A parsed FCS file, columns extracted and ready to load into the store.
#[derive(Debug)]
pub(crate) struct ReadFcsSample {
    version: String,
    /// The 0-based `$NEXTDATA` dataset index these columns came from.
    dataset: usize,
    name: String,
    instrument: Option<String>,
    parameters: Vec<FcsParameterMeta>,
    columns: Vec<Vec<f32>>,
    event_count: usize,
    datasets: Vec<FcsDatasetSummary>,
    spillover: Option<FcsSpilloverSummary>,
    time_step: Option<f64>,
    normalisations: Vec<String>,
    warnings: Vec<String>,
}

/// One dataset's HEADER, as parsed (offsets are dataset-relative).
#[derive(Debug, Clone)]
struct HeaderView {
    version: String,
    text_start: usize,
    text_end: usize,
    data_start: usize,
    data_end: usize,
    analysis_start: usize,
    analysis_end: usize,
    /// Which of the six offset fields were blank (space-filled) — they
    /// read as 0 and must be rewritten as `0` when staging, or the
    /// crate's header parser fails on them.
    blank_fields: Vec<&'static str>,
}

/// One dataset, parsed but not yet opened: its HEADER + TEXT keywords.
/// (`Debug` so tests can `expect_err` on `inspect_chain` results —
/// BUG-REPORT #123 pins.)
#[derive(Debug)]
struct DatasetInfo {
    /// Absolute file offset of this dataset's HEADER.
    base: usize,
    header: HeaderView,
    delimiter: u8,
    /// Ordered TEXT keyword pairs (key, value).
    pairs: Vec<(String, String)>,
    /// The TEXT segment's INCLUSIVE end (index of its closing
    /// delimiter, dataset-relative). One less than `header.text_end`
    /// when the writer emitted an exclusive end (BUG-REPORT #134);
    /// rebuild math must use this, never the raw header value.
    text_end_inclusive: usize,
    /// Lenient-TEXT normalisations `parse_text` applied (seq 731: space
    /// padding trimmed, missing closing delimiter accepted). Non-empty
    /// forces a staged rebuild so TEXT is rewritten canonically.
    text_normalisations: Vec<String>,
    /// The `$NEXTDATA` value: byte offset from this dataset's start to
    /// the next dataset's HEADER (0 = last dataset).
    nextdata: usize,
    /// Absolute file offset where this dataset's span ends (the next
    /// dataset's base, or the file length).
    span_end: usize,
}

fn header_field(
    bytes: &[u8],
    base: usize,
    lo: usize,
    hi: usize,
    name: &'static str,
    blank_fields: &mut Vec<&'static str>,
) -> Result<usize, String> {
    let raw = bytes
        .get(base + lo..base + hi)
        .ok_or_else(|| format!("Truncated FCS HEADER: missing the {name} offset field"))?;
    let text = std::str::from_utf8(raw)
        .map_err(|_| format!("FCS HEADER {name} offset is not ASCII"))?;
    let trimmed = text.trim();
    if trimmed.is_empty() {
        // FCS §3.8: unused HEADER space is filled with ASCII spaces.
        blank_fields.push(name);
        return Ok(0);
    }
    trimmed.parse::<usize>().map_err(|_| {
        format!("FCS HEADER {name} offset {trimmed:?} is not a number")
    })
}

/// Parse one dataset's 58-byte HEADER at `base` (dataset-relative offsets).
fn parse_header(bytes: &[u8], base: usize) -> Result<HeaderView, String> {
    if bytes.len() < base + 58 {
        return Err(format!(
            "Truncated FCS HEADER: file is {} bytes, a dataset HEADER needs 58",
            bytes.len()
        ));
    }
    let version_raw = std::str::from_utf8(&bytes[base..base + 6])
        .map_err(|_| "FCS HEADER version is not ASCII".to_string())?;
    if !version_raw.starts_with("FCS") {
        // BUG-REPORT #125: the raw bytes are file content — never quote
        // them into an error that travels over IPC/MCP.
        return Err(format!(
            "Not an FCS file: expected a version like \"FCS3.0\" at byte {base}"
        ));
    }
    let mut blank_fields = Vec::new();
    let text_start = header_field(bytes, base, 10, 18, "TEXT begin", &mut blank_fields)?;
    let text_end = header_field(bytes, base, 18, 26, "TEXT end", &mut blank_fields)?;
    let data_start = header_field(bytes, base, 26, 34, "DATA begin", &mut blank_fields)?;
    let data_end = header_field(bytes, base, 34, 42, "DATA end", &mut blank_fields)?;
    let analysis_start =
        header_field(bytes, base, 42, 50, "ANALYSIS begin", &mut blank_fields)?;
    let analysis_end = header_field(bytes, base, 50, 58, "ANALYSIS end", &mut blank_fields)?;
    Ok(HeaderView {
        version: version_raw.trim().to_string(),
        text_start,
        text_end,
        data_start,
        data_end,
        analysis_start,
        analysis_end,
        blank_fields,
    })
}

/// Parse a TEXT segment: the delimiter is its first byte. Whether a
/// doubled delimiter inside a value is a literal delimiter depends on
/// the FCS version (sweep 117): escaping arrived with FCS 3.1, so
/// FCS 2.0/3.0 TEXT splits on every delimiter and empty values are
/// legal there — un-doubling a 3.0 segment welds an empty value to
/// the next keyword (`$COM` swallowing `/$DATATYPE`) and every
/// following pair shifts, desynchronising Titer's parse from the
/// crate's. FCS 3.1+ un-doubles, with a split-everywhere retry when
/// the un-doubled tokens show that same empty-value weld (a
/// key-position token containing delimiter+`$`, e.g.
/// `$COM/$DATATYPE`), mirroring the crate's fallback.
///
/// Returns the delimiter, the keyword pairs, the TEXT segment's
/// INCLUSIVE end (dataset-relative), and any lenient-parse
/// normalisations applied (seq 731). The inclusive end is what rebuild
/// splices replace: for a well-formed segment it is the closing
/// delimiter's index; for the exclusive-end writer bug it is one less
/// than the HEADER value (BUG-REPORT #134 — using the raw header value
/// there splices DATA byte 0); for space-padded / unclosed segments it
/// is the whole declared segment, padding included, so the staged
/// rebuild replaces it with canonical TEXT and every offset past it
/// shifts by the delta.
///
/// Leniency (seq 731, real Attune/FACSCalibur files) is bounded so DATA
/// bytes are never swallowed into TEXT: space padding is trimmed only
/// when at least two spaces follow the closing delimiter (one trailing
/// byte stays the exclusive-end case above), and padding / a missing
/// closing delimiter are accepted only when the declared TEXT segment
/// does not overlap the DATA interval — DATA entirely before TEXT
/// (coulter ds2) overlaps nothing and is forgiven like any other
/// layout (sweep 117).
type ParsedTextSegment = (u8, Vec<(String, String)>, usize, Vec<String>);

fn parse_text(
    bytes: &[u8],
    base: usize,
    text_start: usize,
    text_end: usize,
    data_start: usize,
    data_end: usize,
    version: &str,
) -> Result<ParsedTextSegment, String> {
    let start = base.checked_add(text_start).ok_or("TEXT offset overflow")?;
    let end = base.checked_add(text_end).ok_or("TEXT offset overflow")?;
    if start >= bytes.len() || end >= bytes.len() || start > end {
        return Err(format!(
            "TEXT segment {text_start}..{text_end} is outside the {} byte file",
            bytes.len()
        ));
    }
    let seg = &bytes[start..=end];
    let delim = seg[0];

    // Tokenise from after the opening delimiter. Tokens are
    // [key, value, key, value, …] plus a trailing token holding whatever
    // followed the last separator ("" for a well-formed segment). With
    // `escape`, a doubled delimiter is a literal and a single one
    // separates (FCS 3.1+); without it every delimiter separates
    // (FCS 2.0/3.0, where empty values are legal).
    let escape_aware = version
        .strip_prefix("FCS")
        .and_then(|v| v.split_once('.'))
        .is_some_and(|(major, minor)| {
            let major: u32 = major.trim().parse().unwrap_or(0);
            let minor: u32 = minor.trim().parse().unwrap_or(0);
            (major, minor) >= (3, 1)
        });
    let tokenise_as = |seg: &[u8], escape: bool| -> Vec<Vec<u8>> {
        let mut tokens: Vec<Vec<u8>> = Vec::new();
        let mut cur: Vec<u8> = Vec::new();
        let mut i = 1;
        while i < seg.len() {
            if seg[i] == delim {
                if escape && i + 1 < seg.len() && seg[i + 1] == delim {
                    cur.push(delim);
                    i += 2;
                } else {
                    tokens.push(std::mem::take(&mut cur));
                    i += 1;
                }
            } else {
                cur.push(seg[i]);
                i += 1;
            }
        }
        tokens.push(cur);
        tokens
    };
    // Tokenise, unwelding empty values (sweep 117, broadened sweep
    // 118). An FCS 3.1+ file that still carries an empty value
    // un-doubles key + empty value + next keyword into one token
    // (`$COM/$DATATYPE`). The crate's fallback splits the WHOLE
    // segment on every delimiter, which also destroys legitimately
    // escaped delimiters in values elsewhere (`$FIL` = `a//b.fcs`),
    // and its detection only covers `$`-key before `$`-keyword — an
    // empty `$COM` before `CREATOR`, an empty `TUBE NAME` before
    // `$DATATYPE`, a space-padded key, or an empty final pair all
    // stayed welded (the swallowed keyword lost, its value read as
    // the welded key's). Here only the welded KEY token is split —
    // value tokens keep their escaped delimiters — and a weld is
    // accepted only when the first part is a standard keyword, or
    // unwelding recovers a required keyword the escape-aware parse
    // lost, or the escape-aware parse doesn't pair up at all: a
    // legitimately escaped delimiter in a user keyword's name
    // (`$FOO//$BAR`) is indistinguishable from a weld in isolation,
    // so it keeps the escape-aware reading. The bool reports that an
    // unweld happened: the caller records a normalisation, forcing a
    // staged rebuild whose canonical TEXT (empty values written as a
    // space by `normalise_pairs`) the crate parses without any weld
    // fallback of its own.
    let tokenise = |seg: &[u8]| -> (Vec<Vec<u8>>, bool) {
        if !escape_aware {
            return (tokenise_as(seg, false), false);
        }
        let tokens = tokenise_as(seg, true);
        let is_standard = |part: &[u8]| -> bool {
            let text = String::from_utf8_lossy(part);
            let key = text.trim().to_ascii_uppercase();
            const STANDARD: &[&str] = &[
                "$BEGINANALYSIS", "$BEGINDATA", "$BEGINSTEXT", "$BEGINTEXT", "$BYTEORD",
                "$COM", "$COMP", "$CYT", "$CYTSN", "$DATATYPE", "$DATE", "$ENDANALYSIS",
                "$ENDDATA", "$ENDSTEXT", "$ENDTEXT", "$EXP", "$FIL", "$INST",
                "$LAST_MODIFIED", "$LAST_MODIFIER", "$MODE", "$NEXTDATA", "$ORIGINALITY",
                "$PAR", "$PROJ", "$SMNO", "$SPILL", "$SPILLOVER", "$SRC", "$SYS",
                "$TIMESTEP", "$TOT", "$TR", "$VOL",
            ];
            if STANDARD.contains(&key.as_str()) {
                return true;
            }
            // $P<n><suffix> parameter keywords.
            key.strip_prefix("$P").is_some_and(|rest| {
                let digits = rest.chars().take_while(|c| c.is_ascii_digit()).count();
                digits > 0 && digits < rest.len()
            })
        };
        let key_set = |toks: &[Vec<u8>]| -> Vec<String> {
            toks.iter()
                .step_by(2)
                .map(|t| String::from_utf8_lossy(t).trim().to_ascii_uppercase())
                .collect()
        };
        let mut unwelded: Vec<Vec<u8>> = Vec::with_capacity(tokens.len());
        let mut any_standard_first = false;
        let mut any_trigger = false;
        let mut expect_key = true;
        for token in &tokens {
            let parts: Vec<&[u8]> = if expect_key && token.contains(&delim) {
                token.split(|b| *b == delim).collect()
            } else {
                Vec::new()
            };
            let trigger = parts.len() > 1
                && (is_standard(parts[0])
                    || parts[1..]
                        .iter()
                        .any(|part| part.iter().find(|b| !b.is_ascii_whitespace()) == Some(&b'$')));
            if trigger {
                any_trigger = true;
                any_standard_first |= is_standard(parts[0]);
                for (i, part) in parts.iter().enumerate() {
                    if i > 0 {
                        unwelded.push(Vec::new());
                    }
                    unwelded.push(part.to_vec());
                }
                expect_key = false;
            } else {
                unwelded.push(token.clone());
                expect_key = !expect_key;
            }
        }
        if !any_trigger {
            return (tokens, false);
        }
        let closed_pairs = |toks: &[Vec<u8>]| {
            toks.len() >= 3
                && toks.last().is_some_and(|t| t.is_empty())
                && (toks.len() - 1).is_multiple_of(2)
        };
        let required = ["$DATATYPE", "$PAR", "$BEGINDATA", "$BYTEORD"];
        let escape_keys = key_set(&tokens);
        let unwelded_keys = key_set(&unwelded);
        let recovers_required = required
            .iter()
            .any(|k| !escape_keys.iter().any(|e| e == k) && unwelded_keys.iter().any(|u| u == k));
        if any_standard_first || recovers_required || (!closed_pairs(&tokens) && closed_pairs(&unwelded)) {
            (unwelded, true)
        } else {
            (tokens, false)
        }
    };
    let weld_note = || {
        "TEXT carried an empty keyword value that welded to the next keyword; \
         rebuilt TEXT canonically"
            .to_string()
    };
    // Pairs from tokens, or None when they do not form at least one
    // complete pair. `closed` requires the trailing empty token a
    // closing delimiter leaves; unclosed segments may end on a complete
    // pair or on a dangling key (kept, at an empty value).
    let pairs_of = |tokens: &[Vec<u8>], closed: bool| -> Option<Vec<(String, String)>> {
        let body: &[Vec<u8>] = if closed {
            if tokens.len() < 3 || !tokens.last().is_some_and(|t| t.is_empty()) {
                return None;
            }
            &tokens[..tokens.len() - 1]
        } else {
            if tokens.len() < 2 || tokens.last().is_some_and(|t| t.is_empty()) {
                return None;
            }
            tokens
        };
        if body.is_empty() {
            return None;
        }
        let mut pairs = Vec::with_capacity(body.len().div_ceil(2));
        for chunk in body.chunks(2) {
            let key = String::from_utf8_lossy(&chunk[0]).into_owned();
            let value = chunk
                .get(1)
                .map(|v| String::from_utf8_lossy(v).into_owned())
                .unwrap_or_default();
            pairs.push((key, value));
        }
        // A closed segment must hold whole pairs; an unclosed one may
        // dangle exactly one key, never more (chunks already bound it).
        if closed && !body.len().is_multiple_of(2) {
            return None;
        }
        Some(pairs)
    };
    let malformed = || {
        "Malformed TEXT segment: it must start and end with its delimiter".to_string()
    };

    // Well-formed: ends with its closing delimiter, whole pairs.
    let (tokens, unwelded) = tokenise(seg);
    if let Some(pairs) = pairs_of(&tokens, true) {
        let notes = if unwelded { vec![weld_note()] } else { Vec::new() };
        return Ok((delim, pairs, text_end, notes));
    }
    // Exclusive-end writer bug (coulter.lmd): TEXT end points one byte
    // past the closing delimiter. Tolerate exactly one trailing byte —
    // never more, so DATA bytes are never swallowed into TEXT — and
    // report the inclusive end one below the HEADER value (#134).
    if seg.len() >= 2 && seg[seg.len() - 2] == delim && seg[seg.len() - 1] != delim {
        let (tokens, unwelded) = tokenise(&seg[..seg.len() - 1]);
        if let Some(pairs) = pairs_of(&tokens, true) {
            let notes = if unwelded { vec![weld_note()] } else { Vec::new() };
            return Ok((delim, pairs, text_end - 1, notes));
        }
    }
    // Seq 731 leniency, only inside the declared TEXT extent: the
    // segment must not overlap DATA, or the bytes being forgiven could
    // be DATA byte 0 (the #134 shape).
    // Interval overlap, not just the start point (sweep 117): DATA
    // entirely before TEXT (coulter ds2) cannot be swallowed by
    // forgiving TEXT, so its padded/unclosed TEXT is lenient too. A
    // zero DATA end is unknown — treat DATA as its start point.
    let data_last = if data_end == 0 { data_start } else { data_end };
    if data_start != 0 && data_start <= text_end && data_last >= text_start {
        return Err(malformed());
    }
    let mut notes = Vec::new();
    let mut body = seg;
    let trailing_spaces = seg.iter().rev().take_while(|&&b| b == b' ').count();
    if trailing_spaces >= 2 {
        // Attune G11.fcs pads TEXT with spaces to the block boundary,
        // closing delimiter far before the HEADER TEXT end.
        body = &seg[..seg.len() - trailing_spaces];
        notes.push(format!(
            "Trimmed {trailing_spaces} bytes of space padding after the TEXT segment \
             and rebuilt TEXT canonically"
        ));
        let (tokens, unwelded) = tokenise(body);
        if let Some(pairs) = pairs_of(&tokens, true) {
            if unwelded {
                notes.push(weld_note());
            }
            return Ok((delim, pairs, text_end, notes));
        }
    }
    // Missing closing delimiter: complete pairs, or one dangling
    // final key kept at an empty value. (data1.fcs itself is FCS 2.0
    // and closed under split-everywhere — sweep 117; this leniency
    // is for writers that omit the closing delimiter outright.)
    let (tokens, unwelded) = tokenise(body);
    if let Some(pairs) = pairs_of(&tokens, false) {
        if unwelded {
            notes.push(weld_note());
        }
        notes.push(
            "TEXT segment has no closing delimiter; rebuilt TEXT canonically".to_string(),
        );
        return Ok((delim, pairs, text_end, notes));
    }
    Err(malformed())
}

/// Serialise TEXT pairs with the delimiter, doubling the delimiter inside
/// keys and values (the inverse of `parse_text`).
fn serialise_text(delim: u8, pairs: &[(String, String)]) -> Vec<u8> {
    let escape = |s: &str| -> Vec<u8> {
        let mut out = Vec::with_capacity(s.len());
        for &b in s.as_bytes() {
            out.push(b);
            if b == delim {
                out.push(b);
            }
        }
        out
    };
    let mut out = vec![delim];
    for (i, (k, v)) in pairs.iter().enumerate() {
        if i > 0 {
            out.push(delim);
        }
        out.extend_from_slice(&escape(k));
        out.push(delim);
        out.extend_from_slice(&escape(v));
    }
    out.push(delim);
    out
}

fn lookup<'a>(pairs: &'a [(String, String)], key: &str) -> Option<&'a str> {
    // FCS keywords are case-insensitive and vendor values are often
    // space-padded (Bug #124): match keys case-insensitively, ignoring
    // surrounding whitespace on both sides. A duplicated keyword reads
    // as its LAST occurrence (sweep 117): the crate stores keywords in
    // a hash map, so last wins there — staging decisions (masking
    // rewrites DATA bytes on $BYTEORD/$PnR) must read the same value
    // the crate will decode with, never the first.
    let key = key.trim();
    // Sweep 118: an exact-spelling occurrence wins over a case/space
    // variant wherever it sits. The crate's keyword map preserves keys
    // as-is (its required-keyword check is exact — sweep 117), so with
    // both spellings present the exact one is what it decodes with;
    // reading a later variant instead desynchronised the offset guard
    // and the mask plan from the decode. Variants still read when no
    // exact spelling exists (Bug #124), last occurrence winning
    // within each spelling class.
    pairs
        .iter()
        .rev()
        .find(|(k, _)| k == key)
        .or_else(|| pairs.iter().rev().find(|(k, _)| k.trim().eq_ignore_ascii_case(key)))
        .map(|(_, v)| v.as_str())
}

/// One warning per TEXT keyword repeated with the same spelling
/// (modulo surrounding space): earlier values were silently shadowed
/// by whichever occurrence `lookup`'s sweep-117/118 precedence keeps.
/// Case-variant spellings are not named. The warning names only the
/// key and its count — never a raw value: warnings are forwarded
/// unchanged into the tool-facing import summary (CR #300 Minor), so
/// embedding a retained value would also have to reproduce lookup's
/// exact-spelling tier here. The headerless fallback pairs come from
/// the crate's deduplicated map and must not be passed in (the call
/// site gates on the chain walk): their counts/order are not the
/// original TEXT order. First-seen key order is kept via `seen`;
/// `index` maps each trimmed key to its `seen` slot so distinct-key
/// scans stay linear, not quadratic (CR #300).
fn duplicate_keyword_warnings(pairs: &[(String, String)]) -> Vec<String> {
    let mut seen: Vec<(String, usize)> = Vec::new();
    let mut index: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for (key, _) in pairs {
        let key = key.trim();
        if let Some(&i) = index.get(key) {
            seen[i].1 += 1;
        } else {
            index.insert(key.to_string(), seen.len());
            seen.push((key.to_string(), 1));
        }
    }
    seen.iter()
        .filter(|(_, count)| *count > 1)
        .map(|(key, count)| {
            format!(
                "TEXT keyword \"{key}\" appears {count} times in this dataset — some values were shadowed."
            )
        })
        .collect()
}

fn lookup_usize(pairs: &[(String, String)], key: &str) -> Result<Option<usize>, String> {
    match lookup(pairs, key) {
        None => Ok(None),
        Some(v) => v
            .trim()
            .parse::<usize>()
            .map(Some)
            .map_err(|_| format!("TEXT keyword {key} has a non-numeric value {v:?}")),
    }
}

/// Condition 6 — the silent-misread guard. Refuse when a non-zero HEADER
/// DATA offset disagrees with the TEXT `$BEGINDATA`/`$ENDDATA` for the
/// same dataset. Missing TEXT offsets mean "trust the HEADER" (coulter
/// ds1 carries none); zero HEADER offsets mean "trust the TEXT" (the
/// 64-bit-offset case).
fn check_offsets(header: &HeaderView, pairs: &[(String, String)], index: usize) -> Result<(), String> {
    let begin = lookup_usize(pairs, "$BEGINDATA")?;
    let end = lookup_usize(pairs, "$ENDDATA")?;
    if header.data_start != 0 {
        if let Some(t) = begin {
            if t != header.data_start {
                return Err(format!(
                    "Refusing dataset {index}: HEADER DATA start {h} disagrees with TEXT $BEGINDATA {t} — \
                     the file's offsets are inconsistent, so its events cannot be trusted",
                    h = header.data_start
                ));
            }
        }
    }
    if header.data_end != 0 {
        if let Some(t) = end {
            if t != header.data_end {
                return Err(format!(
                    "Refusing dataset {index}: HEADER DATA end {h} disagrees with TEXT $ENDDATA {t} — \
                     the file's offsets are inconsistent, so its events cannot be trusted",
                    h = header.data_end
                ));
            }
        }
    }
    if header.data_start != 0 && header.data_end != 0 && header.data_end < header.data_start {
        return Err(format!(
            "Refusing dataset {index}: HEADER DATA end {} is before DATA start {}",
            header.data_end, header.data_start
        ));
    }
    Ok(())
}

/// Condition 3 (+ histogram mode): refuse data the crate cannot decode,
/// with a clear error naming the keyword — never a crash, never a
/// silent misread.
///
/// Version gating (Plane 7 Lane A): per-parameter `$PnDATATYPE` is
/// defined by FCS 3.2; before 3.2 the global `$DATATYPE` governs. The
/// crate honours `$PnDATATYPE` at every version, so a pre-3.2 file whose
/// `$PnDATATYPE` disagrees with `$DATATYPE` is ambiguous — spec readers
/// and lenient readers decode different bytes — and is refused naming
/// the parameter. Pinned interpretations where exactly one decoding
/// exists (no ambiguity, no width coercion): `$PnDATATYPE` equal to the
/// global pre-3.2, `$PnDATATYPE` with no global at any version, and a
/// declared F/D under an FCS 2.0 header all read as declared.
fn check_datatype(pairs: &[(String, String)], index: usize, version: &str) -> Result<(), String> {
    if lookup(pairs, "$MODE").map(|v| v.trim().eq_ignore_ascii_case("C")).unwrap_or(false) {
        return Err(format!(
            "Dataset {index} is histogram-mode ($MODE C), which is unsupported — list-mode ($MODE L) only"
        ));
    }
    // $DATATYPE values are case-insensitive and often space-padded (Bug #124).
    // Sweep 118: a missing or ASCII global no longer short-circuits —
    // per-channel `$PnDATATYPE` (which `integer_mask_plan` already
    // honoured with no global at all) decides each channel, and the
    // global refusal applies only to channels it actually governs.
    let datatype = lookup(pairs, "$DATATYPE").map(|v| v.trim().to_ascii_uppercase());
    let Some(par) = lookup_usize(pairs, "$PAR")? else {
        return match datatype.as_deref() {
            Some("A") => Err(format!(
                "Dataset {index} uses ASCII data ($DATATYPE A), which is unsupported — integer, float and double data only"
            )),
            Some(d) if !matches!(d, "I" | "F" | "D") => Err(format!(
                "Dataset {index} has unsupported $DATATYPE {d:?} — expected I, F or D"
            )),
            _ => Ok(()),
        };
    };
    // Issue 122: NEVER loop `1..=par` here — a hostile file can declare
    // $PAR = usize::MAX and freeze the app at 100% CPU before the reader
    // is ever invoked (a ~90-byte file suffices). Instead, scan the TEXT
    // pairs once and validate only the `$P<n>B` keys actually present
    // with `1 <= n <= par` — keys beyond $PAR were never checked by the
    // old loop either, and the pair count is bounded by the file size.
    // Last occurrence wins, as `lookup` and the crate's keyword map do
    // (sweep 117). Matching folds case (Bug #124: a lowercase `$p1b`
    // must be found exactly as `lookup` finds it) — the single-scan
    // structure is Issue 122's, the matching is #124's; neither fix is
    // waived for the other. Each channel's width is validated against
    // its EFFECTIVE datatype — `$PnDATATYPE` when present, else the
    // global `$DATATYPE` (sweep 117): the crate resolves datatype per
    // channel (FCS 3.2+), so a global-F file with a 16-bit integer
    // channel is valid and must not be refused, and a global-I file's
    // float channel must not be width-checked as an integer.
    // Exact spelling beats a case/space variant (sweep 118, as in
    // `lookup`); last occurrence wins within each spelling class.
    let mut bits_by_n: std::collections::BTreeMap<usize, (bool, &str)> = Default::default();
    let mut type_by_n: std::collections::BTreeMap<usize, (bool, String)> = Default::default();
    for (key, value) in pairs {
        let key_upper = key.trim().to_ascii_uppercase();
        let Some(rest) = key_upper.strip_prefix("$P") else {
            continue;
        };
        let (n_str, is_bits) = match rest.strip_suffix("DATATYPE") {
            Some(n) => (n, false),
            None => match rest.strip_suffix('B') {
                Some(n) => (n, true),
                None => continue,
            },
        };
        let Ok(n) = n_str.parse::<usize>() else {
            continue;
        };
        let canonical = if is_bits {
            format!("$P{n}B")
        } else {
            format!("$P{n}DATATYPE")
        };
        if key_upper != canonical || n == 0 || n > par {
            continue;
        }
        let exact = key == &canonical;
        if is_bits {
            if bits_by_n.get(&n).is_none_or(|(was_exact, _)| exact || !was_exact) {
                bits_by_n.insert(n, (exact, value));
            }
        } else if type_by_n.get(&n).is_none_or(|(was_exact, _)| exact || !was_exact) {
            type_by_n.insert(n, (exact, value.trim().to_ascii_uppercase()));
        }
    }
    // Plane 7 Lane A: pre-3.2, a $PnDATATYPE that disagrees with the
    // global is ambiguous (see the doc comment) — refuse before any
    // width validation that would bless one reading.
    let (major, minor) = version
        .strip_prefix("FCS")
        .and_then(|v| v.split_once('.'))
        .map(|(maj, min)| {
            (
                maj.trim().parse::<u32>().unwrap_or(0),
                min.trim().parse::<u32>().unwrap_or(0),
            )
        })
        .unwrap_or((0, 0));
    if (major, minor) < (3, 2) {
        if let Some(global) = datatype.as_deref() {
            for (n, (_, t)) in &type_by_n {
                if t != global {
                    return Err(format!(
                        "Dataset {index} has $P{n}DATATYPE {t:?} disagreeing with $DATATYPE {global:?} \
                         in a {version} file — per-parameter datatypes ($PnDATATYPE) are defined by \
                         FCS 3.2+, before which the global $DATATYPE governs; refusing to guess which \
                         declaration describes the stored bytes (expected $P{n}DATATYPE {global} or an \
                         FCS 3.2 header)"
                    ));
                }
            }
        }
    }
    // Sweep 131 Low #15: validate the UNION of channels carrying
    // $PnB or $PnDATATYPE, in ascending parameter order (both maps
    // are BTreeMaps, so the first refusal always names the same —
    // lowest — offending parameter, never a hash-order accident).
    // Iterating $PnB alone also let a channel with an invalid
    // $PnDATATYPE but no $PnB pass unchecked.
    let channels: std::collections::BTreeSet<usize> = bits_by_n.keys().chain(type_by_n.keys()).copied().collect();
    if channels.is_empty() || type_by_n.len() < par {
        // Some channel is governed by the global alone (or no channel
        // declares anything): an ASCII/unknown global refuses here
        // instead of passing because no $PnB happened to be present.
        // A global every channel overrides (type_by_n covers $PAR)
        // does not refuse — the overrides govern (sweep 118).
        match datatype.as_deref() {
            Some("A") if type_by_n.len() < par => {
                return Err(format!(
                    "Dataset {index} uses ASCII data ($DATATYPE A), which is unsupported — integer, float and double data only"
                ));
            }
            Some(d) if !matches!(d, "I" | "F" | "D") && type_by_n.len() < par => {
                return Err(format!("Dataset {index} has unsupported $DATATYPE {d:?} — expected I, F or D"));
            }
            _ => {}
        }
    }
    for n in channels {
        let per_channel = type_by_n.contains_key(&n);
        let effective = type_by_n.get(&n).map(|(_, t)| t.as_str()).or(datatype.as_deref());
        let Some(effective) = effective else {
            continue; // No datatype anywhere for this channel: the crate reports it.
        };
        let source = if per_channel { format!("$P{n}DATATYPE") } else { "$DATATYPE".to_string() };
        if effective == "A" && !per_channel {
            return Err(format!(
                "Dataset {index} uses ASCII data ($DATATYPE A), which is unsupported — integer, float and double data only"
            ));
        }
        if !matches!(effective, "I" | "F" | "D") {
            return Err(format!("Dataset {index} has unsupported {source} {effective:?} — expected I, F or D"));
        }
        let Some((_, value)) = bits_by_n.get(&n) else {
            continue; // Datatype validated above; no width declared.
        };
        let value = *value;
        let bits = value.trim().parse::<usize>().map_err(|_| {
            format!("TEXT keyword $P{n}B has a non-numeric value {value:?}")
        })?;
        if bits % 8 != 0 {
            // Bit-packed widths take the crate's MSB-first path, which
            // is integer-only: a float/double bit field has no defined
            // decoding, so refuse here naming the parameter instead of
            // falling through to a downstream decode error.
            if effective != "I" {
                return Err(format!(
                    "Dataset {index} has unsupported data: bit-packed $P{n}B {bits} under {source} {effective} — \
                     only integer (I) data may be bit-packed; expected $P{n}B 32 for F, 64 for D"
                ));
            }
            if bits > 64 {
                return Err(format!(
                    "Dataset {index} has unsupported data: bit-packed $P{n}B {bits} under {source} {effective} — \
                     widths past 64 bits cannot be decoded"
                ));
            }
            continue;
        }
        let ok = match effective {
            "I" => matches!(bits, 16 | 32),
            "F" => bits == 32,
            "D" => bits == 64,
            _ => false,
        };
        if !ok {
            return Err(format!(
                "Dataset {index} has unsupported data: {source} {effective} with $P{n}B {bits} — \
                 Titer reads 16/32-bit integers, 32-bit floats and 64-bit doubles only"
            ));
        }
    }
    Ok(())
}

/// Parse every dataset in the `$NEXTDATA` chain (headers + TEXT only):
/// the guard and the datatype check run on each one, before anything is
/// opened. Returns the datasets in chain order.
fn inspect_chain(bytes: &[u8]) -> Result<Vec<DatasetInfo>, String> {
    let mut datasets = Vec::new();
    let mut seen: HashSet<usize> = HashSet::new();
    let mut base = 0usize;
    loop {
        if datasets.len() >= MAX_DATASETS {
            return Err(format!(
                "$NEXTDATA chain runs past {MAX_DATASETS} datasets — refusing a suspicious file"
            ));
        }
        if !seen.insert(base) {
            return Err(format!(
                "$NEXTDATA chain loops back to byte {base} — refusing a suspicious file"
            ));
        }
        let header = parse_header(bytes, base)?;
        if header.text_start == 0 || header.text_end == 0 {
            return Err(format!(
                "Dataset {} has no TEXT segment (HEADER TEXT offsets are 0)",
                datasets.len()
            ));
        }
        // BUG-REPORT #123: TEXT must start at or after the 58-byte
        // HEADER — a smaller text_start makes rebuild_dataset splice
        // into the HEADER and then panic copying 58 header bytes back
        // into a shortened span.
        if header.text_start < 58 {
            return Err(format!(
                "Dataset {} has a TEXT start of {} — inside the 58-byte HEADER, refusing a malformed file",
                datasets.len(),
                header.text_start
            ));
        }
        let (delimiter, pairs, text_end_inclusive, text_normalisations) = parse_text(
            bytes,
            base,
            header.text_start,
            header.text_end,
            header.data_start,
            header.data_end,
            &header.version,
        )?;
        check_offsets(&header, &pairs, datasets.len())?;
        check_datatype(&pairs, datasets.len(), &header.version)?;
        let nextdata = lookup_usize(&pairs, "$NEXTDATA")?.unwrap_or(0);
        let span_end = if nextdata == 0 {
            bytes.len()
        } else {
            let next_base = base.checked_add(nextdata).ok_or("$NEXTDATA offset overflow")?;
            if next_base <= base || next_base >= bytes.len() {
                return Err(format!(
                    "$NEXTDATA {nextdata} from the dataset at byte {base} points to byte {next_base}, \
                     outside the {} byte file",
                    bytes.len()
                ));
            }
            next_base
        };
        // BUG-REPORT #123: the next dataset must start strictly after
        // this dataset's TEXT ends — otherwise rebuild_dataset splices
        // TEXT into a span that ends before TEXT does and panics.
        if base.checked_add(header.text_end).is_none_or(|end| end >= span_end) {
            return Err(format!(
                "$NEXTDATA {nextdata} from the dataset at byte {base} points to byte {span_end}, \
                 at or before its TEXT end {} — refusing a malformed file",
                base + header.text_end
            ));
        }
        datasets.push(DatasetInfo {
            base,
            header,
            delimiter,
            pairs,
            text_end_inclusive,
            text_normalisations,
            nextdata,
            span_end,
        });
        if nextdata == 0 {
            break;
        }
        base = span_end;
        // A chained dataset without its own HEADER falls back to bare
        // TEXT in the crate; staging cannot rewrite what it cannot parse,
        // so the chain walk stops here and the crate's fallback handles it.
        if !bytes[base..].starts_with(b"FCS") {
            break;
        }
    }
    Ok(datasets)
}

/// The canonical exact spelling of a `$P<n><suffix>` parameter keyword
/// ("$p1r" → "$P1R", " $P12B " → "$P12B"), or `None` when `key` is not
/// one. FCS keywords are case-insensitive (Bug #124), but the crate's
/// keyword map is exact-key, so a lone variant spelling must be
/// canonicalised in the staged copy or the crate cannot open the file
/// at all (`$PnB`/`$PnN`) or reads the value as missing (`$PnR`).
/// Leading-zero spellings ("$P01B") and `$P0*` junk stay
/// uncanonicalised: no parameter 01 or 0 exists, and the crate's loud
/// refusal stands.
fn canonical_param_key(key: &str) -> Option<String> {
    let rest = key.trim().strip_prefix('$')?;
    let rest = rest.strip_prefix(['P', 'p'])?;
    let digits = rest.chars().take_while(|c| c.is_ascii_digit()).count();
    if digits == 0 || digits == rest.len() {
        return None;
    }
    let (num, suffix) = rest.split_at(digits);
    if num.len() > 1 && num.starts_with('0') {
        return None;
    }
    let n: usize = num.parse().ok()?;
    if n == 0 {
        return None;
    }
    Some(format!("$P{n}{}", suffix.to_ascii_uppercase()))
}

/// The canonical exact spelling of a spillover keyword (`$spillover`,
/// ` $SPILL `, `$Comp` → `$SPILLOVER` / `$SPILL` / `$COMP`), or `None`
/// when `key` is not one. FCS keywords are case-insensitive (Bug #124)
/// and the crate's spillover lookup is exact-key, so a LONE variant
/// spelling must be canonicalised in the staged copy — the same
/// treatment `$Pn*` keys already get — or the file's compensation
/// matrix is silently reported as absent. A bare `SPILL` is NOT this:
/// it carries no `$` and is handled by the dedicated rule below.
fn canonical_spill_key(key: &str) -> Option<&'static str> {
    let trimmed = key.trim();
    if trimmed.eq_ignore_ascii_case("$SPILLOVER") {
        Some("$SPILLOVER")
    } else if trimmed.eq_ignore_ascii_case("$SPILL") {
        Some("$SPILL")
    } else if trimmed.eq_ignore_ascii_case("$COMP") {
        Some("$COMP")
    } else {
        None
    }
}

/// The normalisations one dataset's TEXT needs (conditions 5 + bare
/// `SPILL`), applied to a copy of its pairs. Returns the new pairs plus
/// a note per change.
fn normalise_pairs(pairs: &[(String, String)]) -> (Vec<(String, String)>, Vec<String>) {
    let mut out: Vec<(String, String)> = pairs.to_vec();
    let mut notes = Vec::new();
    // Sweep 118: an empty value re-welds to the next keyword when TEXT
    // is re-serialised (the doubled delimiter reads as an escape), so
    // the staged copy writes a single space — presence preserved,
    // trim-reads as empty everywhere Titer looks. This also forces
    // the rebuild that keeps the crate away from the welded original.
    let mut empties = 0;
    for (_, v) in out.iter_mut() {
        if v.is_empty() {
            *v = " ".to_string();
            empties += 1;
        }
    }
    if empties > 0 {
        notes.push(format!(
            "Wrote {empties} empty keyword value(s) as a space so TEXT re-serialises without welding"
        ));
    }
    // Sweep 118: with both an exact spelling and a case/space variant
    // of one keyword present, the variant goes — the staged file must
    // not carry two spellings for the crate's exact-key map and
    // Titer's folded lookup to disagree over (see `lookup`).
    let exact_keys: Vec<String> = out.iter().map(|(k, _)| k.clone()).collect();
    let before = out.len();
    out.retain(|(k, _)| {
        let canonical = k.trim().to_ascii_uppercase();
        k == &canonical || !exact_keys.iter().any(|e| e == &canonical)
    });
    if out.len() != before {
        notes.push(
            "Dropped case/space-variant duplicate keyword(s) beside the exact spelling"
                .to_string(),
        );
    }
    // Plane 7B: a LONE case/space variant of a $P<n>* keyword (no exact
    // twin survived above) is canonicalised to the exact spelling the
    // crate's exact-key map reads — otherwise variant $PnB/$PnN files
    // refuse to open and variant $PnR reads as missing in the staged
    // copy (zeroing the range, blocking $PnE linearisation).
    let mut renamed = 0;
    for (k, _) in out.iter_mut() {
        if let Some(canonical) = canonical_param_key(k) {
            if *k != canonical {
                *k = canonical;
                renamed += 1;
            }
        }
    }
    if renamed > 0 {
        notes.push(format!(
            "Canonicalised {renamed} parameter keyword spelling(s) to the exact $Pn* form the reader requires"
        ));
    }
    // Round 24 Lane E / Round 25 Lane C: a LONE case/space variant of a spillover keyword
    // (no exact twin survived above) is canonicalised to the exact
    // spelling the crate's exact-key spillover lookup requires —
    // otherwise variant $spillover/$spill/$comp files import with the
    // spillover silently absent, while Titer's own folded lookups read
    // every other keyword case-insensitively (Bug #124, plane-7B $Pn*).
    // Sweep 136: two case/space variants with no exact twin
    // ($spillover beside $SpillOver) both survive the sweep-118
    // retain and would both rename to $SPILLOVER — staged TEXT
    // carrying the keyword twice with conflicting matrices, last
    // silently winning. Drop the earlier duplicates of each
    // canonical spill key (keep the last, matching `lookup`'s
    // variant tier) and name the conflict when values differ.
    {
        let mut last: std::collections::HashMap<&'static str, (usize, String)> =
            std::collections::HashMap::new();
        for (i, (k, v)) in out.iter().enumerate() {
            if let Some(canonical) = canonical_spill_key(k) {
                last.insert(canonical, (i, v.clone()));
            }
        }
        let mut conflicted: Vec<&'static str> = Vec::new();
        let mut index = 0usize;
        out.retain(|(k, v)| {
            let keep = match canonical_spill_key(k) {
                Some(canonical) => {
                    let (last_i, last_v) = &last[canonical];
                    if *last_i == index {
                        true
                    } else {
                        if v != last_v && !conflicted.contains(&canonical) {
                            conflicted.push(canonical);
                        }
                        false
                    }
                }
                None => true,
            };
            index += 1;
            keep
        });
        for canonical in conflicted {
            notes.push(format!(
                "Duplicate spillover keyword spellings canonicalise to {canonical} with conflicting values — kept the last occurrence"
            ));
        }
    }
    let mut spill_renamed = 0;
    for (k, _) in out.iter_mut() {
        if let Some(canonical) = canonical_spill_key(k) {
            if *k != canonical {
                *k = canonical.to_string();
                spill_renamed += 1;
            }
        }
    }
    if spill_renamed > 0 {
        notes.push(
            "Canonicalised spillover keyword spelling(s) to the exact $SPILLOVER/$SPILL/$COMP form the reader requires"
                .to_string(),
        );
        // Duplicate variants were already collapsed to the last
        // occurrence by the sweep-136 block above (exact duplicates
        // included), so at most one of each canonical key remains
        // here. Sweep 137 removed the second collapse loop that
        // merged in beside it: it could never find a duplicate.
    }
    for (k, v) in out.iter_mut() {
        // $BYTEORD keyword and value are case-insensitive / space-padded (Bug #124).
        if k.trim().eq_ignore_ascii_case("$BYTEORD") && v.trim() == "1,2" {
            *v = "1,2,3,4".to_string();
            notes.push("Normalised short $BYTEORD \"1,2\" to \"1,2,3,4\" (little-endian)".to_string());
        } else if k.trim().eq_ignore_ascii_case("$BYTEORD") && v.trim() == "2,1" {
            *v = "4,3,2,1".to_string();
            notes.push("Normalised short $BYTEORD \"2,1\" to \"4,3,2,1\" (big-endian)".to_string());
        }
    }
    let has_spill = out.iter().any(|(k, _)| {
        k.trim().eq_ignore_ascii_case("$SPILL") || k.trim().eq_ignore_ascii_case("$SPILLOVER")
    });
    // Round 25 Lane C: handle EVERY bare variant, not just the first.
    // Padded/mixed-case bares (" spill ", "SpIlL") survive sweep 118
    // together (no exact "SPILL" twin existed for it to drop beside),
    // and renaming only the first both strands the rest as bare
    // keywords in the staged copy and promotes the FIRST value over
    // the last-wins value `lookup` reads. Drop all bares when a
    // $ spill key is present; otherwise rename the LAST bare to
    // $SPILL and drop the earlier ones. A single bare behaves exactly
    // as before (same notes).
    let bare_count = out
        .iter()
        .filter(|(k, _)| k.trim().eq_ignore_ascii_case("SPILL"))
        .count();
    if bare_count > 0 {
        if has_spill {
            out.retain(|(k, _)| !k.trim().eq_ignore_ascii_case("SPILL"));
            notes.push("Dropped bare SPILL keyword (a $SPILL/$SPILLOVER is already present)".to_string());
        } else {
            let mut renamed_bare = false;
            let mut i = out.len();
            while i > 0 {
                i -= 1;
                if out[i].0.trim().eq_ignore_ascii_case("SPILL") {
                    if renamed_bare {
                        out.remove(i);
                    } else {
                        out[i].0 = "$SPILL".to_string();
                        renamed_bare = true;
                    }
                }
            }
            notes.push("Normalised bare SPILL keyword to $SPILL".to_string());
            if bare_count > 1 {
                notes.push(
                    "Dropped duplicate bare SPILL variant(s) beside the last occurrence".to_string(),
                );
            }
        }
    }
    (out, notes)
}

/// Seq 730 (reader half): required offset keywords an FCS 3.x dataset
/// is missing, with the no-op value staging adds for each.
/// `$BEGINSTEXT`/`$ENDSTEXT`/`$NEXTDATA` default to 0 (no supplementary
/// TEXT, no chained dataset — the state `inspect_chain` already assumed
/// for a missing `$NEXTDATA`); the ANALYSIS/DATA offsets default to the
/// HEADER's own values, which `check_offsets` already trusted when TEXT
/// omitted them. `$BEGINDATA`/`$ENDDATA` are only added when the HEADER
/// carries a real offset to copy — a fabricated 0 would help nothing.
/// Presence is EXACT-key (sweep 117): the crate's required-keyword
/// check is `contains_key("$BEGINSTEXT")` with keys preserved as-is,
/// so a `$beginstext` or space-padded variant — the vendor sloppiness
/// Bug #124 established exists — does not satisfy it; the canonical
/// keyword is added beside the variant. FCS 2.0 predates the STEXT /
/// ANALYSIS keywords, but the crate's 2.0 required set still includes
/// `$NEXTDATA`, so a 2.0 dataset missing it gets the 0 default too
/// (the other 2.0 requirements are not safely defaultable).
fn missing_required_keywords(info: &DatasetInfo) -> Vec<(String, String)> {
    if info.header.version.starts_with("FCS2") {
        return if info.pairs.iter().any(|(k, _)| k == "$NEXTDATA") {
            Vec::new()
        } else {
            vec![("$NEXTDATA".to_string(), "0".to_string())]
        };
    }
    if !info.header.version.starts_with("FCS3") {
        return Vec::new();
    }
    let defaults: [(&str, Option<usize>); 7] = [
        ("$BEGINSTEXT", Some(0)),
        ("$ENDSTEXT", Some(0)),
        ("$NEXTDATA", Some(0)),
        ("$BEGINANALYSIS", Some(info.header.analysis_start)),
        ("$ENDANALYSIS", Some(info.header.analysis_end)),
        (
            "$BEGINDATA",
            (info.header.data_start != 0).then_some(info.header.data_start),
        ),
        (
            "$ENDDATA",
            (info.header.data_end != 0).then_some(info.header.data_end),
        ),
    ];
    defaults
        .into_iter()
        .filter_map(|(key, value)| {
            let present = info.pairs.iter().any(|(k, _)| k == key);
            match (present, value) {
                (false, Some(value)) => Some((key.to_string(), value.to_string())),
                _ => None,
            }
        })
        .collect()
}

/// Seq 732: how to mask one dataset's integer DATA words to their
/// `$PnR` range bits in the staged copy. `masks[i]` is the keep-mask
/// for parameter `i` (`None` = the range fills the word, nothing to
/// mask); `precision_risk` is true when a 32-bit word carries flag bits
/// above its range — the case where the crate's f32-first conversion
/// rounds the value before masking, and the only case that forces a
/// staged rebuild on its own (16-bit words are exact in f32, so the
/// crate's own mask is exact for them; they are still masked here
/// whenever a rebuild happens for another reason, matching FlowIO).
struct IntegerMaskPlan {
    widths: Vec<usize>,
    masks: Vec<Option<u32>>,
    little_endian: bool,
    precision_risk: bool,
    data_start: usize,
    data_end: usize,
    tot: Option<usize>,
}

/// The mask plan for a dataset, or `None` when there is nothing to mask
/// (non-integer data, bit-packed widths the crate unpacks itself,
/// ranges filling their words, or metadata too incomplete for the
/// crate to open the file anyway — its error stands). Refuses only
/// when masking is needed for correctness but cannot be done safely:
/// an unrecognised `$BYTEORD` over 32-bit flag-bit words.
fn integer_mask_plan(info: &DatasetInfo) -> Result<Option<IntegerMaskPlan>, String> {
    let pairs = &info.pairs;
    // Per-channel effective datatype (sweep 117): the crate resolves
    // `$PnDATATYPE` over the global `$DATATYPE` (FCS 3.2+) and only
    // range-masks integer channels. Keying the plan off the global
    // alone ANDed a float channel's bit pattern with its `$PnR` mask
    // under global I (100.0 becomes a denormal, silent destruction),
    // and left a flag-bit integer channel unmasked under global F.
    let datatype = lookup(pairs, "$DATATYPE").map(|v| v.trim().to_ascii_uppercase());
    let Some(par) = lookup_usize(pairs, "$PAR")? else {
        return Ok(None);
    };
    if par == 0 || par > pairs.len() {
        // $PAR beyond the keyword count cannot describe real parameters
        // (Issue 122: never loop to a hostile $PAR).
        return Ok(None);
    }
    let mut widths = Vec::with_capacity(par);
    let mut masks = Vec::with_capacity(par);
    let mut precision_risk = false;
    let mut any_integer = false;
    for n in 1..=par {
        let Some(bits) = lookup(pairs, &format!("$P{n}B"))
            .and_then(|v| v.trim().parse::<usize>().ok())
        else {
            return Ok(None);
        };
        let effective = lookup(pairs, &format!("$P{n}DATATYPE"))
            .map(|v| v.trim().to_ascii_uppercase())
            .or_else(|| datatype.clone());
        let Some(effective) = effective else {
            return Ok(None); // No datatype anywhere: the crate reports it.
        };
        if effective != "I" {
            // Float/double channel: counts toward the stride, never
            // masked. Widths were validated by check_datatype.
            if !matches!(bits, 32 | 64) {
                return Ok(None);
            }
            widths.push(bits / 8);
            masks.push(None);
            continue;
        }
        any_integer = true;
        if !matches!(bits, 16 | 32) {
            // Bit-packed / unsupported widths: check_datatype has
            // already refused the byte-aligned ones; the rest take the
            // crate's MSB-first unpacking, where no flag bits exist.
            return Ok(None);
        }
        widths.push(bits / 8);
        let range = lookup(pairs, &format!("$P{n}R"))
            .and_then(|v| v.trim().parse::<u64>().ok())
            .filter(|&r| r >= 2);
        // FlowIO's rule: mask to the next power of two at or above
        // $PnR, minus one (a 20-bit range in a 32-bit word keeps 20
        // bits; $PnR 11209599 keeps 24).
        let mask = range.and_then(|r| {
            let keep = r.checked_next_power_of_two()?;
            (keep < (1u64 << bits)).then_some((keep - 1) as u32)
        });
        if bits == 32 && mask.is_some() {
            precision_risk = true;
        }
        masks.push(mask);
    }
    if !any_integer {
        return Ok(None);
    }
    if masks.iter().all(Option::is_none) {
        return Ok(None);
    }
    let byteord = lookup(pairs, "$BYTEORD").map(|v| v.trim().to_string());
    let little_endian = match byteord.as_deref() {
        Some("1,2,3,4" | "1,2") => true,
        Some("4,3,2,1" | "2,1") => false,
        _ if precision_risk => {
            return Err(format!(
                "Refusing to stage integer data with flag bits above the $PnR range: \
                 $BYTEORD {:?} is not a byte order Titer can mask safely",
                byteord.as_deref().unwrap_or("<missing>")
            ));
        }
        _ => return Ok(None),
    };
    // DATA extent: HEADER offsets, falling back to TEXT (check_offsets
    // has already refused any disagreement between the two).
    let data_start = if info.header.data_start != 0 {
        info.header.data_start
    } else {
        lookup_usize(pairs, "$BEGINDATA")?.unwrap_or(0)
    };
    let data_end = if info.header.data_end != 0 {
        info.header.data_end
    } else {
        lookup_usize(pairs, "$ENDDATA")?.unwrap_or(0)
    };
    if data_start == 0 {
        return Ok(None);
    }
    let tot = lookup_usize(pairs, "$TOT")?;
    Ok(Some(IntegerMaskPlan {
        widths,
        masks,
        little_endian,
        precision_risk,
        data_start,
        data_end,
        tot,
    }))
}

/// Apply an `IntegerMaskPlan` to a rebuilt dataset span. `delta` is the
/// TEXT length change the rebuild applied: DATA past TEXT moved with
/// it, DATA before TEXT (coulter.lmd ds2) did not. Returns the
/// normalisation note when any parameter was masked. Only complete
/// events inside the DATA segment are touched — a segment too short
/// for `$TOT` is the crate's error to report, not a staging panic —
/// and a DATA segment overlapping TEXT or running past the span is
/// refused rather than masked into corruption.
fn mask_integer_data(
    span: &mut [u8],
    info: &DatasetInfo,
    plan: &IntegerMaskPlan,
    delta: isize,
) -> Result<Option<String>, String> {
    let stride: usize = plan.widths.iter().sum();
    if stride == 0 {
        return Ok(None);
    }
    let data_start = shifted(plan.data_start, info.text_end_inclusive, delta)?;
    // Segment end in span coordinates. A missing/zero end is derived
    // from $TOT; an end before the start is malformed.
    let data_end = if plan.data_end >= plan.data_start && plan.data_end != 0 {
        shifted(plan.data_end, info.text_end_inclusive, delta)?
    } else if let Some(tot) = plan.tot {
        data_start
            .checked_add(tot.saturating_mul(stride))
            .and_then(|v| v.checked_sub(1))
            .unwrap_or(usize::MAX)
    } else {
        return Ok(None);
    };
    let text_start = info.header.text_start;
    // Overlap guard against the ORIGINAL layout, on the EFFECTIVE
    // interval (sweep 117): a missing/backwards declared end derives
    // the end from $TOT above, so testing the declared `plan.data_end`
    // (0 or malformed) could never fire — a $TOT extent running into
    // TEXT (DATA-before-TEXT layout) masked TEXT bytes, and a DATA
    // start inside the 58-byte HEADER rewrote staged HEADER offsets.
    // DATA, TEXT and HEADER must be disjoint, or masking corrupts.
    let effective_end = if plan.data_end >= plan.data_start && plan.data_end != 0 {
        plan.data_end
    } else if let Some(tot) = plan.tot {
        plan.data_start
            .checked_add(tot.saturating_mul(stride))
            .and_then(|v| v.checked_sub(1))
            .unwrap_or(usize::MAX)
    } else {
        plan.data_start
    };
    if plan.data_start < 58 {
        return Err(
            "Refusing to mask integer DATA that starts inside the 58-byte HEADER".to_string(),
        );
    }
    if plan.data_start <= info.text_end_inclusive && effective_end >= text_start {
        return Err(
            "Refusing to mask integer DATA that overlaps the TEXT segment".to_string(),
        );
    }
    if data_start >= span.len() {
        return Err(format!(
            "Refusing to stage: DATA start {data_start} is past the {} byte dataset span",
            span.len()
        ));
    }
    let segment_len = (data_end.saturating_sub(data_start) + 1).min(span.len() - data_start);
    let events = (segment_len / stride).min(plan.tot.unwrap_or(usize::MAX));
    let masked_params = plan.masks.iter().filter(|m| m.is_some()).count();
    if masked_params == 0 || events == 0 {
        return Ok(None);
    }
    for event in 0..events {
        let mut at = data_start + event * stride;
        for (width, mask) in plan.widths.iter().zip(&plan.masks) {
            if let Some(mask) = mask {
                match width {
                    2 => {
                        let raw = if plan.little_endian {
                            u16::from_le_bytes([span[at], span[at + 1]])
                        } else {
                            u16::from_be_bytes([span[at], span[at + 1]])
                        };
                        let kept = (raw as u32 & mask) as u16;
                        let bytes = if plan.little_endian {
                            kept.to_le_bytes()
                        } else {
                            kept.to_be_bytes()
                        };
                        span[at..at + 2].copy_from_slice(&bytes);
                    }
                    4 => {
                        let raw = if plan.little_endian {
                            u32::from_le_bytes([span[at], span[at + 1], span[at + 2], span[at + 3]])
                        } else {
                            u32::from_be_bytes([span[at], span[at + 1], span[at + 2], span[at + 3]])
                        };
                        let kept = raw & mask;
                        let bytes = if plan.little_endian {
                            kept.to_le_bytes()
                        } else {
                            kept.to_be_bytes()
                        };
                        span[at..at + 4].copy_from_slice(&bytes);
                    }
                    _ => {}
                }
            }
            at += width;
        }
    }
    // A declared extent past the dataset span is capped above; say so
    // rather than claiming every parameter was masked (sweep 117).
    let truncated = data_end >= span.len();
    Ok(Some(format!(
        "Masked integer DATA flag bits above the $PnR range on {masked_params} \
         parameter(s) before opening (the reader converts to float before masking, \
         which rounds flag-bit words){}",
        if truncated {
            "; the declared DATA extent runs past the dataset span, so only the \
             events inside the span were masked"
        } else {
            ""
        }
    )))
}

/// Offsets that point past TEXT move with it when TEXT is rebuilt; an
/// offset at or before TEXT's end, or 0, does not move. (`$NEXTDATA` is
/// relative to the dataset start and its target is always past TEXT, so
/// it always moves when non-zero.)
///
/// BUG-REPORT #123: the positive shift is checked — an offset near
/// `usize::MAX` used to panic in debug (and wrap in release). Refuse
/// staging instead of producing a wrapped offset.
fn shifted(value: usize, text_end: usize, delta: isize) -> Result<usize, String> {
    if value == 0 || value <= text_end {
        Ok(value)
    } else if delta >= 0 {
        value.checked_add(delta as usize).ok_or_else(|| {
            format!("Offset {value} overflows when shifted by {delta} — refusing to stage")
        })
    } else {
        Ok(value.saturating_sub((-delta) as usize))
    }
}

/// Rebuild one dataset's span with normalised TEXT: TEXT re-serialised
/// (to a fixpoint, since offset digit counts can change the length),
/// HEADER fields + offset keywords shifted by the TEXT length delta, and
/// every other byte in the span kept in place (only shifted, never
/// reordered — a dataset's DATA may precede its TEXT, as coulter's
/// second dataset does).
fn rebuild_dataset(bytes: &[u8], info: &DatasetInfo) -> Result<(Vec<u8>, Vec<String>), String> {
    let header = &info.header;
    // BUG-REPORT #123 (defence in depth — inspect_chain already refuses
    // these, but rebuild_dataset must never panic even if called directly):
    // TEXT inside the 58-byte HEADER, or a TEXT range that runs past the
    // dataset span, cannot be spliced.
    if header.text_start < 58 {
        return Err(format!(
            "Dataset TEXT start {} is inside the 58-byte HEADER — refusing to stage",
            header.text_start
        ));
    }
    if header.text_start > header.text_end
        || header
            .text_end
            .checked_add(1)
            .zip(info.span_end.checked_sub(info.base))
            .is_none_or(|(text_to, span_len)| text_to > span_len)
    {
        return Err(
            "Dataset TEXT range runs past the end of its dataset span — refusing to stage"
                .to_string(),
        );
    }
    // Sweep 118: the DATA/TEXT/HEADER disjointness guard lived only
    // in the masking path, but the splice below rewrites TEXT and the
    // HEADER for ANY rebuild — a float file with DATA overlapping
    // TEXT/HEADER that rebuilt for an unrelated reason had DATA bytes
    // silently replaced. Refuse the rebuild instead (DATA entirely
    // before TEXT, coulter ds2, overlaps nothing and stays legal).
    let data_start = if header.data_start != 0 {
        header.data_start
    } else {
        lookup_usize(&info.pairs, "$BEGINDATA")?.unwrap_or(0)
    };
    let data_end = if header.data_end != 0 {
        header.data_end
    } else {
        lookup_usize(&info.pairs, "$ENDDATA")?.unwrap_or(0)
    };
    if data_start != 0 && data_start < 58 {
        return Err(
            "Refusing to stage: DATA starts inside the 58-byte HEADER, so rebuilding TEXT would overwrite it"
                .to_string(),
        );
    }
    let data_last = if data_end >= data_start && data_end != 0 {
        data_end
    } else {
        data_start
    };
    if data_start != 0 && data_start <= info.text_end_inclusive && data_last >= header.text_start {
        return Err(
            "Refusing to stage: DATA overlaps the TEXT segment, so rebuilding TEXT would overwrite it"
                .to_string(),
        );
    }
    let (mut pairs, mut notes) = normalise_pairs(&info.pairs);
    notes.extend(info.text_normalisations.iter().cloned());
    // Seq 730: add the required offset keywords the file omitted, so
    // the crate opens the staged copy. Appended before the fixpoint so
    // their values shift with TEXT like every other offset keyword.
    let added = missing_required_keywords(info);
    if !added.is_empty() {
        notes.push(format!(
            "Added missing required keyword(s) {}",
            added
                .iter()
                .map(|(k, v)| format!("{k} {v}"))
                .collect::<Vec<_>>()
                .join(", ")
        ));
        pairs.extend(added);
    }
    let old_text_len = info.text_end_inclusive - header.text_start + 1;
    // Fixpoint: offset values depend on the TEXT length delta, which
    // depends on the offset values' digit counts.
    let mut text = {
        let shifted_pairs = shift_pairs(&pairs, info.text_end_inclusive, 0, info.nextdata)?;
        serialise_text(info.delimiter, &shifted_pairs)
    };
    for _ in 0..10 {
        let delta = text.len() as isize - old_text_len as isize;
        let shifted_pairs = shift_pairs(&pairs, info.text_end_inclusive, delta, info.nextdata)?;
        let next = serialise_text(info.delimiter, &shifted_pairs);
        if next == text {
            break;
        }
        text = next;
    }
    let delta = text.len() as isize - old_text_len as isize;
    if delta != 0 && info.nextdata != 0 {
        notes.push(format!(
            "Shifted $NEXTDATA by {delta} bytes (TEXT length changed while staging)"
        ));
    }
    // Splice the new TEXT into a copy of the span; everything before TEXT
    // stays, everything after TEXT shifts by the delta.
    let span_start = info.base;
    let span_end = info.span_end;
    let mut span = bytes
        .get(span_start..span_end)
        .ok_or("Dataset span runs past the end of the file — refusing to stage")?
        .to_vec();
    let text_at = header.text_start;
    let text_to = info.text_end_inclusive + 1;
    span.splice(text_at..text_to, text.iter().copied());
    // BUG-REPORT #123: the splice above must leave at least the 58-byte
    // HEADER intact (guaranteed by the guards above, re-checked here so a
    // future caller can never turn this copy into a panic).
    if span.len() < 58 {
        return Err(
            "Staged dataset is shorter than the 58-byte HEADER after TEXT splice — refusing to stage"
                .to_string(),
        );
    }
    // HEADER: version + 4 spaces + six 8-wide offset fields. Offsets
    // past 99,999,999 cannot be written in 8 characters — the spec's
    // answer is 0, with TEXT carrying the real value.
    let field = |value: usize| -> Result<String, String> {
        if value == 0 || value >= 100_000_000 {
            Ok("       0".to_string())
        } else {
            Ok(format!("{value:8}"))
        }
    };
    let text_end = header
        .text_start
        .checked_add(text.len())
        .and_then(|v| v.checked_sub(1))
        .ok_or("TEXT segment end overflows — refusing to stage")?;
    if text_end >= 100_000_000 {
        return Err("TEXT segment end does not fit the 8-character HEADER field".to_string());
    }
    let mut header_bytes = Vec::with_capacity(58);
    header_bytes.extend_from_slice(header.version.as_bytes());
    while header_bytes.len() < 6 {
        header_bytes.push(b' ');
    }
    header_bytes.extend_from_slice(b"    ");
    for value in [
        header.text_start,
        text_end,
        shifted(header.data_start, info.text_end_inclusive, delta)?,
        shifted(header.data_end, info.text_end_inclusive, delta)?,
        shifted(header.analysis_start, info.text_end_inclusive, delta)?,
        shifted(header.analysis_end, info.text_end_inclusive, delta)?,
    ] {
        header_bytes.extend_from_slice(field(value)?.as_bytes());
    }
    debug_assert_eq!(header_bytes.len(), 58);
    span[..58].copy_from_slice(&header_bytes);
    // The OTHER region runs from byte 58 to whichever segment starts
    // first (TEXT, DATA or ANALYSIS — DATA may precede TEXT): shift the
    // 8-byte numeric fields in it that point past TEXT, leave padding.
    let first_segment = [header.text_start, header.data_start, header.analysis_start]
        .into_iter()
        .filter(|&v| v != 0)
        .min()
        .unwrap_or(header.text_start);
    if first_segment > 58 {
        shift_other_offsets(&mut span[58..first_segment], info.text_end_inclusive, delta)?;
    }
    // Seq 732: mask integer flag bits in the staged copy's DATA, in
    // the integer domain, before the crate's f32 conversion can round
    // them into the value.
    if let Some(plan) = integer_mask_plan(info)? {
        if let Some(note) = mask_integer_data(&mut span, info, &plan, delta)? {
            notes.push(note);
        }
    }
    Ok((span, notes))
}

/// Apply the TEXT length delta to the offset keywords of a dataset's
/// TEXT (and to its `$NEXTDATA`, which is dataset-relative). Refuses
/// staging (BUG-REPORT #123) instead of wrapping an offset that sits near
/// `usize::MAX`.
fn shift_pairs(
    pairs: &[(String, String)],
    text_end: usize,
    delta: isize,
    nextdata: usize,
) -> Result<Vec<(String, String)>, String> {
    let mut out = Vec::with_capacity(pairs.len());
    for (k, v) in pairs {
        // Offset keywords are case-insensitive (Bug #124).
        let key = k.trim().to_ascii_uppercase();
        let new_v = match key.as_str() {
            "$BEGINDATA" | "$ENDDATA" | "$BEGINANALYSIS" | "$ENDANALYSIS" | "$BEGINSTEXT"
            | "$ENDSTEXT" | "$BEGINTEXT" => match v.trim().parse::<usize>() {
                // Unparseable values keep the pre-existing fallback (left
                // alone); a parseable value that overflows when shifted
                // refuses staging instead of wrapping.
                Ok(n) => shifted(n, text_end, delta)?.to_string(),
                Err(_) => v.clone(),
            },
            // $ENDTEXT points at TEXT's own inclusive end, so it moves
            // by the full delta even though it does not point past TEXT.
            "$ENDTEXT" => match v.trim().parse::<usize>() {
                Ok(n) if n == text_end => (n as isize + delta).max(0).to_string(),
                Ok(n) => shifted(n, text_end, delta)?.to_string(),
                Err(_) => v.clone(),
            },
            "$NEXTDATA" => {
                if nextdata == 0 {
                    v.clone()
                } else {
                    (nextdata as isize + delta).max(0).to_string()
                }
            }
            _ => v.clone(),
        };
        out.push((k.clone(), new_v));
    }
    Ok(out)
}

/// Shift the 8-byte numeric fields in a header's OTHER region that point
/// past TEXT; blank fields stay blank, unparseable fields refuse staging
/// rather than guess.
fn shift_other_offsets(region: &mut [u8], text_end: usize, delta: isize) -> Result<(), String> {
    if delta == 0 {
        return Ok(());
    }
    if region.iter().all(|&b| b == b' ') {
        return Ok(()); // Padding, not OTHER pairs.
    }
    let mut i = 0;
    while i + 8 <= region.len() {
        let raw = &region[i..i + 8];
        let text = std::str::from_utf8(raw)
            .map_err(|_| "HEADER OTHER offsets are not ASCII — refusing to stage".to_string())?;
        let trimmed = text.trim();
        if !trimmed.is_empty() {
            let value: usize = trimmed
                .parse()
                .map_err(|_| "HEADER OTHER offset is not a number — refusing to stage".to_string())?;
            let new_value = shifted(value, text_end, delta)?;
            if new_value != value {
                // BUG-REPORT #123: the field is exactly 8 bytes — a
                // shifted value of 100_000_000 or more formats to 9+
                // characters and used to panic in copy_from_slice.
                if new_value >= 100_000_000 {
                    return Err(format!(
                        "HEADER OTHER offset {value} shifts to {new_value}, which does not fit the 8-character field — refusing to stage"
                    ));
                }
                let formatted = format!("{new_value:8}");
                region[i..i + 8].copy_from_slice(formatted.as_bytes());
            }
        }
        i += 8;
    }
    if i < region.len() && region[i..].iter().any(|&b| b != b' ') {
        return Err("HEADER OTHER region is not a whole number of 8-byte fields — refusing to stage".to_string());
    }
    Ok(())
}

/// The staged file: what to open, and what changed to get there.
/// (`Debug` so tests can `expect_err` on `stage_fcs_bytes` results —
/// BUG-REPORT #123 pins.)
#[derive(Debug)]
struct StagedFcs {
    /// The staged bytes — empty when `staged` is false (BUG-REPORT #125):
    /// a clean file is opened in place from its original path, so holding
    /// a full clone of it here doubles the file's memory for nothing.
    bytes: Vec<u8>,
    /// True when `bytes` differ from the original file.
    staged: bool,
    normalisations: Vec<String>,
    version: String,
    has_nextdata: bool,
}

/// Parse + guard + (when needed) stage a file's bytes. A clean `.fcs`
/// file comes back untouched (`staged: false`); anything needing a
/// normalisation — or a non-`.fcs` name — comes back as rebuilt bytes.
/// `dataset` is the 0-based index being imported: the reported version is
/// that dataset's HEADER version, not the file's first — a chained file's
/// datasets can differ (coulter.lmd: ds1 FCS 2.0, ds2 FCS 3.0), and
/// everything else in the summary already comes from the selected dataset.
fn stage_fcs_bytes(original: &[u8], original_path: &Path, dataset: usize) -> Result<StagedFcs, String> {
    if original.len() < 58 {
        return Err(format!(
            "Not an FCS file: only {} bytes, an FCS HEADER alone is 58",
            original.len()
        ));
    }
    let datasets = inspect_chain(original)?;
    let version = datasets
        .get(dataset)
        .map(|d| d.header.version.clone())
        .unwrap_or_else(|| datasets[0].header.version.clone());
    let has_nextdata = datasets.iter().any(|d| d.nextdata != 0);
    let extension_is_fcs = original_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("fcs"))
        .unwrap_or(false);
    let mut normalisations: Vec<String> = Vec::new();
    let mut needs_rebuild = !extension_is_fcs;
    if !extension_is_fcs {
        normalisations.push(
            "Staged under a .fcs name (the file's own extension is not .fcs, which the reader requires)".to_string(),
        );
    }
    for info in &datasets {
        if !info.header.blank_fields.is_empty() {
            needs_rebuild = true;
            for field in &info.header.blank_fields {
                normalisations.push(format!(
                    "Blank HEADER {field} offset treated as 0 (FCS §3.8 allows space-filled unused offsets)"
                ));
            }
        }
        // The rebuild records the TEXT normalisations itself; here only
        // detect whether any exist.
        if !normalise_pairs(&info.pairs).1.is_empty() {
            needs_rebuild = true;
        }
        // Seq 731: lenient TEXT (padding / missing closing delimiter)
        // is rebuilt canonically in the staged copy.
        if !info.text_normalisations.is_empty() {
            needs_rebuild = true;
        }
        // Seq 730: missing required offset keywords are added.
        if !missing_required_keywords(info).is_empty() {
            needs_rebuild = true;
        }
        // Seq 732: 32-bit integer flag bits above the $PnR range are
        // masked in the staged copy. (16-bit-only masking rides along
        // with any other rebuild; it never forces one — see
        // IntegerMaskPlan.)
        if integer_mask_plan(info)?.is_some_and(|plan| plan.precision_risk) {
            needs_rebuild = true;
        }
    }
    if !needs_rebuild {
        return Ok(StagedFcs {
            bytes: Vec::new(),
            staged: false,
            normalisations,
            version,
            has_nextdata,
        });
    }
    let mut staged: Vec<u8> = Vec::with_capacity(original.len() + 64);
    for info in &datasets {
        let (span, notes) = rebuild_dataset(original, info)?;
        normalisations.extend(notes);
        staged.extend_from_slice(&span);
    }
    // Bytes past the last inspected dataset (a headerless chained
    // dataset the walk stopped at) are copied verbatim.
    let covered = datasets.last().map(|d| d.span_end).unwrap_or(0);
    if covered < original.len() {
        staged.extend_from_slice(&original[covered..]);
    }
    Ok(StagedFcs { bytes: staged, staged: true, normalisations, version, has_nextdata })
}

static STAGE_COUNTER: AtomicU64 = AtomicU64::new(0);

/// Write staged bytes to a uniquely-named `.fcs` file in the temp dir.
/// The caller deletes it once the crate has finished with it.
fn write_staged_file(bytes: &[u8], stem: &str) -> Result<PathBuf, String> {
    let n = STAGE_COUNTER.fetch_add(1, Ordering::Relaxed);
    let dir = std::env::temp_dir().join("titer-fcs-stage");
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Cannot create the FCS staging dir {}: {e}", dir.display()))?;
    let path = dir.join(format!("{stem}-{pid}-{n}.fcs", pid = std::process::id()));
    std::fs::write(&path, bytes)
        .map_err(|e| format!("Cannot write the staged FCS file {}: {e}", path.display()))?;
    Ok(path)
}

/// Sanitize a file stem into a sample id: `fcs-<stem>`, non-identifier
/// characters folded to `-`.
fn default_sample_id(path: &Path) -> String {
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("sample");
    let mut id = String::from("fcs-");
    for ch in stem.chars() {
        if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' {
            id.push(ch);
        } else if !id.ends_with('-') {
            id.push('-');
        }
    }
    if id == "fcs-" {
        id.push_str("sample");
    }
    id
}

/// The dataset's $TIMESTEP (seconds per Time tick, seq 715), read from
/// the parsed TEXT pairs so case/space keyword variants count (the
/// crate's keyword map is exact-key). An absent keyword is `None` with
/// no warning; an empty, non-numeric, non-finite or non-positive value
/// is `None` with a warning — Time stays in ticks and the summary says
/// so, rather than scaling by a guessed factor.
fn parse_timestep(pairs: &[(String, String)]) -> (Option<f64>, Option<String>) {
    let Some(raw) = lookup(pairs, "$TIMESTEP") else {
        return (None, None);
    };
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return (
            None,
            Some("$TIMESTEP is empty, so Time was left in raw ticks".to_string()),
        );
    }
    match trimmed.parse::<f64>() {
        Ok(step) if step.is_finite() && step > 0.0 => (Some(step), None),
        _ => (
            None,
            Some(format!(
                "$TIMESTEP {trimmed:?} is not a positive number, so Time was left in raw ticks"
            )),
        ),
    }
}

/// Whether scaling a Time column by `step` would destroy a value: a
/// finite nonzero tick becoming non-finite (overflow past f32) or zero
/// (underflow) once scaled. Non-finite companions and exact zeros pass
/// through untouched and never count (CR on #229).
fn timestep_scaling_destroys(column: &[f32], step: f64) -> bool {
    column.iter().any(|v| {
        v.is_finite()
            && *v != 0.0
            && {
                let scaled = (*v as f64 * step) as f32;
                !scaled.is_finite() || scaled == 0.0
            }
    })
}

/// Seq 709: legacy `$PnE`/`$PnG` linearisation for one decoded column.
/// `$PnE` is "f1,f2" (decades, value at channel 0): f1 > 0 means the
/// stored channels are log-amplified, so linear = f2·10^(f1·x/$PnR).
/// `$PnG` is the amplifier gain: linear = x/gain, with gain 0 spelled
/// for "no gain" on some instruments (the public zero_gain corpus) and
/// 1 the identity. Both may apply (PnE first, then gain — FlowIO's
/// preprocessing order). Returns the note to record, when anything was
/// applied, plus a warning per malformed keyword: a calibration that
/// cannot be real (f2 < 0, negative gain, decades past any legacy amp,
/// a third comma part, …) or whose application would overflow/zero
/// the column is ignored with a warning and the raw column stands,
/// like an unusable $TIMESTEP — never silently applied.
fn linearise_legacy_scaling(
    column: &mut [f32],
    pne: Option<&str>,
    png: Option<&str>,
    range: usize,
) -> (Option<String>, Vec<String>) {
    // Apply `f` only if it keeps every finite event finite and does
    // not zero a column that held nonzero events; otherwise leave the
    // column untouched and report failure.
    fn apply_checked(column: &mut [f32], f: impl Fn(f64) -> f64) -> bool {
        let candidate: Vec<f32> = column.iter().map(|v| f(*v as f64) as f32).collect();
        // Low #198: the zeroing half checks only the candidates paired
        // with finite inputs — a NaN/inf companion is not 0.0 and must
        // not mask a gain that zeroes every usable event.
        let destroys = column
            .iter()
            .zip(&candidate)
            .any(|(v, out)| v.is_finite() && !out.is_finite())
            || (column.iter().any(|v| v.is_finite() && *v != 0.0)
                && column
                    .iter()
                    .zip(&candidate)
                    .all(|(v, out)| !v.is_finite() || *out == 0.0));
        if destroys {
            return false;
        }
        column.copy_from_slice(&candidate);
        true
    }

    let mut notes: Vec<String> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();
    if let Some(pne) = pne {
        let parts: Vec<&str> = pne.split(',').collect();
        let parsed = match parts.as_slice() {
            [f1, f2] => match (f1.trim().parse::<f64>(), f2.trim().parse::<f64>()) {
                (Ok(decades), Ok(log0)) => Some((decades, log0)),
                _ => None,
            },
            _ => None,
        };
        match parsed {
            // f1 = 0 is the digital-linear spelling (0,0); f2 is moot.
            Some((0.0, _)) => {}
            Some((decades, log0))
                if decades.is_finite()
                    && decades > 0.0
                    // Real legacy log amps span ≤ ~10 decades; 32 is a
                    // generous bound that still refuses overflow bait.
                    && decades <= 32.0
                    && log0.is_finite()
                    && log0 >= 0.0
                    && range > 0 =>
            {
                // FACSCalibur-era files spell the log-amp floor as
                // f2 = 0 ("4,0", data1.fcs); FlowIO/FlowKit read that
                // as a floor of 1, not as a zeroing calibration.
                let log0 = if log0 == 0.0 { 1.0 } else { log0 };
                if apply_checked(column, |v| {
                    log0 * 10f64.powf(decades * v / range as f64)
                }) {
                    notes.push(format!(
                        "$PnE {decades},{log0} log-amp linearised over $PnR {range}"
                    ));
                } else {
                    warnings.push(format!(
                        "$PnE {:?} would overflow the column, so the raw column was kept",
                        pne.trim()
                    ));
                }
            }
            _ => warnings.push(if range == 0 {
                format!(
                    "$PnE {:?} cannot linearise without a usable $PnR, so the raw column was kept",
                    pne.trim()
                )
            } else {
                format!(
                    "$PnE {:?} is not a usable log-amp calibration, so the raw column was kept",
                    pne.trim()
                )
            }),
        }
    }
    if let Some(png) = png {
        match png.trim().parse::<f64>() {
            // Gain 0 ("no gain") and 1 (identity) are no-op spellings.
            Ok(gain) if gain == 0.0 || gain == 1.0 => {}
            Ok(gain) if gain.is_finite() && gain > 0.0 => {
                if apply_checked(column, |v| v / gain) {
                    notes.push(format!("$PnG gain {gain} divided out"));
                } else {
                    warnings.push(format!(
                        "$PnG {:?} would overflow the column, so the raw column was kept",
                        png.trim()
                    ));
                }
            }
            _ => warnings.push(format!(
                "$PnG {:?} is not a usable amplifier gain, so the raw column was kept",
                png.trim()
            )),
        }
    }
    (
        if notes.is_empty() { None } else { Some(notes.join("; ")) },
        warnings,
    )
}

/// Open a (possibly staged) FCS file and extract one dataset's columns
/// plus the metadata the import summary carries. `dataset` is the
/// 0-based index into the file's `$NEXTDATA` chain (0 = the first
/// dataset, the default); a chained file's later datasets are opened via
/// the crate's `open_all`, so their parameters, events and spillover all
/// come from the selected dataset, never from the first one.
fn read_fcs_sample(path: &str, dataset: usize) -> Result<ReadFcsSample, String> {
    let original_path = Path::new(path);
    if !original_path.is_file() {
        return Err(format!("No file at “{path}” — check the path and ask again."));
    }
    let original = crate::flow_store::read_file_capped(
        original_path,
        crate::flow_store::MAX_FLOW_FILE_BYTES,
        "FCS",
    )?;
    // $TIMESTEP comes from the selected dataset's own TEXT pairs
    // (seq 715); the chain walk is the same one staging runs.
    let chain = inspect_chain(&original)?;
    let (time_step, timestep_warning) = chain
        .get(dataset)
        .map(|info| parse_timestep(&info.pairs))
        .unwrap_or((None, None));
    let staged = stage_fcs_bytes(&original, original_path, dataset)?;
    let open_path: PathBuf;
    let mut staged_file: Option<PathBuf> = None;
    if staged.staged {
        open_path = write_staged_file(
            &staged.bytes,
            original_path.file_stem().and_then(|s| s.to_str()).unwrap_or("sample"),
        )?;
        staged_file = Some(open_path.clone());
    } else {
        open_path = original_path.to_path_buf();
    }
    let open_str = open_path.to_str().ok_or_else(|| {
        format!("FCS file path “{}” is not valid UTF-8", open_path.display())
    })?;
    // Values the open needs from the staging, cloned out: the crate holds
    // the file mapped while the closure below runs.
    // $PnE/$PnG come from the selected dataset's TEXT pairs, not the
    // crate keyword map: a space-padded $PnE (" 4.0,0.1024", coulter.lmd)
    // does not survive the crate's typed keyword read, so the log-amp
    // linearisation silently never applied (seq 709 corpus check).
    let selected_pairs: Vec<(String, String)> = chain
        .get(dataset)
        .map(|info| info.pairs.clone())
        .unwrap_or_default();
    let staged_version = staged.version.clone();
    let staged_normalisations = staged.normalisations.clone();
    let staged_has_nextdata = staged.has_nextdata;
    // Low #28: the chain walk stops before a headerless chained dataset,
    // but the crate still imports it — remember whether the selected
    // dataset came from the walk so ALL of its metadata (sweep 131
    // Med #6: $PnB/$PnR/$PnS/$PnE/$PnG/$FIL/$CYT, not only $TIMESTEP)
    // can fall back to the decoded dataset below instead of reading
    // as absent.
    let chain_has_dataset = chain.get(dataset).is_some();
    // The crate mmaps the file; drop it before removing a staged copy.
    let read = (|| -> Result<ReadFcsSample, String> {
        // Dataset 0 keeps the cheaper single open; a later dataset needs
        // the chain walk, which also counts the datasets for the
        // out-of-range error below.
        let fcs = if dataset == 0 {
            Fcs::open(open_str).map_err(|e| format!("Cannot open FCS file “{path}”: {e:#}"))?
        } else {
            let all = Fcs::open_all(open_str)
                .map_err(|e| format!("Cannot open FCS file “{path}”: {e:#}"))?;
            let count = all.len();
            all.into_iter().nth(dataset).ok_or_else(|| {
                format!(
                    "FCS file “{path}” has {count} dataset{s} in its $NEXTDATA chain, so dataset {dataset} does not exist — pass a dataset index below {count}",
                    s = if count == 1 { "" } else { "s" }
                )
            })?
        };
        // Low #28 + sweep 131 Med #6 fallback: no chain entry for this
        // dataset (headerless chained dataset) — the decoded dataset's
        // keyword pairs stand in for the chain walk's TEXT pairs for
        // EVERY metadata read below ($TIMESTEP, $PnB/$PnR/$PnS,
        // $PnE/$PnG, $FIL/$CYT), through the same `lookup` rules
        // (case-insensitive, space-padded keys, exact spelling
        // winning), so a `$tImEsTeP` or ` $TIMESTEP ` key converts
        // ticks exactly like a headered dataset's (CR on #229).
        // Sorted by key: the crate's keyword map iterates in hash
        // order, and `lookup`'s last-occurrence rule must not pick a
        // different duplicate spelling run to run.
        let selected_pairs: Vec<(String, String)> = if chain_has_dataset {
            selected_pairs
        } else {
            let mut pairs: Vec<(String, String)> = fcs
                .metadata
                .keywords
                .iter()
                .filter_map(|(k, v)| v.value_str().map(|raw| (k.clone(), raw.into_owned())))
                .collect();
            pairs.sort_by(|a, b| a.0.cmp(&b.0));
            pairs
        };
        let (time_step, timestep_warning) = if chain_has_dataset {
            (time_step, timestep_warning)
        } else if lookup(&selected_pairs, "$TIMESTEP").is_some() {
            parse_timestep(&selected_pairs)
        } else {
            (time_step, timestep_warning)
        };
        let par = *fcs
            .get_number_of_parameters()
            .map_err(|e| format!("Cannot read $PAR from “{path}”: {e:#}"))?;
        let tot = *fcs
            .get_number_of_events()
            .map_err(|e| format!("Cannot read $TOT from “{path}”: {e:#}"))?;
        let names = fcs.get_parameter_names_from_dataframe();
        if names.len() != par {
            return Err(format!(
                "FCS file “{path}” reports $PAR {par} but decodes {} parameter columns",
                names.len()
            ));
        }
        let mut parameters = Vec::with_capacity(par);
        let mut columns: Vec<Vec<f32>> = Vec::with_capacity(par);
        let mut warnings: Vec<String> = Vec::new();
        // CR #300: only the chain walk's original TEXT pairs carry true
        // duplicate counts/order. The headerless fallback above comes
        // from the crate's already-deduplicated keyword map (exact
        // duplicates already collapsed, iteration sorted), so counting
        // it would misreport both occurrences and order.
        if chain_has_dataset {
            warnings.extend(duplicate_keyword_warnings(&selected_pairs));
        }
        let mut legacy_notes: Vec<String> = Vec::new();
        for (i, name) in names.iter().enumerate() {
            let n = i + 1;
            // $PnB/$PnR/$PnS come from the dataset's TEXT pairs via
            // `lookup` (case/space-folded, exact spelling wins), like
            // $PnE/$PnG below — never the crate's exact-key map, which
            // silently zeroes a variant-spelled $PnR (and with it the
            // $PnE linearisation over it) on files it can still open.
            // A present-but-unparseable $PnB/$PnR warns by name instead
            // of reading as a silent zero.
            let bits_key = format!("$P{n}B");
            let bits = match lookup(&selected_pairs, &bits_key) {
                Some(v) => v.trim().parse::<usize>().unwrap_or_else(|_| {
                    warnings.push(format!(
                        "Parameter {name}: TEXT keyword {bits_key} has a non-numeric value {v:?}, so its bit width was left unknown"
                    ));
                    0
                }),
                None => 0,
            };
            let range_key = format!("$P{n}R");
            let range = match lookup(&selected_pairs, &range_key) {
                Some(v) => v.trim().parse::<usize>().unwrap_or_else(|_| {
                    warnings.push(format!(
                        "Parameter {name}: TEXT keyword {range_key} has a non-numeric value {v:?}, so its range was left unknown"
                    ));
                    0
                }),
                None => 0,
            };
            let stain = lookup(&selected_pairs, &format!("$P{n}S"))
                .map(|v| v.trim().to_string())
                .filter(|s| !s.is_empty());
            parameters.push(FcsParameterMeta { name: name.clone(), bits, range, stain });
            let slice = fcs
                .get_parameter_events_slice(name)
                .map_err(|e| format!("Cannot decode parameter {name} from “{path}”: {e:#}"))?;
            if slice.len() != tot {
                warnings.push(format!(
                    "Parameter {name} decoded {} events but $TOT says {tot}",
                    slice.len()
                ));
            }
            let mut column = slice.to_vec();
            // Time is never gain/log scaled: $TIMESTEP below owns its
            // scaling (variable_int_example carries $P26G 78125, which
            // would turn exact tick counts into nonsense).
            if !name.eq_ignore_ascii_case("time") {
                let (note, scaling_warnings) = linearise_legacy_scaling(
                    &mut column,
                    lookup(&selected_pairs, &format!("$P{n}E")),
                    lookup(&selected_pairs, &format!("$P{n}G")),
                    range,
                );
                if let Some(note) = note {
                    legacy_notes.push(format!("Parameter {name}: {note} (seq 709)"));
                }
                for warning in scaling_warnings {
                    warnings.push(format!("Parameter {name}: {warning}"));
                }
            }
            columns.push(column);
        }
        // Seq 715: Time ticks -> seconds. Every parameter named Time
        // (case-insensitive, the FCS convention) scales; non-finite
        // values pass through. The keyword rides the summary so the
        // export can write ticks back.
        let mut normalisations = staged_normalisations.clone();
        if let Some(warning) = &timestep_warning {
            warnings.push(warning.clone());
        }
        if let Some(step) = time_step {
            if step != 1.0 {
                let mut scaled = false;
                for (parameter, column) in parameters.iter().zip(columns.iter_mut()) {
                    if parameter.name.eq_ignore_ascii_case("time") {
                        // CR on #229: a positive finite step can still
                        // overflow a tick to infinity (1e308) or erase
                        // it to zero (1e-308). Such a column keeps its
                        // raw ticks with a warning instead of storing
                        // destroyed values as a successful scaling.
                        if timestep_scaling_destroys(column, step) {
                            warnings.push(format!(
                                "Time was left in raw ticks: scaling by $TIMESTEP {step:e} would overflow or erase its values"
                            ));
                            continue;
                        }
                        for value in column.iter_mut() {
                            if value.is_finite() {
                                *value = (*value as f64 * step) as f32;
                            }
                        }
                        scaled = true;
                    }
                }
                if scaled {
                    normalisations.push(format!(
                        "Scaled Time by $TIMESTEP {step} (ticks to seconds)"
                    ));
                }
            }
        }
        let event_count = columns.first().map(|c| c.len()).unwrap_or(0);
        if event_count != tot {
            warnings.push(format!(
                "Decoded {event_count} events but $TOT says {tot} — the file's event count disagrees with its data"
            ));
        }
        // The whole list comes from the chain walk, for every index: the
        // selected dataset's numbers used to seed index 0, so importing
        // dataset 1 reported dataset 0 with dataset 1's numbers — and
        // dataset 1's numbers twice. A file with no chain keeps the
        // single entry from the import itself.
        let mut datasets = Vec::new();
        if staged_has_nextdata {
            match Fcs::open_all(open_str) {
                Ok(all) => {
                    for (i, ds) in all.iter().enumerate() {
                        let p = ds.get_number_of_parameters().copied().unwrap_or(0);
                        let e = ds.get_number_of_events().copied().unwrap_or(0);
                        datasets.push(FcsDatasetSummary { index: i, parameters: p, events: e });
                    }
                }
                Err(e) => {
                    warnings.push(format!(
                        "The file chains further datasets via $NEXTDATA, but they could not be read: {e:#} — only dataset {dataset} was imported"
                    ));
                    datasets.push(FcsDatasetSummary { index: dataset, parameters: par, events: event_count });
                }
            }
        } else {
            datasets.push(FcsDatasetSummary { index: 0, parameters: par, events: event_count });
        }
        // Spillover is REPORTED, never applied (condition 1: no transforms,
        // and compensation is a later lane's job).
        let spillover = match fcs.get_spillover_matrix() {
            Ok(Some((matrix, channels))) => {
                let (rows, cols) = (matrix.nrows(), matrix.ncols());
                let mut values = Vec::with_capacity(rows);
                for r in 0..rows {
                    let mut row = Vec::with_capacity(cols);
                    for c in 0..cols {
                        row.push(matrix[(r, c)]);
                    }
                    values.push(row);
                }
                Some(FcsSpilloverSummary { fluorochromes: channels, rows, cols, matrix: values })
            }
            Ok(None) => None,
            Err(e) => {
                warnings.push(format!("The file's spillover matrix could not be read: {e:#}"));
                None
            }
        };
        // $FIL/$CYT read from the TEXT pairs like $PnB/$PnR/$PnS above:
        // a variant spelling ($fil) must not silently fall back to the
        // file stem (or drop the instrument) on a file that names both.
        let name = lookup(&selected_pairs, "$FIL")
            .map(|v| v.trim().to_string())
            .filter(|s| !s.is_empty())
            .or_else(|| {
                original_path
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .map(str::to_string)
            })
            .unwrap_or_else(|| "FCS sample".to_string());
        Ok(ReadFcsSample {
            version: staged_version,
            dataset,
            name,
            instrument: lookup(&selected_pairs, "$CYT")
                .map(|v| v.trim().to_string())
                .filter(|s| !s.is_empty()),
            parameters,
            columns,
            event_count,
            datasets,
            spillover,
            time_step,
            normalisations: {
                let mut all = normalisations;
                all.extend(legacy_notes);
                all
            },
            warnings,
        })
    })();
    if let Some(staged_path) = staged_file {
        let _ = std::fs::remove_file(&staged_path);
    }
    read
}

/// Import one FCS file into the event store: parse it (staging +
/// guarding as above), load the selected dataset's columns, and return
/// the summary. `sample_id` / `name` override the derived defaults;
/// `dataset` is the 0-based index into the file's `$NEXTDATA` chain.
#[cfg(test)]
pub fn import_fcs_file(
    path: &str,
    sample_id: Option<String>,
    name: Option<String>,
    dataset: usize,
    store: &FlowStore,
) -> Result<FcsImportSummary, String> {
    let sample = read_fcs_sample(path, dataset)?;
    import_fcs_sample(sample, path, sample_id, name, store)
}

/// Insert an already-parsed sample into the event store and return the
/// import summary. Split out of `import_fcs_file` so the async command
/// can parse on the blocking pool and insert afterwards — the insert
/// itself does no I/O, just a lock + memcpys.
pub(crate) fn import_fcs_sample(
    sample: ReadFcsSample,
    path: &str,
    sample_id: Option<String>,
    name: Option<String>,
    store: &FlowStore,
) -> Result<FcsImportSummary, String> {
    let sample_id = sample_id.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| {
        // Stem-derived ids collide for names differing only in
        // punctuation: "Sample 1.fcs" and "Sample-1.fcs" both map to
        // `fcs-Sample-1`, so the second import failed with "already
        // imported" for a different file. Disambiguate with a counter
        // suffix — but only when the id's current holder is provably a
        // different file. A holder from this same path keeps the plain
        // id, so the store's duplicate guard still refuses a genuine
        // re-import; an evicted holder (path gone with the data) does
        // too. The common case keeps the bare `fcs-<stem>` shape.
        //
        // The comparison is on canonical paths, not raw strings: the
        // same file reached as `./Sample 1.fcs`, through a symlinked
        // directory, or a case variant on case-insensitive APFS is one
        // file — the raw strings differ, so the old `holder == path`
        // judged it "provably a different file" and took `fcs-<stem>-2`,
        // loading duplicate data. When either side fails to
        // canonicalize (an evicted holder's file is gone), the raw
        // strings decide, as before.
        //
        // A chained file's datasets are distinct samples, so a later
        // dataset's default id carries its 1-based dataset number:
        // dataset 0 keeps the bare `fcs-<stem>` and dataset 1 takes
        // `fcs-<stem>-ds2` instead of colliding with it (or with the
        // `-2` counter suffix below).
        let base = if sample.dataset == 0 {
            default_sample_id(Path::new(path))
        } else {
            format!("{}-ds{}", default_sample_id(Path::new(path)), sample.dataset + 1)
        };
        let canonical_path = std::fs::canonicalize(path).ok();
        let mut candidate = base.clone();
        let mut suffix = 2;
        while let Some(holder) = store.loaded_sample_source_path(&candidate) {
            let same_file = match (&canonical_path, std::fs::canonicalize(&holder).ok()) {
                (Some(incoming), Some(stored)) => *incoming == stored,
                _ => holder == path,
            };
            if same_file {
                break;
            }
            candidate = format!("{base}-{suffix}");
            suffix += 1;
        }
        candidate
    });
    let display_name = name.filter(|s| !s.trim().is_empty()).unwrap_or(sample.name.clone());
    let info = store.insert_import(
        &sample_id,
        display_name.clone(),
        path.to_string(),
        sample.dataset,
        sample.parameters.iter().map(|p| p.name.clone()).collect(),
        sample.columns,
    )?;
    Ok(FcsImportSummary {
        sample_id,
        name: display_name,
        source_path: path.to_string(),
        version: sample.version,
        dataset: sample.dataset,
        event_count: sample.event_count,
        parameters: sample.parameters,
        datasets: sample.datasets,
        spillover: sample.spillover,
        instrument: sample.instrument,
        time_step: sample.time_step,
        normalisations: sample.normalisations,
        warnings: sample.warnings,
        store: info,
    })
}

/// Tauri command: import an FCS file into the flow event store. The
/// reader is opt-in (the flow toggle gates the MCP tool and any UI entry);
/// the command itself only runs when something calls it.
///
/// Async with `spawn_blocking` (BUG-REPORT #125): the `fs::read` +
/// staging + Polars parse run on the blocking pool, never the main
/// thread — a sync read of a file under a TCC-protected folder can block
/// in `open()` on the consent prompt and wedge the whole app (see
/// `read_text` in `main.rs`, seq 248). The store insert afterwards does
/// no I/O.
#[tauri::command]
pub async fn flow_import_fcs(
    state: tauri::State<'_, FlowStore>,
    path: String,
    sample_id: Option<String>,
    name: Option<String>,
    dataset: Option<usize>,
) -> Result<FcsImportSummary, String> {
    let read_path = path.clone();
    let dataset = dataset.unwrap_or(0);
    let sample = tokio::task::spawn_blocking(move || read_fcs_sample(&read_path, dataset))
        .await
        .map_err(|e| e.to_string())??;
    import_fcs_sample(sample, &path, sample_id, name, &state)
}

#[cfg(test)]
mod tests {
    use super::*;
    use flow_fcs::Fcs;

    fn fixture(name: &str) -> String {
        format!(
            "{}/../tests/testdata/fcs/{}",
            env!("CARGO_MANIFEST_DIR"),
            name
        )
    }

    fn corpus(name: &str) -> Option<String> {
        // The shared public corpus lives outside the repo; try the usual
        // homes (this container's exec shells run as root, whose $HOME is
        // not the workspace owner's).
        let mut candidates: Vec<PathBuf> = Vec::new();
        if let Ok(home) = std::env::var("HOME") {
            candidates.push(PathBuf::from(home));
        }
        candidates.push(PathBuf::from("/home/hatch"));
        for home in candidates {
            let path = home.join("workspace").join(".helix-flowjo").join("corpus").join(name);
            if path.is_file() {
                return Some(path.to_string_lossy().into_owned());
            }
        }
        None
    }

    #[test]
    fn duplicate_keywords_named_last_kept() {
        // Same spelling repeated (modulo surrounding space): one
        // warning per key, in first-seen order, naming no raw value
        // (CR #300 Minor: warnings reach the tool-facing summary).
        let pairs: Vec<(String, String)> = [
            ("$P1N", "CD4"),
            ("$PAR", "2"),
            (" $P1N ", "EVIL"),
            ("$P1N", "FINAL"),
            ("$p1n", "variant"),
        ]
        .iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();
        let warnings = duplicate_keyword_warnings(&pairs);
        assert_eq!(
            warnings,
            vec![
                "TEXT keyword \"$P1N\" appears 3 times in this dataset — some values were shadowed."
            ],
            "exact-spelling repeats named once; case variant not counted: {warnings:?}"
        );
        // No repeats: silent. Empty input: silent.
        assert!(duplicate_keyword_warnings(&[("$PAR".into(), "2".into())]).is_empty());
        assert!(duplicate_keyword_warnings(&[]).is_empty());
    }

    #[test]
    fn duplicate_keyword_warnings_cr300_no_raw_value() {
        // CR #300 pins: (1) no raw keyword value in the warning (the
        // Minor: warnings are forwarded into the MCP-facing summary);
        // (2) the padded-variant case names no wrong retained value —
        // lookup's exact tier keeps $P1R=100, not the padded 200, and
        // the count-only message cannot misreport either; (3) many
        // distinct keys stay first-seen ordered (hash-index path).
        let pairs: Vec<(String, String)> = [
            ("CUSTOM", "SECRET1"),
            ("$P1R", "100"),
            (" $P1R ", "200"),
            ("CUSTOM", "SECRET2"),
        ]
        .iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();
        let warnings = duplicate_keyword_warnings(&pairs);
        assert_eq!(
            warnings,
            vec![
                "TEXT keyword \"CUSTOM\" appears 2 times in this dataset — some values were shadowed.",
                "TEXT keyword \"$P1R\" appears 2 times in this dataset — some values were shadowed.",
            ],
            "count-only warnings in first-seen order: {warnings:?}"
        );
        for w in &warnings {
            for raw in ["SECRET1", "SECRET2", "100", "200"] {
                assert!(!w.contains(raw), "warning must not embed raw value {raw:?}: {w}");
            }
        }
        let mut many: Vec<(String, String)> =
            (0..200).map(|i| (format!("K{i}"), "v".to_string())).collect();
        many.push(("K0".to_string(), "again".to_string()));
        many.push(("K199".to_string(), "again".to_string()));
        let many_warnings = duplicate_keyword_warnings(&many);
        assert_eq!(
            many_warnings,
            vec![
                "TEXT keyword \"K0\" appears 2 times in this dataset — some values were shadowed.",
                "TEXT keyword \"K199\" appears 2 times in this dataset — some values were shadowed.",
            ],
            "distinct-key order preserved: {many_warnings:?}"
        );
    }

    #[test]
    fn seq709_pne_png_linearisation() {
        // data1.fcs (FACSCalibur, public): FL1-H $PnE 4,0 $PnR 1024
        // (f2 spelled 0, read as a floor of 1) —
        // channel 252 -> 10^(4*252/1024) = 9.6466 (FlowKit median);
        // FSC-H $PnG 3.67 — 258 -> 70.2997. PnG 0/1 and PnE 0,0 are
        // no-ops (zero_gain corpus spells gain 0).
        let mut col = vec![252.0f32, 768.0, 0.0];
        let (note, warnings) =
            linearise_legacy_scaling(&mut col, Some("4.0,1.0"), Some("1.0"), 1024);
        assert!(note.is_some(), "PnE must record a note");
        assert!(warnings.is_empty(), "valid scaling must not warn: {warnings:?}");
        assert!((col[0] as f64 - 10f64.powf(4.0 * 252.0 / 1024.0)).abs() < 1e-5, "{}", col[0]);
        assert!((col[1] - 1000.0).abs() < 1e-3, "768 channels = 3 decades: {}", col[1]);
        assert_eq!(col[2], 1.0, "channel 0 is f2");
        // The FACSCalibur spelling "4,0" is the same calibration with
        // the floor written as 0: linearised with a floor of 1 and
        // recorded, never refused as malformed (data1.fcs corpus).
        let mut col = vec![252.0f32, 0.0];
        let (note, warnings) =
            linearise_legacy_scaling(&mut col, Some("4,0"), None, 1024);
        assert!(note.is_some(), "PnE 4,0 must record a note");
        assert!(warnings.is_empty(), "PnE 4,0 must not warn: {warnings:?}");
        assert!((col[0] as f64 - 10f64.powf(4.0 * 252.0 / 1024.0)).abs() < 1e-5, "{}", col[0]);
        assert_eq!(col[1], 1.0, "channel 0 is the floor of 1");
        let mut col = vec![258.0f32];
        assert!(linearise_legacy_scaling(&mut col, Some("0.0,0.0"), Some("3.67"), 1024).0.is_some());
        assert!((col[0] as f64 - 258.0 / 3.67).abs() < 1e-5, "{}", col[0]);
        let mut col = vec![42.0f32];
        let (note, warnings) = linearise_legacy_scaling(&mut col, Some("0,0"), Some("0"), 262144);
        assert!(note.is_none() && warnings.is_empty(), "no-op spellings stay silent");
        assert_eq!(col[0], 42.0, "PnG 0 is no gain, column untouched");
        let mut col = vec![42.0f32];
        assert!(linearise_legacy_scaling(&mut col, None, None, 0).0.is_none());
        assert_eq!(col[0], 42.0);
        // Sweep 127: malformed calibrations are ignored with a warning,
        // never applied — f2 < 0 sign-flips the column, a
        // negative gain flips every sign, huge decades / f2 / a
        // subnormal gain overflow it to inf, a third comma part is
        // not the documented "f1,f2" shape.
        for (pne, png) in [
            (Some("4,-1"), None),
            (Some("-4,1"), None),
            (Some("1e308,1"), None),
            (Some("33,1"), None),
            (Some("4,1e308"), None),
            (Some("4,1,999"), None),
            (Some("4"), None),
            (None, Some("-3.67")),
            (None, Some("1e-320")),
            (None, Some("not-a-gain")),
        ] {
            let mut col = vec![42.0f32, 252.0];
            let (note, warnings) = linearise_legacy_scaling(&mut col, pne, png, 1024);
            assert_eq!(col, vec![42.0, 252.0], "malformed {pne:?}/{png:?} must not apply");
            assert!(note.is_none(), "malformed {pne:?}/{png:?} records no normalisation");
            assert_eq!(warnings.len(), 1, "malformed {pne:?}/{png:?} must warn: {warnings:?}");
        }
        // Low #198: an absurd gain that zeroes the finite events must be
        // refused even when a NaN/inf companion would have masked the
        // old all-zero check; the raw column (companion included) stands.
        for companion in [f32::NAN, f32::INFINITY, f32::NEG_INFINITY] {
            let mut col = vec![42.0f32, companion];
            let (note, warnings) =
                linearise_legacy_scaling(&mut col, None, Some("1e308"), 1024);
            assert!(note.is_none(), "zeroing gain must not apply beside {companion}");
            assert_eq!(warnings.len(), 1, "zeroing gain must warn beside {companion}: {warnings:?}");
            assert_eq!(col[0], 42.0, "raw column kept beside {companion}");
            assert!(col[1].is_nan() == companion.is_nan() && col[1].is_infinite() == companion.is_infinite());
        }
        // CR on #229: headerless-fallback keyword matching follows the
        // chain walk's lookup rules — mixed case and space padding
        // resolve, and an exact spelling still wins over a variant.
        let pairs: Vec<(String, String)> = vec![
            (" $tImEsTeP ".to_string(), "0.001".to_string()),
            ("$TOT".to_string(), "1".to_string()),
        ];
        assert_eq!(parse_timestep(&pairs), (Some(0.001), None));
        let pairs: Vec<(String, String)> = vec![
            ("$timestep".to_string(), "0.5".to_string()),
            ("$TIMESTEP".to_string(), "0.25".to_string()),
        ];
        assert_eq!(parse_timestep(&pairs), (Some(0.25), None));
        // CR on #229: absurd steps that overflow or erase ticks are
        // unsafe; ordinary steps, zeros and non-finite companions are not.
        assert!(timestep_scaling_destroys(&[42.0], 1e308));
        assert!(timestep_scaling_destroys(&[42.0], 1e-308));
        assert!(!timestep_scaling_destroys(&[42.0, 0.0, f32::NAN], 0.001));
        assert!(!timestep_scaling_destroys(&[0.0, f32::INFINITY], 1e308));
        // A malformed PnE does not block a valid PnG (and vice versa).
        let mut col = vec![258.0f32];
        let (note, warnings) = linearise_legacy_scaling(&mut col, Some("4,-1"), Some("3.67"), 1024);
        assert!(note.is_some() && warnings.len() == 1, "{note:?} {warnings:?}");
        assert!((col[0] as f64 - 258.0 / 3.67).abs() < 1e-5, "{}", col[0]);
    }

    #[test]
    fn flow_fcs_smoke_opens_real_fcs_file() {
        // Gating-ML compliance fixture: FCS 3.0, big-endian int16,
        // 6 params, 10 events. Expected values re-derived in Python
        // from the fixture bytes (re-derived in tests/checks.ts, flow-f0).
        let fcs = Fcs::open(&fixture("int-10_events_6_parameters.fcs"))
            .expect("flow-fcs must open the smoke fixture");
        assert_eq!(*fcs.get_number_of_parameters().expect("$PAR"), 6);
        assert_eq!(*fcs.get_number_of_events().expect("$TOT"), 10);
        assert_eq!(
            fcs.get_parameter_names_from_dataframe(),
            vec!["AS", "BS", "CS", "DS", "ES", "FS"]
                .into_iter()
                .map(str::to_string)
                .collect::<Vec<_>>()
        );
        // First event, decoded big-endian int16: 10, 20, 30, 40, 50, 60.
        let first = fcs
            .get_parameter_events_slice("AS")
            .expect("AS column must decode");
        assert_eq!(first.len(), 10);
        assert_eq!(first[0], 10.0);
        let last = fcs
            .get_parameter_events_slice("FS")
            .expect("FS column must decode");
        assert_eq!(last[0], 60.0);
    }

    #[test]
    fn flow_fcs_smoke_minimal_file_and_spillover_fixture() {
        let tiny = Fcs::open(&fixture("int-gating_test_file.fcs"))
            .expect("flow-fcs must open the 1-event fixture");
        assert_eq!(*tiny.get_number_of_parameters().expect("$PAR"), 2);
        assert_eq!(*tiny.get_number_of_events().expect("$TOT"), 1);
        assert_eq!(
            tiny.get_parameter_names_from_dataframe(),
            vec!["FS", "SS"]
                .into_iter()
                .map(str::to_string)
                .collect::<Vec<_>>()
        );
        let fs = tiny
            .get_parameter_events_slice("FS")
            .expect("FS column must decode");
        assert_eq!(fs, &[100.0]);

        // Hand-built FCS 3.1 fixture: float32 LE, 3 params, 4 events,
        // $SPILLOVER 3x3. Pins the compensation entry point too.
        let spill = Fcs::open(&fixture("synth-spill.fcs"))
            .expect("flow-fcs must open the spillover fixture");
        assert_eq!(*spill.get_number_of_parameters().expect("$PAR"), 3);
        assert_eq!(*spill.get_number_of_events().expect("$TOT"), 4);
        let (matrix, channels) = spill
            .get_spillover_matrix()
            .expect("spillover must parse")
            .expect("spillover must be present");
        assert_eq!((matrix.nrows(), matrix.ncols()), (3, 3));
        assert_eq!(
            channels,
            vec!["FL1-A", "FL2-A", "FL3-A"]
                .into_iter()
                .map(str::to_string)
                .collect::<Vec<_>>()
        );
        let compensated = spill
            .apply_file_compensation()
            .expect("file compensation must apply");
        assert_eq!((compensated.height(), compensated.width()), (4, 3));
    }

    // ── F1c (seq 443): the reader, end to end ───────────────────────────

    #[test]
    fn f1c_real_file_loads_into_the_store() {
        let store = FlowStore::with_budget(1024 * 1024);
        let summary = import_fcs_file(&fixture("int-10_events_6_parameters.fcs"), None, None, 0, &store)
            .expect("the smoke fixture must import");
        assert_eq!(summary.event_count, 10);
        assert_eq!(summary.version, "FCS3.0");
        assert_eq!(
            summary.parameters.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(),
            vec!["AS", "BS", "CS", "DS", "ES", "FS"]
        );
        assert_eq!(summary.parameters[0].bits, 16);
        assert_eq!(summary.datasets.len(), 1);
        assert!(summary.spillover.is_none(), "no spillover in this fixture");
        assert_eq!(summary.store.event_count, 10);
        assert_eq!(summary.store.parameter_count, 6);
        assert_eq!(summary.store.bytes, 10 * 6 * 4);
        assert_eq!(summary.sample_id, "fcs-int-10_events_6_parameters");
        // The decoded columns match the independent Python decode of the
        // same fixture bytes (first event 10, 20, 30, 40, 50, 60; DATA is
        // interleaved per event, so the AS column strides by 6).
        let sample = read_fcs_sample(&fixture("int-10_events_6_parameters.fcs"), 0)
            .expect("the smoke fixture must read");
        assert_eq!(
            sample.columns[0],
            vec![10.0, 70.0, 130.0, 190.0, 250.0, 310.0, 370.0, 430.0, 490.0, 550.0]
        );
        assert_eq!(sample.columns[5][0], 60.0);
    }

    #[test]
    fn fcs_import_refuses_an_id_already_loaded_in_the_shared_store() {
        let store = FlowStore::with_budget(1024 * 1024);
        let id = "same-sample";
        let path = fixture("int-10_events_6_parameters.fcs");
        import_fcs_file(&path, Some(id.into()), Some("First".into()), 0, &store)
            .expect("first import succeeds");
        let duplicate = import_fcs_file(&path, Some(id.into()), Some("Second".into()), 0, &store);
        assert!(duplicate.unwrap_err().contains("already loaded"));
    }

    #[test]
    fn fcs_import_derived_ids_disambiguate_stems_differing_only_in_punctuation() {
        // "Sample 1.fcs" and "Sample-1.fcs" both sanitize to
        // `fcs-Sample-1`: the second import used to fail with "already
        // imported" for a different file. Same fixture bytes under two
        // names are two different files — the second takes a counter
        // suffix — while re-importing the same file still refuses.
        let dir = std::env::temp_dir().join(format!("titer-fcs-id-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("scratch dir");
        let fixture_path = fixture("int-10_events_6_parameters.fcs");
        let first = dir.join("Sample 1.fcs");
        let second = dir.join("Sample-1.fcs");
        std::fs::copy(&fixture_path, &first).expect("first copy");
        std::fs::copy(&fixture_path, &second).expect("second copy");
        let store = FlowStore::with_budget(1024 * 1024);
        let one = import_fcs_file(&first.to_string_lossy(), None, None, 0, &store).expect("first import succeeds");
        assert_eq!(one.sample_id, "fcs-Sample-1");
        let two = import_fcs_file(&second.to_string_lossy(), None, None, 0, &store).expect("second import succeeds");
        assert_eq!(two.sample_id, "fcs-Sample-1-2");
        assert_ne!(one.sample_id, two.sample_id, "distinct files must never share an id");
        let again = import_fcs_file(&first.to_string_lossy(), None, None, 0, &store);
        assert!(again.unwrap_err().contains("already loaded"), "the same file is still refused on re-import");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn fcs_import_id_reloads_same_file_after_eviction_but_not_a_different_one() {
        // FCS Lane C (save/reopen): eviction drops the events while the
        // saved sample/gates/graphs still name the ID, so re-importing
        // the SAME file under that ID is the reload and must land.
        // A different file under the reserved ID would silently
        // repoint those sheets at other data and stays refused.
        let store = FlowStore::with_budget(240);
        let path = fixture("int-10_events_6_parameters.fcs");
        for id in ["first", "second"] {
            import_fcs_file(&path, Some(id.into()), None, 0, &store)
                .expect("distinct IDs can be imported");
        }
        // "first" was evicted by "second" (240-byte budget, 240 B each).
        let reloaded = import_fcs_file(&path, Some("first".into()), None, 0, &store)
            .expect("same file reloads under its evicted ID");
        assert_eq!(reloaded.sample_id, "first");
        assert_eq!(reloaded.event_count, 10);
        // Still loaded: a second reload refuses as already loaded.
        let duplicate = import_fcs_file(&path, Some("first".into()), None, 0, &store);
        assert!(duplicate.unwrap_err().contains("already loaded"));
        // A different file under an evicted reserved ID refuses.
        let other = fixture("synth-spill.fcs");
        let hijack = import_fcs_file(&other, Some("second".into()), None, 0, &store);
        assert!(
            hijack.unwrap_err().contains("already imported"),
            "a different file must not take a reserved ID"
        );
    }

    #[test]
    fn f1c_sample_id_override_is_honored() {
        // BUG-REPORT #116 (Plane seq 593, 2.0.10): flow_import_fcs
        // silently dropped the sample_id override — the TS client sent
        // `sample_id`, Tauri expected `sampleId`, so the Option arrived as
        // None and the id fell back to the derived default. Once the key
        // arrives, the import itself must honor an explicit override (and
        // a blank one must still fall back to the derived default).
        let store = FlowStore::with_budget(1024 * 1024);
        let summary = import_fcs_file(
            &fixture("int-10_events_6_parameters.fcs"),
            Some("my-custom-sample".to_string()),
            Some("My Sample".to_string()),
            0,
            &store,
        )
        .expect("the smoke fixture must import with an override");
        assert_eq!(summary.sample_id, "my-custom-sample");
        assert_eq!(summary.name, "My Sample");
        assert_eq!(summary.store.sample_id, "my-custom-sample");
        assert_eq!(summary.store.event_count, 10);

        let blank = FlowStore::with_budget(1024 * 1024);
        let fallback = import_fcs_file(
            &fixture("int-10_events_6_parameters.fcs"),
            Some("   ".to_string()),
            None,
            0,
            &blank,
        )
        .expect("the smoke fixture must import with a blank override");
        assert_eq!(fallback.sample_id, "fcs-int-10_events_6_parameters");
    }

    #[test]
    fn f1c_offset_discrepancy_is_refused_not_misread() {
        // Condition 6: HEADER DATA start 5555 vs TEXT $BEGINDATA 6081.
        // The crate alone opens this file and returns garbage (first event
        // 12332 instead of 49135); the reader must refuse it outright.
        let err = read_fcs_sample(&fixture("f1c-offset-discrepancy.fcs"), 0)
            .expect_err("the offset-discrepancy fixture must be refused");
        assert!(err.contains("disagrees"), "refusal must name the disagreement: {err}");
        assert!(err.contains("5555") && err.contains("6081"), "refusal must name both offsets: {err}");
    }

    #[test]
    fn f1c_short_byteord_is_normalised() {
        // Condition 5: $BYTEORD "2,1" (short big-endian form) opens and
        // decodes exactly like the full "4,3,2,1" original.
        let sample = read_fcs_sample(&fixture("f1c-short-byteord.fcs"), 0)
            .expect("short $BYTEORD must be normalised, not rejected");
        assert_eq!(sample.event_count, 10);
        assert_eq!(sample.columns[0][0], 10.0);
        assert_eq!(sample.columns[5][0], 60.0);
        assert!(
            sample.normalisations.iter().any(|n| n.contains("$BYTEORD")),
            "the normalisation must be recorded: {:?}",
            sample.normalisations
        );
    }

    #[test]
    fn bug134_exclusive_text_end_equal_data_start_preserves_data() {
        // BUG-REPORT #134 (Plane seq 620, 2.0.14): synthetic FCS 3.1
        // fixture whose HEADER TEXT end is EXCLUSIVE and equals DATA
        // start (text 58..257 inclusive, exclusive end 258, DATA
        // 258..273). The short $BYTEORD "1,2" forces staging, i.e. the
        // rebuild path. Pre-fix, rebuild_dataset splices
        // text_at..text_end + 1 and deletes DATA byte 0 while shifted()
        // leaves data_start unshifted, so every event misdecodes.
        // FS = [100, 200, 300, 400], SS = [1000, 2000, 3000, 4000],
        // int16 LE, interleaved per event.
        let sample = read_fcs_sample(&fixture("bug134-exclusive-text-end.fcs"), 0)
            .expect("exclusive text_end == data_start must stage and open");
        assert_eq!(sample.version, "FCS3.1");
        assert_eq!(sample.event_count, 4);
        assert_eq!(sample.columns[0], vec![100.0, 200.0, 300.0, 400.0]);
        assert_eq!(sample.columns[1], vec![1000.0, 2000.0, 3000.0, 4000.0]);
        assert!(
            sample.normalisations.iter().any(|n| n.contains("$BYTEORD")),
            "the file must have been staged (short $BYTEORD): {:?}",
            sample.normalisations
        );
    }

    #[test]
    fn f1c_blank_analysis_offsets_are_normalised() {
        // Blank (space-filled) HEADER ANALYSIS offsets: FCS §3.8 allows
        // them; the crate's header parser fails on them.
        let sample = read_fcs_sample(&fixture("f1c-blank-analysis.fcs"), 0)
            .expect("blank ANALYSIS offsets must be treated as 0");
        assert_eq!(sample.event_count, 10);
        assert_eq!(sample.columns[0][0], 10.0);
        assert!(
            sample.normalisations.iter().any(|n| n.contains("ANALYSIS")),
            "the normalisation must be recorded: {:?}",
            sample.normalisations
        );
    }

    #[test]
    fn f1c_bare_spill_is_normalised_to_spill() {
        // A bare legacy SPILL keyword (no `$`) must be found as spillover.
        let sample = read_fcs_sample(&fixture("f1c-bare-spill.fcs"), 0)
            .expect("bare SPILL must be normalised to $SPILL");
        let spill = sample.spillover.expect("spillover must be reported");
        assert_eq!((spill.rows, spill.cols), (3, 3));
        assert_eq!(spill.fluorochromes, vec!["FL1-A", "FL2-A", "FL3-A"]);
        assert_eq!(spill.matrix[0][0], 1.0);
        assert_eq!(spill.matrix[0][1], 0.05);
        assert!(
            sample.normalisations.iter().any(|n| n.contains("SPILL")),
            "the normalisation must be recorded: {:?}",
            sample.normalisations
        );
    }

    #[test]
    fn f1c_comp_spelling_is_found() {
        // The $COMP spelling (no public file found; synthetic fixture).
        let sample = read_fcs_sample(&fixture("f1c-comp.fcs"), 0).expect("$COMP file must open");
        let spill = sample.spillover.expect("$COMP spillover must be reported");
        assert_eq!((spill.rows, spill.cols), (3, 3));
        assert_eq!(spill.matrix[0][1], 0.05);
    }

    #[test]
    fn f1c_fcs32_version_opens() {
        // No real public FCS 3.2 file was found; this synthetic file pins
        // the 3.2 version string + decode path.
        let sample =
            read_fcs_sample(&fixture("f1c-f32-3.2.fcs"), 0).expect("FCS 3.2 file must open");
        assert_eq!(sample.version, "FCS3.2");
        assert_eq!(sample.event_count, 4);
        assert_eq!(sample.columns[0], vec![10.0, 20.0, 30.0, 40.0]);
        assert_eq!(sample.columns[1], vec![20.0, 40.0, 60.0, 80.0]);
    }

    #[test]
    fn f1c_multi_dataset_reports_two_datasets() {
        // $NEXTDATA chain: ds1 (3 params, 4 events) + ds2 (2 params, 3
        // events). The import loads the first dataset; both are reported.
        let sample = read_fcs_sample(&fixture("f1c-multi-dataset.fcs"), 0)
            .expect("multi-dataset file must open");
        assert_eq!(sample.event_count, 4);
        assert_eq!(sample.columns[0], vec![100.0, 200.0, 300.0, 400.0]);
        assert_eq!(sample.datasets.len(), 2);
        assert_eq!(sample.datasets[0], FcsDatasetSummary { index: 0, parameters: 3, events: 4 });
        assert_eq!(sample.datasets[1], FcsDatasetSummary { index: 1, parameters: 2, events: 3 });
    }

    #[test]
    fn f1c_multi_dataset_second_dataset_imports() {
        // Seq 426 slice 1: a chained file's later datasets are importable,
        // not just reported. Dataset 1 is 2 params (FSC-A/SSC-A), 3
        // events (7,9), (14,18), (21,27) — decoded independently from
        // the fixture bytes (see the flow-f1c-ds pin in tests/checks.ts).
        // Its columns, spillover and name all come from dataset 1, and
        // its default id carries the 1-based dataset number so it never
        // collides with dataset 0's bare `fcs-<stem>` id.
        let path = fixture("f1c-multi-dataset.fcs");
        let sample = read_fcs_sample(&path, 1).expect("dataset 1 must read");
        assert_eq!(sample.dataset, 1);
        assert_eq!(sample.event_count, 3);
        assert_eq!(
            sample.parameters.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(),
            vec!["FSC-A", "SSC-A"]
        );
        assert_eq!(sample.columns[0], vec![7.0, 14.0, 21.0]);
        assert_eq!(sample.columns[1], vec![9.0, 18.0, 27.0]);
        assert_eq!(sample.datasets.len(), 2);
        // The summary lists every dataset from the chain walk — dataset
        // 0 with its own numbers, not the selected dataset's.
        assert_eq!(sample.datasets[0], FcsDatasetSummary { index: 0, parameters: 3, events: 4 });
        assert_eq!(sample.datasets[1], FcsDatasetSummary { index: 1, parameters: 2, events: 3 });
        let store = FlowStore::with_budget(1024 * 1024);
        let summary = import_fcs_file(&path, None, None, 1, &store).expect("dataset 1 must import");
        assert_eq!(summary.dataset, 1);
        assert_eq!(summary.event_count, 3);
        assert_eq!(summary.sample_id, "fcs-f1c-multi-dataset-ds2");
        assert_eq!(summary.store.event_count, 3);
        assert_eq!(summary.store.parameter_count, 2);
        // Dataset 0 of the same file still imports under the bare id.
        let first = import_fcs_file(&path, None, None, 0, &store).expect("dataset 0 must import");
        assert_eq!(first.dataset, 0);
        assert_eq!(first.sample_id, "fcs-f1c-multi-dataset");
        assert_eq!(first.event_count, 4);
    }

    #[test]
    fn f1c_multi_dataset_index_out_of_range_is_a_clear_error() {
        // A dataset index past the end of the chain is refused naming
        // both the count and the requested index — never a panic, never
        // a silent fallback to dataset 0.
        let err = read_fcs_sample(&fixture("f1c-multi-dataset.fcs"), 2)
            .expect_err("dataset 2 of a 2-dataset file must be refused");
        assert!(err.contains("2 datasets"), "refusal must name the dataset count: {err}");
        assert!(err.contains("dataset 2"), "refusal must name the requested index: {err}");
        let single = read_fcs_sample(&fixture("f1c-f32-3.2.fcs"), 1)
            .expect_err("dataset 1 of a single-dataset file must be refused");
        assert!(single.contains("1 dataset"), "refusal must name the dataset count: {single}");
        assert!(single.contains("dataset 1"), "refusal must name the requested index: {single}");
    }

    #[test]
    fn f1c_unsupported_types_are_refused_clearly() {
        // Condition 3: 24-bit int and ASCII data get a clear "unsupported"
        // error naming the keyword — never a crash, never a misread.
        let err24 = read_fcs_sample(&fixture("f1c-i24.fcs"), 0)
            .expect_err("24-bit int data must be refused");
        assert!(err24.contains("unsupported"), "24-bit refusal must say unsupported: {err24}");
        assert!(err24.contains("$P1B") || err24.contains("$PnB"), "24-bit refusal must name $PnB: {err24}");
        let err_ascii = read_fcs_sample(&fixture("f1c-ascii.fcs"), 0)
            .expect_err("ASCII data must be refused");
        assert!(err_ascii.contains("unsupported"), "ASCII refusal must say unsupported: {err_ascii}");
        assert!(err_ascii.contains("$DATATYPE"), "ASCII refusal must name $DATATYPE: {err_ascii}");
    }

    #[test]
    fn f1c_non_fcs_extension_is_staged() {
        // Condition 2: the crate's `.fcs` extension gate — a real FCS
        // file under a `.LMD` name must still open, via staging.
        let dir = std::env::temp_dir().join(format!(
            "titer-f1c-ext-{}-{}",
            std::process::id(),
            STAGE_COUNTER.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir_all(&dir).expect("stage dir");
        let staged = dir.join("sample.LMD");
        std::fs::copy(fixture("int-10_events_6_parameters.fcs"), &staged).expect("copy fixture");
        let sample = read_fcs_sample(staged.to_str().unwrap(), 0).expect(".LMD file must open via staging");
        assert_eq!(sample.event_count, 10);
        assert_eq!(sample.columns[0][0], 10.0);
        assert!(
            sample.normalisations.iter().any(|n| n.contains(".fcs")),
            "the staging must be recorded: {:?}",
            sample.normalisations
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn f1c_missing_file_is_a_clear_error() {
        let err = read_fcs_sample("/tmp/titer-f1c-no-such-file.fcs", 0)
            .expect_err("a missing file must fail");
        assert!(err.contains("No file at"), "missing file must say so: {err}");
    }

    // ── BUG-REPORT #123: staging panics on crafted offsets ──────────────
    //
    // Synthetic malformed fixtures built in memory (never a real user's
    // FCS file). Each case panicked on the old code and must now fail
    // with a clear refusal error instead.

    /// Build a minimal synthetic FCS file: 58-byte HEADER, an optional
    /// gap (the OTHER region) between HEADER and TEXT, TEXT serialised
    /// from `pairs`, then `data` bytes. `$BEGINDATA`/`$ENDDATA` are
    /// filled in from the computed layout unless already present in
    /// `pairs` (an explicit value wins, so crafted offsets can be
    /// injected). `header_data` overrides the HEADER DATA fields
    /// (`None` = the computed, consistent values).
    fn synth_fcs(
        pairs: Vec<(String, String)>,
        gap: &[u8],
        data: &[u8],
        header_data: Option<(usize, usize)>,
    ) -> Vec<u8> {
        let text_start = 58 + gap.len();
        let mut data_start = text_start + 2;
        let mut data_end = data_start;
        let mut text = Vec::new();
        for _ in 0..10 {
            let mut full: Vec<(String, String)> = pairs.clone();
            if !full.iter().any(|(k, _)| k == "$BEGINDATA") {
                full.push(("$BEGINDATA".to_string(), data_start.to_string()));
            }
            if !full.iter().any(|(k, _)| k == "$ENDDATA") {
                full.push(("$ENDDATA".to_string(), data_end.to_string()));
            }
            text = serialise_text(b'/', &full);
            let new_start = text_start + text.len();
            let new_end = new_start + data.len().saturating_sub(1);
            if new_start == data_start && new_end == data_end {
                break;
            }
            data_start = new_start;
            data_end = new_end;
        }
        let text_end = text_start + text.len() - 1;
        let (hds, hde) = header_data.unwrap_or((data_start, data_end));
        let mut out = Vec::new();
        out.extend_from_slice(b"FCS3.0    ");
        for v in [text_start, text_end, hds, hde, 0, 0] {
            out.extend_from_slice(format!("{v:8}").as_bytes());
        }
        out.extend_from_slice(gap);
        out.extend_from_slice(&text);
        out.extend_from_slice(data);
        out
    }

    fn bug123_pairs() -> Vec<(String, String)> {
        vec![
            ("$DATATYPE".to_string(), "I".to_string()),
            ("$PAR".to_string(), "1".to_string()),
            ("$P1B".to_string(), "16".to_string()),
            ("$TOT".to_string(), "1".to_string()),
        ]
    }

    fn bug123_stage(bytes: &[u8]) -> Result<StagedFcs, String> {
        stage_fcs_bytes(bytes, Path::new("sample.lmd"), 0)
    }

    #[test]
    fn bug123_nextdata_before_text_end_is_refused_not_panic() {
        // (1) $NEXTDATA points inside TEXT: the old splice panicked
        // out of bounds (text_to past the end of the span).
        let mut pairs = bug123_pairs();
        pairs.push(("$COMMENT".to_string(), "x".repeat(64)));
        pairs.push(("$NEXTDATA".to_string(), "100".to_string()));
        let bytes = synth_fcs(pairs, &[], &[0, 0], None);
        let err = inspect_chain(&bytes)
            .expect_err("$NEXTDATA before TEXT end must be refused in inspect_chain");
        assert!(err.contains("$NEXTDATA"), "refusal must name $NEXTDATA: {err}");
        let err = bug123_stage(&bytes)
            .expect_err("staging must refuse, not panic, on $NEXTDATA before TEXT end");
        assert!(err.contains("$NEXTDATA"), "staging refusal must name $NEXTDATA: {err}");
    }

    #[test]
    fn bug123_text_start_inside_header_is_refused_not_panic() {
        // (2) header.text_start = 10 (< 58): the old span[..58] copy
        // panicked once the splice had shortened the span below 58.
        // The TEXT segment here is space-delimited by construction (the
        // HEADER offset fields are space-padded numbers), so the old
        // inspect_chain parsed it and reached the panic in staging.
        let mut bytes = Vec::new();
        bytes.extend_from_slice(b"FCS3.0    ");
        for v in [10usize, 58, 0, 0, 0, 0] {
            bytes.extend_from_slice(format!("{v:8}").as_bytes());
        }
        bytes.push(b' ');
        assert_eq!(bytes.len(), 59);
        let err = inspect_chain(&bytes)
            .expect_err("text_start inside the HEADER must be refused in inspect_chain");
        assert!(
            err.contains("TEXT start") && err.contains("58"),
            "refusal must name the TEXT start and the 58-byte HEADER: {err}"
        );
        let err = bug123_stage(&bytes)
            .expect_err("staging must refuse, not panic, on text_start inside the HEADER");
        assert!(err.contains("TEXT start"), "staging refusal must name the TEXT start: {err}");

        // The same panic site, hit directly: a forged DatasetInfo with
        // text_start < 58 must be refused by rebuild_dataset itself.
        let info = DatasetInfo {
            base: 0,
            header: HeaderView {
                version: "FCS3.0".to_string(),
                text_start: 10,
                text_end: 58,
                data_start: 0,
                data_end: 0,
                analysis_start: 0,
                analysis_end: 0,
                blank_fields: Vec::new(),
            },
            delimiter: b'/',
            pairs: vec![("$DATATYPE".to_string(), "I".to_string())],
            // One less than header.text_end (58): the inclusive end of the
            // TEXT segment per the field's documented semantics (#134).
            // rebuild_dataset refuses this forged info on text_start < 58
            // before ever reading this field; the value only has to be
            // coherent, not load-bearing.
            text_end_inclusive: 57,
            text_normalisations: Vec::new(),
            nextdata: 0,
            span_end: 59,
        };
        let err = rebuild_dataset(&bytes, &info)
            .expect_err("rebuild_dataset must refuse text_start inside the HEADER");
        assert!(err.contains("TEXT start"), "rebuild refusal must name the TEXT start: {err}");
    }

    #[test]
    fn bug123_other_offset_past_8_chars_is_refused_not_panic() {
        // (3) An OTHER offset of 99_999_999 shifted by the TEXT growth
        // while staging — +4 bytes of short-$BYTEORD normalisation
        // ("1,2" -> "1,2,3,4") plus +70 bytes of seq-730 required
        // keywords this minimal FCS 3.0 file omits — becomes
        // 100_000_073, which formats to 9 characters — the old
        // copy_from_slice panicked.
        let mut gap = b"99999999".to_vec();
        gap.extend(std::iter::repeat_n(b' ', 34));
        let mut pairs = bug123_pairs();
        pairs.push(("$BYTEORD".to_string(), "1,2".to_string()));
        let bytes = synth_fcs(pairs, &gap, &[0, 0], None);
        let err = bug123_stage(&bytes)
            .expect_err("staging must refuse, not panic, on an OTHER offset past 8 chars");
        assert!(
            err.contains("OTHER") && err.contains("100000073"),
            "refusal must name the OTHER offset and its shifted value: {err}"
        );

        // The same site, hit directly.
        let mut region = *b"99999999";
        let err = shift_other_offsets(&mut region, 0, 1)
            .expect_err("shift_other_offsets must refuse a value past 8 chars");
        assert!(err.contains("100000000"), "refusal must name the shifted value: {err}");
        let mut region = *b"99999998";
        shift_other_offsets(&mut region, 0, 1).expect("99_999_998 + 1 still fits 8 chars");
        assert_eq!(&region, b"99999999");
    }

    #[test]
    fn bug123_shifted_overflow_is_refused_not_panic() {
        // (4) $BEGINDATA/$ENDDATA near usize::MAX, shifted by the +2
        // bytes of the short-$BYTEORD normalisation: the old unchecked
        // `value + delta` panicked in debug (wrapped in release).
        let mut pairs = bug123_pairs();
        pairs.push(("$BYTEORD".to_string(), "1,2".to_string()));
        pairs.push(("$BEGINDATA".to_string(), usize::MAX.to_string()));
        pairs.push(("$ENDDATA".to_string(), usize::MAX.to_string()));
        let bytes = synth_fcs(pairs, &[], &[0, 0], Some((0, 0)));
        let err = bug123_stage(&bytes)
            .expect_err("staging must refuse, not panic, on an overflowing offset shift");
        assert!(err.contains("overflows"), "refusal must name the overflow: {err}");

        // The helper itself: checked_add, no wrap, no panic.
        assert_eq!(shifted(0, 100, 5).unwrap(), 0);
        assert_eq!(shifted(50, 100, 5).unwrap(), 50);
        assert_eq!(shifted(200, 100, 5).unwrap(), 205);
        assert_eq!(shifted(200, 100, -50).unwrap(), 150);
        assert!(shifted(usize::MAX, 0, 1).is_err());
        assert!(shifted(usize::MAX - 1, 0, 2).is_err());
    }
    /// BUG-REPORT #125 (NEW, High): `parse_header` must not leak the first
    /// 6 bytes of a non-FCS file into its error — those bytes are file
    /// content (potentially a protected or binary file's head) and the
    /// error travels over IPC/MCP. Pre-fix FAIL: the error quotes the raw
    /// bytes (`found "SECR3T"`).
    #[test]
    fn bug125_parse_header_redacts_raw_bytes() {
        let mut bytes = vec![b' '; 64];
        bytes[..6].copy_from_slice(b"SECR3T");
        let err = parse_header(&bytes, 0).expect_err("non-FCS bytes must fail");
        assert!(err.contains("Not an FCS file"), "must name the refusal: {err}");
        assert!(!err.contains("SECR3T"), "raw file bytes must not leak into the error: {err}");
    }

    /// BUG-REPORT #125: staging a clean `.fcs` file must not clone the
    /// whole buffer — `StagedFcs.bytes` stays empty and the reader opens
    /// the original file in place. Pre-fix FAIL: `bytes` holds the full
    /// clone of the file.
    #[test]
    fn bug125_stage_fcs_bytes_does_not_clone_clean_file() {
        let path = fixture("int-10_events_6_parameters.fcs");
        let original = std::fs::read(&path).expect("smoke fixture reads");
        let staged =
            stage_fcs_bytes(&original, Path::new(&path), 0).expect("clean .fcs stages");
        assert!(!staged.staged, "a clean .fcs file needs no staging");
        assert!(
            staged.bytes.is_empty(),
            "an unstaged file must not be cloned into `bytes` ({} bytes held)",
            staged.bytes.len()
        );
    }

    /// Spot-check against the shared public corpus (not committed): runs
    /// only when the corpus is present, so CI stays green without it.
    /// Values below are independent Python/flowio decodes of the same
    /// files — not copies of the crate's output.
    #[test]
    fn f1c_corpus_spot_check() {
        let Some(coulter) = corpus("coulter.lmd") else {
            return;
        };
        // Multi-dataset + short $BYTEORD + blank ANALYSIS offsets, all in
        // one real file: ds1 (FCS 2.0, 8 params, 18110 events) + ds2
        // (FCS 3.0, 8 params, 18110 events).
        let sample = read_fcs_sample(&coulter, 0).expect("coulter.lmd must open after staging");
        assert_eq!(sample.event_count, 18110);
        assert_eq!(sample.datasets.len(), 2, "open_all must find both datasets");
        assert_eq!(sample.version, "FCS2.0", "dataset 0 of coulter.lmd is FCS 2.0");
        // The version is the selected dataset's, not the file's first:
        // dataset 1 of the same file is FCS 3.0.
        let second = read_fcs_sample(&coulter, 1).expect("coulter.lmd dataset 1 must open");
        assert_eq!(second.version, "FCS3.0", "dataset 1 of coulter.lmd is FCS 3.0");
        assert_eq!(sample.columns[0][0], 59.0, "ds1 FS Lin[0] (flowio: 59)");
        // Seq 709 linearisation: SS Lin $P2G 2 divides raw 128 to 64;
        // FL3 Log $P8E 4,0.1024 over $PnR 1024 maps raw 510 to
        // 0.1024 * 10^(4*510/1024) = 10.05744.
        assert_eq!(sample.columns[1][0], 64.0, "ds1 SS Lin[0] raw 128 / $P2G 2");
        assert!(
            (sample.columns[7][0] as f64 - 0.1024 * 10f64.powf(4.0 * 510.0 / 1024.0)).abs() < 1e-5,
            "ds1 FL3 Log[0] linearised: {} params={:?} norms={:?}",
            sample.columns[7][0], sample.parameters.iter().map(|p| p.name.clone()).collect::<Vec<_>>(), sample.normalisations
        );
        assert!(
            sample.normalisations.iter().any(|n| n.contains("$BYTEORD")),
            "coulter needs the $BYTEORD normalisation: {:?}",
            sample.normalisations
        );
        // The second dataset's first event, independently decoded by
        // flowio (with the $PnR range mask applied): the raw I32 values
        // are garbage without it.
        let all_path = {
            let staged = stage_fcs_bytes(&std::fs::read(&coulter).unwrap(), Path::new(&coulter), 0)
                .expect("coulter stages");
            write_staged_file(&staged.bytes, "coulter").expect("write staged coulter")
        };
        let all = Fcs::open_all(all_path.to_str().unwrap()).expect("coulter open_all");
        assert_eq!(all.len(), 2);
        let ds2_fs = all[1]
            .get_parameter_events_slice("FS")
            .expect("ds2 FS column must decode");
        assert_eq!(ds2_fs[0], 61056.0, "ds2 FS[0] (flowio: 61056)");
        assert_eq!(ds2_fs[1], 257280.0, "ds2 FS[1] (flowio: 257280)");
        let _ = std::fs::remove_file(&all_path);

        // The other new corpus file: BD Accuri, FCS 3.1, BE I32, $SPILLOVER 8x8.
        let b01 = corpus("B01 KC-A-W---91-US.fcs").expect("B01 in corpus");
        let b01_sample = read_fcs_sample(&b01, 0).expect("B01 must open");
        assert_eq!(b01_sample.event_count, 1589);
        assert_eq!(b01_sample.parameters.len(), 14);
        assert_eq!(b01_sample.columns[0][0], 7955.0, "B01 FSC-A[0] (flowio: 7955)");
        assert_eq!(b01_sample.columns[1][0], 27513.0, "B01 SSC-A[0] (flowio: 27513)");
        let b01_spill = b01_sample.spillover.expect("B01 carries $SPILLOVER");
        assert_eq!((b01_spill.rows, b01_spill.cols), (8, 8));

        // The stop-offset discrepancy file is refused like the start one.
        let stop = corpus("data_stop_offset_discrepancy_example.fcs").expect("stop file in corpus");
        let err = read_fcs_sample(&stop, 0).expect_err("stop-offset discrepancy must be refused");
        assert!(err.contains("disagrees"), "stop refusal must name the disagreement: {err}");

        // Seq 731/732 real files, when the corpus carries them (values
        // are FlowIO decodes of the same public files): Attune G11.fcs
        // space-pads TEXT to the 8192 block boundary; FACSCalibur
        // data1.fcs (FCS 2.0) ends TEXT with a doubled delimiter;
        // variable_int_example.fcs Time is a 32-bit word
        // with flag bits above its $PnR, exact only when masked in the
        // integer domain.
        if let Some(g11) = corpus("G11.fcs") {
            let sample = read_fcs_sample(&g11, 0).expect("G11.fcs must open after staging");
            assert_eq!(sample.event_count, 5785);
            assert_eq!(sample.parameters.len(), 12);
            // Seq 715: G11 carries $TIMESTEP 0.001, so Time[0] reads
            // 14 ticks as 0.014 s (FlowIO preprocess agrees); pre-fix
            // this asserted the raw 14 ticks.
            assert_eq!(sample.time_step, Some(0.001), "G11 $TIMESTEP preserved");
            assert_eq!(sample.columns[0][0], 0.014, "G11 Time[0] seconds (14 ticks x 0.001)");
            assert_eq!(sample.columns[1][0], 134698.0, "G11 FSC-A[0] (flowio: 134698)");
            assert!(
                sample.normalisations.iter().any(|n| n.contains("padding")),
                "G11 padding trim must be recorded: {:?}",
                sample.normalisations
            );
        }
        if let Some(data1) = corpus("data1.fcs") {
            let sample = read_fcs_sample(&data1, 0).expect("data1.fcs must open after staging");
            assert_eq!(sample.event_count, 13367);
            assert_eq!(sample.parameters.len(), 8);
            // Seq 709: FSC-H carries $PnG 3.67, so the stored column is
            // linearised (flowio raw 323 -> 323/3.67); FL1-H $PnE 4,0
            // (floor spelled 0, read as 1) over $PnR 1024 linearises
            // its log-amp channels.
            assert!(
                (sample.columns[0][0] as f64 - 323.0 / 3.67).abs() < 1e-4,
                "data1 FSC-H[0] must be gain-divided: {}",
                sample.columns[0][0]
            );
            assert!(
                sample.normalisations.iter().any(|n| n.contains("$PnE")),
                "data1 $PnE linearisation must be recorded: {:?}",
                sample.normalisations
            );
            // Sweep 117 version-aware tokenising: data1 is FCS 2.0, so
            // TEXT splits on every delimiter (the crate's
            // Escaping::None for <3.1) and the trailing doubled
            // delimiter reads as the final key's empty value plus the
            // closing delimiter — a well-formed segment, no
            // missing-closing-delimiter normalisation. Pre-sweep-117
            // un-doubling made it a dangling key and recorded one.
            assert!(
                !sample.normalisations.iter().any(|n| n.contains("closing delimiter")),
                "data1 FCS2.0 TEXT is closed under split-everywhere: {:?}",
                sample.normalisations
            );
        }
        if let Some(variable) = corpus("variable_int_example.fcs") {
            let sample =
                read_fcs_sample(&variable, 0).expect("variable_int_example.fcs must open");
            assert_eq!(sample.event_count, 2);
            assert_eq!(
                sample.columns[25],
                vec![8265081.0, 15691602.0],
                "Time must be the exact integer-masked values (flowio)"
            );
        }
    }

    // ── Issue 122: unbounded `1..=$PAR` loop is a main-thread CPU DoS ──

    #[test]
    fn bug122_huge_par_returns_promptly() {
        // A ~97-byte valid-header FCS file declaring
        // `/$DATATYPE/I/$PAR/18446744073709551615/` used to freeze the
        // Tauri app at 100% CPU forever: `check_datatype` looped
        // `1..=par` (a `String` alloc + linear scan per iteration) before
        // `flow-fcs` was ever invoked. The guard must return promptly.
        // The check runs on a thread with a bounded wait so that a
        // regression FAILS this test instead of hanging the suite.
        let bytes = std::fs::read(fixture("huge-par-dos.fcs")).expect("fixture must exist");
        assert_eq!(bytes.len(), 97, "the DoS fixture is a ~90-byte file");
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let _ = tx.send(inspect_chain(&bytes));
        });
        let result = rx
            .recv_timeout(std::time::Duration::from_secs(10))
            .expect("inspect_chain must return within 10s on a $PAR=usize::MAX file (Issue 122 DoS)");
        let datasets = result.expect("the huge-$PAR file passes the guard: no $PnB keys to reject");
        assert_eq!(datasets.len(), 1, "one dataset in the chain");
    }

    #[test]
    fn bug122_par_width_checks_still_apply() {
        // The per-parameter validation survives the fix: widths are still
        // checked for every `$P<n>B` key actually present, and a `$PAR`
        // larger than the keys present is tolerated.
        let ok_pairs = vec![
            ("$DATATYPE".to_string(), "I".to_string()),
            ("$PAR".to_string(), "18446744073709551615".to_string()),
            ("$P1B".to_string(), "16".to_string()),
        ];
        assert!(check_datatype(&ok_pairs, 0, "FCS3.1").is_ok(), "huge $PAR with a valid $P1B passes");
        let bad_pairs = vec![
            ("$DATATYPE".to_string(), "I".to_string()),
            ("$PAR".to_string(), "18446744073709551615".to_string()),
            ("$P1B".to_string(), "8".to_string()),
        ];
        let err = check_datatype(&bad_pairs, 0, "FCS3.1").expect_err("8-bit int data must still be refused");
        assert!(err.contains("$P1B"), "refusal must name $P1B: {err}");
        // A `$P<n>B` beyond `$PAR` was never checked by the old loop and
        // still is not.
        let beyond_pairs = vec![
            ("$DATATYPE".to_string(), "I".to_string()),
            ("$PAR".to_string(), "1".to_string()),
            ("$P1B".to_string(), "16".to_string()),
            ("$P2B".to_string(), "8".to_string()),
        ];
        assert!(check_datatype(&beyond_pairs, 0, "FCS3.1").is_ok(), "$P2B beyond $PAR=1 is ignored");
    }
    // ── Bug #124: case-insensitive FCS keyword matching ──────────────────
    // FCS 2.0–3.2 keywords are case-insensitive and vendor values are
    // often space-padded, but lookup / check_datatype / normalise_pairs /
    // shift_pairs compared exact case-sensitive untrimmed strings, so
    // lowercase keywords bypassed the offset/datatype guards and staged
    // files came out with HEADER offsets shifted and TEXT offsets stale.

    fn bug124_pairs(pairs: &[(&str, &str)]) -> Vec<(String, String)> {
        pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect()
    }

    #[test]
    fn bug124_lookup_is_case_insensitive_and_trims_keys() {
        let pairs = bug124_pairs(&[("$begindata", "6081"), (" $enddata ", "7000")]);
        assert_eq!(lookup(&pairs, "$BEGINDATA"), Some("6081"));
        assert_eq!(lookup(&pairs, "$ENDDATA"), Some("7000"));
        assert_eq!(lookup_usize(&pairs, "$begindata").unwrap(), Some(6081));
    }

    #[test]
    fn bug124_lowercase_offset_keywords_do_not_bypass_check_offsets() {
        // Lowercase $begindata disagreeing with the HEADER DATA start
        // must be refused, exactly like the uppercase form.
        let header = HeaderView {
            version: "FCS3.0".to_string(),
            text_start: 58,
            text_end: 296,
            data_start: 5555,
            data_end: 312,
            analysis_start: 0,
            analysis_end: 0,
            blank_fields: vec![],
        };
        let pairs = bug124_pairs(&[("$begindata", "297"), ("$enddata", "312")]);
        let err = check_offsets(&header, &pairs, 0)
            .expect_err("lowercase $begindata disagreeing with HEADER must be refused");
        assert!(err.contains("disagrees"), "refusal must name the disagreement: {err}");
        assert!(
            err.contains("5555") && err.contains("297"),
            "refusal must name both offsets: {err}"
        );
    }

    #[test]
    fn bug124_lowercase_offset_discrepancy_file_is_refused() {
        let err = read_fcs_sample(&fixture("bug124-lowercase-offset-discrepancy.fcs"), 0)
            .expect_err("lowercase offset-discrepancy fixture must be refused");
        assert!(err.contains("disagrees"), "refusal must name the disagreement: {err}");
        assert!(
            err.contains("5555") && err.contains("297"),
            "refusal must name both offsets: {err}"
        );
    }

    #[test]
    fn bug124_check_datatype_folds_case_and_trims_values() {
        // Lowercase histogram $MODE bypassed the guard pre-fix (Ok).
        let mode_c = bug124_pairs(&[
            ("$mode", "c"),
            ("$datatype", "I"),
            ("$par", "1"),
            ("$p1b", "16"),
        ]);
        let err =
            check_datatype(&mode_c, 0, "FCS3.1").expect_err("lowercase $mode c must be refused");
        assert!(err.contains("histogram"), "histogram refusal: {err}");
        // Padded uppercase $MODE " C " likewise.
        let mode_padded = bug124_pairs(&[("$MODE", " C "), ("$DATATYPE", "I")]);
        assert!(
            check_datatype(&mode_padded, 0, "FCS3.1").is_err(),
            "padded $MODE C must be refused"
        );
        // Lowercase ASCII $DATATYPE bypassed the guard pre-fix (Ok).
        let ascii_lower = bug124_pairs(&[("$datatype", "a")]);
        let err = check_datatype(&ascii_lower, 0, "FCS3.1")
            .expect_err("lowercase $datatype a must be refused");
        assert!(err.contains("ASCII"), "ASCII refusal must name ASCII: {err}");
        // Padded ASCII $DATATYPE: pre-fix this errored as "unsupported
        // $DATATYPE \" A \"" without naming ASCII.
        let ascii_padded = bug124_pairs(&[("$DATATYPE", " A ")]);
        let err = check_datatype(&ascii_padded, 0, "FCS3.1")
            .expect_err("padded $DATATYPE A must be refused");
        assert!(err.contains("ASCII"), "ASCII refusal must name ASCII: {err}");
        // Lowercase $datatype "i" + lowercase 24-bit $p1b: pre-fix the
        // $p1b lookup missed, so the 24-bit data passed the guard (Ok).
        let i24_lower =
            bug124_pairs(&[("$datatype", "i"), ("$par", "1"), ("$p1b", "24")]);
        let err = check_datatype(&i24_lower, 0, "FCS3.1")
            .expect_err("lowercase 24-bit $p1b must be refused");
        assert!(err.contains("$P1B"), "24-bit refusal must name $P1B: {err}");
        // And valid lowercase data passes: $datatype "i", $p1b 16.
        let ok_pairs =
            bug124_pairs(&[("$datatype", "i"), ("$par", "1"), ("$p1b", "16")]);
        assert!(
            check_datatype(&ok_pairs, 0, "FCS3.1").is_ok(),
            "lowercase valid $DATATYPE I must pass"
        );
    }

    #[test]
    fn bug124_normalise_pairs_folds_case_and_trims_values() {
        // Lowercase $byteord "1,2" must normalise like the uppercase form.
        let (out, notes) = normalise_pairs(&bug124_pairs(&[("$byteord", "1,2")]));
        assert_eq!(lookup(&out, "$BYTEORD"), Some("1,2,3,4"));
        assert!(notes.iter().any(|n| n.contains("$BYTEORD")), "notes: {notes:?}");
        // Padded $BYTEORD " 2,1 " must normalise too.
        let (out, _) = normalise_pairs(&bug124_pairs(&[("$BYTEORD", " 2,1 ")]));
        assert_eq!(lookup(&out, "$BYTEORD"), Some("4,3,2,1"));
        // Lowercase bare "spill" with a lowercase $spillover present:
        // the bare keyword must be dropped, not kept.
        let (out, notes) = normalise_pairs(&bug124_pairs(&[
            ("spill", "FL1,FL2"),
            ("$spillover", "2,FL1,FL2,1,0,0,1"),
        ]));
        assert!(
            !out.iter()
                .any(|(k, _)| k.eq_ignore_ascii_case("SPILL") && !k.starts_with('$')),
            "bare spill must be dropped: {out:?}"
        );
        assert!(notes.iter().any(|n| n.contains("SPILL")), "notes: {notes:?}");
        // Lowercase bare "spill" alone must be renamed to $SPILL.
        let (out, _) = normalise_pairs(&bug124_pairs(&[("spill", "FL1,FL2")]));
        assert!(
            out.iter().any(|(k, _)| k == "$SPILL"),
            "bare spill must become $SPILL: {out:?}"
        );
    }

    // ── Round 25 Lane C: spillover shapes beyond #345 ───────────────────
    // #345 (frozen) canonicalises a lone $spillover/$spill/$comp variant
    // via `canonical_spill_key` (trim + case-fold). The CONTROL test
    // below pins shapes #345's code already covers but its test did not
    // list (padded $SPILL/$COMP, tab padding, random case): FAIL on
    // main, PASS under #345. The BEYOND test pins shapes #345 leaves
    // wrong: duplicate lone variants staged as duplicate exact keys,
    // and duplicate bare variants where only the first was handled.

    #[test]
    fn spillover_case_space_variants_canonicalised_beyond_345() {
        for (variant, exact) in [
            (" $spill ", "$SPILL"),
            ("\t$SpIlL\t", "$SPILL"),
            ("$SPILL ", "$SPILL"),
            ("$SpIlL", "$SPILL"),
            (" $comp", "$COMP"),
            ("$COMP ", "$COMP"),
            ("$sPiLlOvEr", "$SPILLOVER"),
        ] {
            let (out, notes) =
                normalise_pairs(&bug124_pairs(&[(variant, "2,FL1,FL2,1,0,0,1")]));
            assert_eq!(
                out.iter().filter(|(k, _)| k == exact).count(),
                1,
                "{variant:?} must canonicalise to exactly one {exact}: {out:?}"
            );
            assert_eq!(lookup(&out, exact), Some("2,FL1,FL2,1,0,0,1"));
            assert!(
                notes.iter().any(|n| n.contains("spillover keyword")),
                "rename must be recorded for {variant:?}: {notes:?}"
            );
        }
    }

    #[test]
    fn spillover_duplicate_variants_collapse_to_last() {
        // Two lone variants of one keyword (no exact twin for sweep 118
        // to drop beside) must stage as ONE exact key carrying the LAST
        // value — the sweep-117 last-wins value `lookup` already reads
        // from the variants.
        for (pairs, exact, want) in [
            (
                vec![("$spillover", "2,FL1,FL2,1,0,0,1"), ("$SpillOver", "2,FL1,FL2,1,0.5,0,1")],
                "$SPILLOVER",
                "2,FL1,FL2,1,0.5,0,1",
            ),
            (
                vec![(" $SPILLOVER ", "2,FL1,FL2,1,0,0,1"), ("$spillover", "2,FL1,FL2,1,0.5,0,1")],
                "$SPILLOVER",
                "2,FL1,FL2,1,0.5,0,1",
            ),
            (
                vec![("$spill", "2,FL1,FL2,1,0,0,1"), (" $Spill ", "2,FL1,FL2,1,0.5,0,1")],
                "$SPILL",
                "2,FL1,FL2,1,0.5,0,1",
            ),
            (
                vec![("$comp", "2,FL1,FL2,1,0,0,1"), (" $COMP", "2,FL1,FL2,1,0.5,0,1")],
                "$COMP",
                "2,FL1,FL2,1,0.5,0,1",
            ),
        ] {
            let (out, notes) = normalise_pairs(&bug124_pairs(&pairs));
            assert_eq!(
                out.iter().filter(|(k, _)| k == exact).count(),
                1,
                "duplicate variants must collapse to one {exact}: {out:?}"
            );
            assert_eq!(lookup(&out, exact), Some(want), "last variant wins: {out:?}");
            assert!(
                notes.iter().any(|n| n.contains("spillover")),
                "collapse must be recorded: {notes:?}"
            );
        }
        // Duplicate bare variants: the LAST bare wins as $SPILL and no
        // bare spelling remains staged.
        let (out, _) = normalise_pairs(&bug124_pairs(&[
            ("spill", "2,FL1,FL2,1,0,0,1"),
            ("SpIlL", "2,FL1,FL2,1,0.5,0,1"),
        ]));
        assert_eq!(lookup(&out, "$SPILL"), Some("2,FL1,FL2,1,0.5,0,1"), "{out:?}");
        assert!(
            !out.iter().any(|(k, _)| k.trim().eq_ignore_ascii_case("SPILL")),
            "no bare spill may remain: {out:?}"
        );
        // Duplicate bares beside a $spillover variant: both dropped.
        let (out, _) = normalise_pairs(&bug124_pairs(&[
            (" spill ", "2,FL1,FL2,1,0,0,1"),
            ("SpIlL", "2,FL1,FL2,1,0.5,0,1"),
            ("$spillover", "2,FL1,FL2,1,0,0,1"),
        ]));
        assert!(
            !out.iter().any(|(k, _)| k.trim().eq_ignore_ascii_case("SPILL")),
            "no bare spill may remain: {out:?}"
        );
        assert_eq!(lookup(&out, "$SPILLOVER"), Some("2,FL1,FL2,1,0,0,1"), "{out:?}");
    }

    #[test]
    fn spillover_bare_case_guards() {
        // BASE-CONTROL: main's bare rule already trims and case-folds,
        // so mixed-case/padded lone bares pass before and after.
        for variant in ["SpIlL", " spill "] {
            let (out, _) = normalise_pairs(&bug124_pairs(&[(variant, "2,FL1,FL2,1,0,0,1")]));
            assert_eq!(
                lookup(&out, "$SPILL"),
                Some("2,FL1,FL2,1,0,0,1"),
                "lone bare {variant:?} must become $SPILL: {out:?}"
            );
        }
        // Neighbours are not spillover keywords: untouched, no rename.
        let (out, notes) = normalise_pairs(&bug124_pairs(&[
            ("$ SPILLOVER", "a"),
            ("$SPILLOVERS", "b"),
            ("comp", "c"),
        ]));
        assert!(out.iter().any(|(k, _) | k == "$ SPILLOVER"), "{out:?}");
        assert!(out.iter().any(|(k, _) | k == "$SPILLOVERS"), "{out:?}");
        assert!(out.iter().any(|(k, _) | k == "comp"), "{out:?}");
        assert!(
            !notes.iter().any(|n| n.contains("Canonicalised spillover")),
            "no spillover rename may be recorded: {notes:?}"
        );
        // Documented unchanged shape: bare SPILL beside $COMP renames
        // to $SPILL (the crate's $SPILL-over-$COMP preference then
        // governs); has_spill deliberately excludes $COMP.
        let (out, _) = normalise_pairs(&bug124_pairs(&[
            ("spill", "2,FL1,FL2,1,0.5,0,1"),
            ("$COMP", "2,FL1,FL2,1,0,0,1"),
        ]));
        assert_eq!(lookup(&out, "$SPILL"), Some("2,FL1,FL2,1,0.5,0,1"), "{out:?}");
        assert_eq!(lookup(&out, "$COMP"), Some("2,FL1,FL2,1,0,0,1"), "{out:?}");
    }

    #[test]
    fn spillover_case_variants_canonicalised() {
        // Round 24 Lane E: a LONE case/space variant of a spillover
        // keyword must canonicalise to the exact spelling the crate's
        // exact-key lookup requires, like lone $Pn* variants — pre-fix
        // these files imported with spillover silently absent.
        for (variant, exact) in [
            ("$spillover", "$SPILLOVER"),
            ("$SpillOver", "$SPILLOVER"),
            (" $SPILLOVER ", "$SPILLOVER"),
            ("$spill", "$SPILL"),
            ("$Spill", "$SPILL"),
            ("$comp", "$COMP"),
            ("$Comp", "$COMP"),
        ] {
            let (out, notes) =
                normalise_pairs(&bug124_pairs(&[(variant, "2,FL1,FL2,1,0,0,1")]));
            assert!(
                out.iter().any(|(k, _)| k == exact),
                "{variant:?} must canonicalise to {exact}: {out:?}"
            );
            assert_eq!(lookup(&out, exact), Some("2,FL1,FL2,1,0,0,1"));
            assert!(
                notes.iter().any(|n| n.contains("spillover keyword")),
                "rename must be recorded for {variant:?}: {notes:?}"
            );
        }
        // An exact twin beside a variant: the variant is dropped (the
        // pre-existing sweep-118 rule) and the exact value survives.
        let (out, _) = normalise_pairs(&bug124_pairs(&[
            ("$spillover", "2,FL1,FL2,1,0,0,1"),
            ("$SPILLOVER", "2,FL1,FL2,1,0.5,0,1"),
        ]));
        assert_eq!(
            out.iter().filter(|(k, _)| k == "$SPILLOVER").count(),
            1,
            "exact twin must survive alone: {out:?}"
        );
        assert_eq!(lookup(&out, "$SPILLOVER"), Some("2,FL1,FL2,1,0.5,0,1"));
        // Sweep 136: two variants, no exact twin — one $SPILLOVER
        // survives (the last, matching lookup) and the conflict is
        // named; pre-fix both renamed and staged TEXT carried the
        // keyword twice, silently last-wins.
        let (out, notes) = normalise_pairs(&bug124_pairs(&[
            ("$spillover", "2,FL1,FL2,1,0,0,1"),
            ("$SpillOver", "2,FL1,FL2,1,0.5,0,1"),
        ]));
        assert_eq!(
            out.iter().filter(|(k, _)| k == "$SPILLOVER").count(),
            1,
            "variant+variant must collapse to one $SPILLOVER: {out:?}"
        );
        assert_eq!(lookup(&out, "$SPILLOVER"), Some("2,FL1,FL2,1,0.5,0,1"));
        assert!(
            notes.iter().any(|n| n.contains("conflicting values")),
            "the conflict must be named: {notes:?}"
        );
        // Same value under both variants: still one key, no conflict.
        let (out, notes) = normalise_pairs(&bug124_pairs(&[
            ("$spillover", "2,FL1,FL2,1,0,0,1"),
            (" $SPILLOVER ", "2,FL1,FL2,1,0,0,1"),
        ]));
        assert_eq!(out.iter().filter(|(k, _)| k == "$SPILLOVER").count(), 1, "{out:?}");
        assert!(
            !notes.iter().any(|n| n.contains("conflicting values")),
            "identical duplicates are not a conflict: {notes:?}"
        );
        // Unsupported neighbours are left untouched.
        let (out, notes) = normalise_pairs(&bug124_pairs(&[("$SPILLOVERS", "x"), ("comp", "y")]));
        assert!(out.iter().any(|(k, _)| k == "$SPILLOVERS"), "{out:?}");
        assert!(out.iter().any(|(k, _)| k == "comp"), "{out:?}");
        assert!(
            !notes.iter().any(|n| n.contains("spillover keyword")),
            "no spillover rename may be recorded: {notes:?}"
        );
    }

    #[test]
    fn bug124_shift_pairs_shifts_lowercase_offset_keywords() {
        let pairs = bug124_pairs(&[
            ("$begindata", "1000"),
            ("$enddata", "2000"),
            ("$beginanalysis", "0"),
            ("$nextdata", "3000"),
        ]);
        let shifted = shift_pairs(&pairs, 500, 10, 3000).expect("shift must succeed");
        assert_eq!(lookup(&shifted, "$BEGINDATA"), Some("1010"));
        assert_eq!(lookup(&shifted, "$ENDDATA"), Some("2010"));
        assert_eq!(lookup(&shifted, "$BEGINANALYSIS"), Some("0"));
        assert_eq!(lookup(&shifted, "$NEXTDATA"), Some("3010"));
        // Padded values shift too.
        let pairs = bug124_pairs(&[("$BEGINDATA", " 1000 ")]);
        let shifted = shift_pairs(&pairs, 500, 10, 0).expect("shift must succeed");
        assert_eq!(lookup(&shifted, "$BEGINDATA"), Some("1010"));
    }

    #[test]
    fn bug124_lowercase_offsets_stay_aligned_when_staged() {
        // Short $BYTEORD "1,2" forces a rebuild (+4 TEXT bytes); the
        // staged file's TEXT $begindata/$enddata must move with the
        // HEADER offsets. Pre-fix, HEADER moved and TEXT stayed, so the
        // staged file was corrupt.
        let original = std::fs::read(fixture("bug124-lowercase-staging.fcs"))
            .expect("staging fixture must read");
        let staged = stage_fcs_bytes(&original, Path::new("sample.fcs"), 0)
            .expect("staging fixture must stage");
        assert!(staged.staged, "the short $BYTEORD must trigger a rebuild");
        let header = parse_header(&staged.bytes, 0).expect("staged HEADER must parse");
        let (_delim, pairs, _text_end_inclusive, _notes) = parse_text(
            &staged.bytes,
            0,
            header.text_start,
            header.text_end,
            header.data_start,
            header.data_end,
            &header.version,
        )
        .expect("staged TEXT must parse");
        let text_begin = lookup_usize(&pairs, "$BEGINDATA")
            .expect("staged TEXT $begindata must parse")
            .expect("staged TEXT must carry $begindata");
        let text_end = lookup_usize(&pairs, "$ENDDATA")
            .expect("staged TEXT $enddata must parse")
            .expect("staged TEXT must carry $enddata");
        assert_eq!(
            text_begin, header.data_start,
            "staged TEXT $begindata {text_begin} must equal HEADER DATA start {}",
            header.data_start
        );
        assert_eq!(
            text_end, header.data_end,
            "staged TEXT $enddata {text_end} must equal HEADER DATA end {}",
            header.data_end
        );
    }

    // ── Seq 730/731/732: FlowJo real-data Rust legs (2026-12-11) ───────
    // Public-corpus defects (Attune G11.fcs, FACSCalibur data1.fcs,
    // coulter.lmd ds2, variable_int_example.fcs — see the Plane items):
    // the export writer declared big-endian over little-endian bytes and
    // omitted required keywords, the reader refused space-padded /
    // unclosed TEXT, and integer flag bits above $PnR polluted the f32
    // mantissa before the crate masked them. These synthetic pins encode
    // each defect's shape; the corpus files themselves stay outside the
    // repo. Pre-fix every test below fails.

    /// Build a synthetic FCS file from raw TEXT pairs + DATA bytes.
    /// `$BEGINDATA`/`$ENDDATA` are filled in from the computed layout
    /// (fixpoint on digit widths). `text_tail` is appended to the
    /// serialised TEXT segment (space padding, a dangling key, …) and
    /// counts inside the HEADER TEXT end, exactly as the real writers
    /// that produced seq 731's files laid it out; `omit_closing` drops
    /// the serialised TEXT's closing delimiter first.
    fn synth_raw_fcs(
        version: &str,
        pairs: &[(&str, &str)],
        data: &[u8],
        text_tail: &[u8],
        omit_closing: bool,
    ) -> Vec<u8> {
        let mut data_start = 58usize;
        let mut data_end = 58usize;
        let mut text = Vec::new();
        for _ in 0..10 {
            let mut full: Vec<(String, String)> =
                pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
            full.push(("$BEGINDATA".to_string(), data_start.to_string()));
            full.push(("$ENDDATA".to_string(), data_end.to_string()));
            text = serialise_text(b'/', &full);
            if omit_closing {
                assert_eq!(text.pop(), Some(b'/'), "serialised TEXT ends with its delimiter");
            }
            text.extend_from_slice(text_tail);
            let next_start = 58 + text.len();
            let next_end = next_start + data.len().saturating_sub(1);
            if next_start == data_start && next_end == data_end {
                break;
            }
            data_start = next_start;
            data_end = next_end;
        }
        let text_end = 58 + text.len() - 1;
        let mut out = Vec::new();
        out.extend_from_slice(version.as_bytes());
        while out.len() < 10 {
            out.push(b' ');
        }
        for v in [58, text_end, data_start, data_end, 0, 0] {
            out.extend_from_slice(format!("{v:8}").as_bytes());
        }
        assert_eq!(out.len(), 58);
        out.extend_from_slice(&text);
        out.extend_from_slice(data);
        out
    }

    /// Write synthetic bytes to a temp `.fcs` and read them back through
    /// the full reader (staging + crate), as an import would.
    fn read_synth(name: &str, bytes: &[u8]) -> Result<ReadFcsSample, String> {
        let dir = std::env::temp_dir().join(format!(
            "titer-seq73x-{}-{}",
            std::process::id(),
            STAGE_COUNTER.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir_all(&dir).expect("scratch dir");
        let path = dir.join(format!("{name}.fcs"));
        std::fs::write(&path, bytes).expect("write synthetic FCS");
        let result = read_fcs_sample(path.to_str().unwrap(), 0);
        let _ = std::fs::remove_dir_all(&dir);
        result
    }

    fn seq73x_float_pairs() -> Vec<(&'static str, &'static str)> {
        vec![
            ("$BYTEORD", "1,2,3,4"),
            ("$DATATYPE", "F"),
            ("$MODE", "L"),
            ("$PAR", "1"),
            ("$TOT", "2"),
            ("$P1B", "32"),
            ("$P1E", "0,0"),
            ("$P1N", "FS"),
            ("$P1R", "262144"),
            ("$BEGINANALYSIS", "0"),
            ("$ENDANALYSIS", "0"),
            ("$BEGINSTEXT", "0"),
            ("$ENDSTEXT", "0"),
            ("$NEXTDATA", "0"),
        ]
    }

    fn seq73x_float_data() -> Vec<u8> {
        [100.0f32, 200.0].iter().flat_map(|v| v.to_le_bytes()).collect()
    }

    #[test]
    fn seq730_reader_adds_missing_required_keywords() {
        // Seq 730 (reader half): an FCS 3.1 file missing
        // $BEGINSTEXT/$ENDSTEXT/$NEXTDATA — Titer's own pre-fix export
        // shape — was refused by flow-fcs ("missing 3 required
        // keyword(s)"). Staging must add them (0 = no supplementary
        // TEXT, no chained dataset) and record the normalisation.
        let pairs: Vec<(&str, &str)> = seq73x_float_pairs()
            .into_iter()
            .filter(|(k, _)| !matches!(*k, "$BEGINSTEXT" | "$ENDSTEXT" | "$NEXTDATA"))
            .collect();
        let bytes = synth_raw_fcs("FCS3.1", &pairs, &seq73x_float_data(), &[], false);
        let sample = read_synth("seq730-missing-keywords", &bytes)
            .expect("a file missing $BEGINSTEXT/$ENDSTEXT/$NEXTDATA must open after staging");
        assert_eq!(sample.columns[0], vec![100.0, 200.0]);
        assert!(
            sample.normalisations.iter().any(|n| n.contains("$BEGINSTEXT")),
            "the added keywords must be recorded: {:?}",
            sample.normalisations
        );
    }

    #[test]
    fn seq730_export_round_trips_through_the_reader() {
        // Seq 730 (writer half, end to end): bytes from the export
        // writer must re-import through Titer's own reader with the
        // exact values — pre-fix the writer declared $BYTEORD 4,3,2,1
        // (big-endian) over little-endian f32 bytes and omitted the
        // required keywords, so its own reader refused the file and
        // FlowJo/FlowIO read byte-swapped garbage.
        let params = vec![crate::flow_export::ExportParameter {
            name: "FS".to_string(),
            range: Some(262144.0),
            stain: None,
        }];
        let bytes = crate::flow_export::build_fcs_bytes(
            &params,
            &[vec![100.0, 200.0, 300.0]],
            None,
            "seq730-round-trip.fcs",
            None,
            None,
        )
        .expect("export must build");
        let sample = read_synth("seq730-round-trip", &bytes)
            .expect("Titer's own export must re-import");
        assert_eq!(sample.columns[0], vec![100.0, 200.0, 300.0]);
        assert_eq!(sample.event_count, 3);
    }

    #[test]
    fn lane_c_gated_export_with_spillover_reimports_counts_values_and_matrix() {
        // FCS Lane C (export leg): the gated-population export shape —
        // mask-selected events, several parameters, $SPILLOVER carried —
        // must re-import through Titer's own reader with the gated
        // count, the exact selected values in parameter order, and the
        // source matrix verbatim (never its inverse). The whole-sample
        // and $TIMESTEP round-trips above do not cover the mask or the
        // matrix, and a byte-swapped or transposed export would pass
        // both while corrupting every gated export.
        let params = vec![
            crate::flow_export::ExportParameter {
                name: "FL1-A".to_string(),
                range: Some(262144.0),
                stain: Some("FITC".to_string()),
            },
            crate::flow_export::ExportParameter {
                name: "FL2-A".to_string(),
                range: Some(262144.0),
                stain: Some("PE".to_string()),
            },
            crate::flow_export::ExportParameter {
                name: "FL3-A".to_string(),
                range: Some(262144.0),
                stain: Some("APC".to_string()),
            },
        ];
        let columns = vec![
            vec![100.0, 200.0, 300.0, 400.0],
            vec![200.0, 400.0, 600.0, 800.0],
            vec![300.0, 600.0, 900.0, 1200.0],
        ];
        let fluorochromes = vec!["FL1-A".to_string(), "FL2-A".to_string(), "FL3-A".to_string()];
        let matrix = vec![
            vec![1.0, 0.05, 0.01],
            vec![0.02, 1.0, 0.03],
            vec![0.0, 0.04, 1.0],
        ];
        let bytes = crate::flow_export::build_fcs_bytes(
            &params,
            &columns,
            Some(&[true, false, true, false]),
            "lane-c-gated.fcs",
            Some((&fluorochromes, &matrix)),
            None,
        )
        .expect("gated export must build");
        // Byte validity: HEADER offsets agree with the file's own size.
        assert_eq!(&bytes[0..6], b"FCS3.1");
        let field = |lo: usize, hi: usize| {
            std::str::from_utf8(&bytes[lo..hi]).unwrap().trim().parse::<usize>().unwrap()
        };
        assert_eq!(field(10, 18), 58, "TEXT starts after the HEADER");
        assert_eq!(field(26, 34), field(18, 26) + 1, "DATA follows TEXT");
        assert_eq!(field(34, 42) + 1, bytes.len(), "DATA ends at EOF, no trailing bytes");
        assert_eq!(field(34, 42) - field(26, 34) + 1, 2 * 3 * 4, "2 gated events x 3 params x f32");

        let back = read_synth("lane-c-gated", &bytes).expect("gated export must re-import");
        assert_eq!(back.event_count, 2, "re-imported count is the gated count");
        assert_eq!(
            back.parameters.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(),
            vec!["FL1-A", "FL2-A", "FL3-A"],
            "parameter order survives"
        );
        assert_eq!(back.columns[0], vec![100.0, 300.0], "FL1-A gated values exact");
        assert_eq!(back.columns[1], vec![200.0, 600.0], "FL2-A gated values exact");
        assert_eq!(back.columns[2], vec![300.0, 900.0], "FL3-A gated values exact");
        let spill = back.spillover.expect("$SPILLOVER must survive the export");
        assert_eq!(spill.fluorochromes, fluorochromes);
        assert_eq!(
            spill.matrix,
            vec![
                vec![1.0, 0.05, 0.01],
                vec![0.02, 1.0, 0.03],
                vec![0.0, 0.04, 1.0],
            ],
            "source matrix verbatim, not transposed or inverted"
        );
    }

    #[test]
    fn seq715_timestep_scales_time_to_seconds_and_round_trips() {
        // Seq 715: $TIMESTEP was ignored, so Time read in raw ticks —
        // 100x the seconds on the real LSRII file ($TIMESTEP 0.01,
        // FlowKit Time mean 34.6377 s vs raw ticks 3463.767). Pre-fix
        // the columns below held [0, 100, 346377] ticks and the summary
        // carried no keyword to preserve.
        let pairs: Vec<(&str, &str)> = vec![
            ("$BYTEORD", "1,2,3,4"),
            ("$DATATYPE", "F"),
            ("$MODE", "L"),
            ("$PAR", "2"),
            ("$TOT", "3"),
            ("$TIMESTEP", "0.01"),
            ("$P1B", "32"),
            ("$P1E", "0,0"),
            ("$P1N", "FSC-A"),
            ("$P1R", "262144"),
            ("$P2B", "32"),
            ("$P2E", "0,0"),
            ("$P2N", "Time"),
            ("$P2R", "262144"),
            ("$BEGINANALYSIS", "0"),
            ("$ENDANALYSIS", "0"),
            ("$BEGINSTEXT", "0"),
            ("$ENDSTEXT", "0"),
            ("$NEXTDATA", "0"),
        ];
        let data: Vec<u8> = [100.0f32, 0.0, 200.0, 100.0, 300.0, 346377.0]
            .iter()
            .flat_map(|v| v.to_le_bytes())
            .collect();
        let bytes = synth_raw_fcs("FCS3.1", &pairs, &data, &[], false);
        let sample = read_synth("seq715-timestep", &bytes).expect("timestep file must open");
        assert_eq!(sample.columns[0], vec![100.0, 200.0, 300.0], "FSC-A is not scaled");
        assert_eq!(sample.columns[1][0], 0.0);
        assert_eq!(sample.columns[1][1], 1.0, "100 ticks at 0.01 s/tick is 1 s");
        assert!(
            (sample.columns[1][2] as f64 - 3463.77).abs() < 0.01,
            "346377 ticks must read as ~3463.77 s, got {}",
            sample.columns[1][2]
        );
        assert_eq!(sample.time_step, Some(0.01), "the keyword is preserved for export");
        assert!(
            sample.normalisations.iter().any(|n| n.contains("$TIMESTEP")),
            "the scaling must be recorded: {:?}",
            sample.normalisations
        );

        // Export round-trip: seconds divide back to ticks and the
        // keyword is written, so re-import lands on the same seconds
        // instead of scaling a second time.
        let params = vec![
            crate::flow_export::ExportParameter {
                name: "FSC-A".to_string(),
                range: Some(262144.0),
                stain: None,
            },
            crate::flow_export::ExportParameter {
                name: "Time".to_string(),
                range: Some(262144.0),
                stain: None,
            },
        ];
        let exported = crate::flow_export::build_fcs_bytes(
            &params,
            &sample.columns,
            None,
            "seq715-round-trip.fcs",
            None,
            sample.time_step,
        )
        .expect("export must build");
        let text = String::from_utf8_lossy(&exported);
        assert!(text.contains("$TIMESTEP/0.01/"), "keyword preserved: {text:.200}");
        let back = read_synth("seq715-round-trip", &exported).expect("export must re-import");
        assert_eq!(back.time_step, Some(0.01));
        assert_eq!(back.columns[0], sample.columns[0]);
        for (got, want) in back.columns[1].iter().zip(sample.columns[1].iter()) {
            assert!(
                (got - want).abs() <= want.abs() * 1e-6 + 1e-6,
                "Time seconds must round-trip, got {got} want {want}"
            );
        }
    }

    #[test]
    fn seq715_unusable_timestep_warns_and_leaves_ticks() {
        // An empty / non-numeric / non-positive $TIMESTEP must not scale
        // by a guessed factor: Time stays in ticks and the warning
        // says so.
        for bad in ["", "abc", "0", "-0.01"] {
            let mut pairs = seq73x_float_pairs();
            pairs[7] = ("$P1N", "Time");
            pairs.push(("$TIMESTEP", bad));
            let bytes = synth_raw_fcs("FCS3.1", &pairs, &seq73x_float_data(), &[], false);
            let sample = read_synth("seq715-bad-timestep", &bytes).expect("file must still open");
            assert_eq!(sample.columns[0], vec![100.0, 200.0], "$TIMESTEP {bad:?} must not scale");
            assert_eq!(sample.time_step, None);
            assert!(
                sample.warnings.iter().any(|w| w.contains("$TIMESTEP")),
                "$TIMESTEP {bad:?} must warn: {:?}",
                sample.warnings
            );
        }
    }

    #[test]
    fn seq731_space_padded_text_opens() {
        // Seq 731: Attune NxT G11.fcs (FCS 3.1) space-pads TEXT to the
        // 8192-byte block boundary — the closing delimiter sits far
        // before the HEADER TEXT end. Pre-fix parse_text tolerated one
        // trailing byte and refused the file outright.
        let bytes = synth_raw_fcs(
            "FCS3.1",
            &seq73x_float_pairs(),
            &seq73x_float_data(),
            &[b' '; 512],
            false,
        );
        let sample = read_synth("seq731-padded", &bytes)
            .expect("space-padded TEXT must open after staging");
        assert_eq!(sample.columns[0], vec![100.0, 200.0]);
        assert!(
            sample.normalisations.iter().any(|n| n.contains("padding")),
            "the padding trim must be recorded: {:?}",
            sample.normalisations
        );
    }

    #[test]
    fn seq731_missing_closing_delimiter_opens() {
        // Seq 731: a TEXT segment that omits its closing delimiter —
        // complete pairs, or a dangling final key whose last byte is
        // an escaped delimiter — must open, rebuilt canonically, with
        // the dangling key kept at an empty value. (data1.fcs itself
        // turned out FCS 2.0 and closed under split-everywhere —
        // sweep 117; this pins the synthetic dangling shape.)
        let dangling = synth_raw_fcs(
            "FCS3.1",
            &seq73x_float_pairs(),
            &seq73x_float_data(),
            b"/CUSTOM//",
            true,
        );
        let sample = read_synth("seq731-dangling", &dangling)
            .expect("TEXT with a dangling key and no closing delimiter must open");
        assert_eq!(sample.columns[0], vec![100.0, 200.0]);
        assert!(
            sample.normalisations.iter().any(|n| n.contains("closing delimiter")),
            "the missing closing delimiter must be recorded: {:?}",
            sample.normalisations
        );

        let unclosed = synth_raw_fcs(
            "FCS3.1",
            &seq73x_float_pairs(),
            &seq73x_float_data(),
            &[],
            true,
        );
        let sample = read_synth("seq731-unclosed", &unclosed)
            .expect("TEXT with complete pairs and no closing delimiter must open");
        assert_eq!(sample.columns[0], vec![100.0, 200.0]);
    }

    #[test]
    fn seq732_integer_flag_bits_masked_before_f32() {
        // Seq 732: coulter.lmd ds2 ($PnB 32, $PnR 1048576 = 20-bit
        // range in a 32-bit word) and variable_int_example.fcs Time
        // ($PnB 32, $PnR 11209599): flag bits above the range must be
        // masked in the integer domain. The crate converts the raw
        // word to f32 first, so the flag bits round the low bits
        // (8265081 read back as 8265088) before its mask applies.
        // Staging masks the DATA words of the staged copy instead.
        let pairs = vec![
            ("$BYTEORD", "1,2,3,4"),
            ("$DATATYPE", "I"),
            ("$MODE", "L"),
            ("$PAR", "2"),
            ("$TOT", "1"),
            ("$P1B", "32"),
            ("$P1E", "0,0"),
            ("$P1N", "FS"),
            ("$P1R", "1048576"),
            ("$P2B", "32"),
            ("$P2E", "0,0"),
            ("$P2N", "Time"),
            ("$P2R", "11209599"),
            ("$BEGINANALYSIS", "0"),
            ("$ENDANALYSIS", "0"),
            ("$BEGINSTEXT", "0"),
            ("$ENDSTEXT", "0"),
            ("$NEXTDATA", "0"),
        ];
        let raw_fs: u32 = (1 << 31) | (1 << 25) | 61057;
        let raw_time: u32 = (0x5A << 24) | 8265081;
        let mut data = Vec::new();
        data.extend_from_slice(&raw_fs.to_le_bytes());
        data.extend_from_slice(&raw_time.to_le_bytes());
        let bytes = synth_raw_fcs("FCS3.0", &pairs, &data, &[], false);
        let sample = read_synth("seq732-flag-bits", &bytes)
            .expect("integer flag-bit file must open");
        assert_eq!(sample.columns[0], vec![61057.0], "FS must be the exact masked value");
        assert_eq!(sample.columns[1], vec![8265081.0], "Time must be the exact masked value");
        assert!(
            sample.normalisations.iter().any(|n| n.contains("flag bits")),
            "the DATA masking must be recorded: {:?}",
            sample.normalisations
        );
    }

    #[test]
    fn seq732_big_endian_and_mixed_widths_masked() {
        // Seq 732, the other shapes: big-endian 32-bit words, and a
        // 16-bit parameter beside the 32-bit one (variable_int's
        // layout — 25×16-bit + Time 32-bit). The 16-bit value is
        // exact in f32 either way; the 32-bit one is not.
        let pairs = vec![
            ("$BYTEORD", "4,3,2,1"),
            ("$DATATYPE", "I"),
            ("$MODE", "L"),
            ("$PAR", "2"),
            ("$TOT", "1"),
            ("$P1B", "16"),
            ("$P1E", "0,0"),
            ("$P1N", "FS"),
            ("$P1R", "1024"),
            ("$P2B", "32"),
            ("$P2E", "0,0"),
            ("$P2N", "Time"),
            ("$P2R", "1048576"),
            ("$BEGINANALYSIS", "0"),
            ("$ENDANALYSIS", "0"),
            ("$BEGINSTEXT", "0"),
            ("$ENDSTEXT", "0"),
            ("$NEXTDATA", "0"),
        ];
        let raw_time: u32 = (0xABC << 20) | 347664;
        let mut data = Vec::new();
        data.extend_from_slice(&700u16.to_be_bytes());
        data.extend_from_slice(&raw_time.to_be_bytes());
        let bytes = synth_raw_fcs("FCS3.0", &pairs, &data, &[], false);
        let sample = read_synth("seq732-be", &bytes).expect("big-endian flag-bit file must open");
        assert_eq!(sample.columns[0], vec![700.0]);
        assert_eq!(sample.columns[1], vec![347664.0], "Time must be the exact masked value");
    }

    // ── Sweep 117: per-channel datatype, version-aware TEXT, duplicates ──

    #[test]
    fn sweep117_mask_plan_respects_per_channel_datatype() {
        // Global I with a float channel: the float channel counts
        // toward the stride but is never masked (pre-fix its bit
        // pattern was ANDed with the $PnR mask: 100.0 became a
        // denormal). Global F with an integer channel: the integer
        // channel is masked (pre-fix no plan at all). Fixtures are
        // FCS 3.2 (Plane 7 Lane A): mixed per-parameter datatypes are
        // defined there; the same files under a pre-3.2 header are
        // now refused as ambiguous at inspect time.
        let base = vec![
            ("$BYTEORD", "1,2,3,4"),
            ("$MODE", "L"),
            ("$PAR", "2"),
            ("$TOT", "1"),
            ("$P1B", "32"),
            ("$P1N", "FS"),
            ("$P1R", "1048576"),
            ("$P2B", "32"),
            ("$P2N", "Time"),
            ("$P2R", "262144"),
            ("$BEGINANALYSIS", "0"),
            ("$ENDANALYSIS", "0"),
            ("$BEGINSTEXT", "0"),
            ("$ENDSTEXT", "0"),
            ("$NEXTDATA", "0"),
        ];
        let mut pairs = base.clone();
        pairs.push(("$DATATYPE", "I"));
        pairs.push(("$P2DATATYPE", "F"));
        let bytes = synth_raw_fcs("FCS3.2", &pairs, &[0u8; 8], &[], false);
        let datasets = inspect_chain(&bytes).expect("mixed global-I file inspects");
        let plan = integer_mask_plan(&datasets[0])
            .expect("plan must not refuse")
            .expect("integer channel needs a plan");
        assert!(plan.masks[0].is_some(), "integer channel masked");
        assert!(plan.masks[1].is_none(), "float channel never masked");
        assert_eq!(plan.widths, vec![4, 4], "both channels count toward stride");

        let mut pairs = base;
        pairs.push(("$DATATYPE", "F"));
        pairs.push(("$P1DATATYPE", "I"));
        let bytes = synth_raw_fcs("FCS3.2", &pairs, &[0u8; 8], &[], false);
        let datasets = inspect_chain(&bytes).expect("mixed global-F file inspects");
        let plan = integer_mask_plan(&datasets[0])
            .expect("plan must not refuse")
            .expect("integer channel under global F needs a plan");
        assert!(plan.masks[0].is_some(), "integer channel masked under global F");
        assert!(plan.masks[1].is_none(), "float channel never masked");
        assert!(plan.precision_risk, "32-bit flag-bit integer channel is the risk");
    }

    #[test]
    fn sweep117_empty_value_text_parses_by_version() {
        // An empty $COM value: legal in FCS 3.0 (split on every
        // delimiter) and carried by some 3.1 writers (empty-value
        // weld). Either way $DATATYPE must still be found — pre-fix
        // the un-doubling tokeniser welded $COM to /$DATATYPE and
        // every following pair shifted.
        for version in ["FCS3.0", "FCS3.1"] {
            let mut pairs = seq73x_float_pairs();
            pairs.insert(0, ("$COM", ""));
            let bytes = synth_raw_fcs(version, &pairs, &seq73x_float_data(), &[], false);
            let datasets = inspect_chain(&bytes).expect("empty-value TEXT inspects");
            assert_eq!(lookup(&datasets[0].pairs, "$COM"), Some(""), "{version} empty value kept");
            assert_eq!(
                lookup(&datasets[0].pairs, "$DATATYPE"),
                Some("F"),
                "{version} pairs after the empty value stay aligned"
            );
        }
    }

    #[test]
    fn sweep117_duplicate_keyword_reads_last_and_missing_is_exact_key() {
        // The crate's keyword map is last-wins; lookup must agree, or
        // masking rewrites DATA on a $BYTEORD the crate never uses.
        let pairs = vec![
            ("$BYTEORD".to_string(), "1,2,3,4".to_string()),
            ("$BYTEORD".to_string(), "4,3,2,1".to_string()),
        ];
        assert_eq!(lookup(&pairs, "$BYTEORD"), Some("4,3,2,1"));

        // A lowercase $beginstext does not satisfy the crate's
        // exact-key required check: the canonical keyword is added.
        let mut pairs = seq73x_float_pairs();
        for pair in pairs.iter_mut() {
            if pair.0 == "$BEGINSTEXT" {
                pair.0 = "$beginstext";
            }
        }
        let bytes = synth_raw_fcs("FCS3.1", &pairs, &seq73x_float_data(), &[], false);
        let datasets = inspect_chain(&bytes).expect("variant-keyword file inspects");
        assert!(
            missing_required_keywords(&datasets[0])
                .iter()
                .any(|(k, _)| k == "$BEGINSTEXT"),
            "canonical $BEGINSTEXT must be added beside the variant"
        );

        // FCS 2.0 missing $NEXTDATA: the crate's 2.0 required set
        // includes it, so staging adds the 0 default.
        let pairs: Vec<(&str, &str)> = seq73x_float_pairs()
            .into_iter()
            .filter(|(k, _)| *k != "$NEXTDATA")
            .collect();
        let bytes = synth_raw_fcs("FCS2.0", &pairs, &seq73x_float_data(), &[], false);
        let datasets = inspect_chain(&bytes).expect("FCS 2.0 file inspects");
        assert_eq!(
            missing_required_keywords(&datasets[0]),
            vec![("$NEXTDATA".to_string(), "0".to_string())]
        );
    }

    #[test]
    fn sweep117_leniency_allows_data_before_text() {
        // Space-padded TEXT with DATA entirely before it (coulter ds2
        // layout): forgiving TEXT cannot swallow DATA, so it parses.
        // DATA overlapping TEXT is still refused.
        let mut bytes = vec![b' '; 58];
        bytes.extend_from_slice(b"/$DATATYPE/F/$PAR/1/   ");
        let text_start = 58;
        let text_end = bytes.len() - 1;
        let (_delim, pairs, _end, notes) =
            parse_text(&bytes, 0, text_start, text_end, 10, 50, "FCS3.1")
                .expect("padded TEXT with DATA before it must parse");
        assert_eq!(lookup(&pairs, "$DATATYPE"), Some("F"));
        assert!(!notes.is_empty(), "padding trim is recorded");
        assert!(
            parse_text(&bytes, 0, text_start, text_end, text_start + 2, text_end + 10, "FCS3.1")
                .is_err(),
            "DATA overlapping TEXT must still refuse leniency"
        );
    }

    // ── Sweep 118: weld shapes beyond the crate mirror, exact keys ──

    #[test]
    fn sweep118_empty_value_weld_shapes_unweld() {
        // Empty standard key before a custom keyword, empty custom key
        // before a standard keyword, space-padded standard key, and
        // an empty final pair: every shape the crate-mirror detection
        // missed. The swallowed keyword must come back, the empty
        // value must stay empty, and staging must rebuild canonically
        // (empty written as a space) so the crate never sees the weld.
        for (label, head) in [
            ("standard-before-custom", vec![("$COM", ""), ("CREATOR", "x")]),
            ("custom-before-standard", vec![("TUBE NAME", "")]),
            ("padded-standard", vec![(" $COM", ""), ("CREATOR", "x")]),
        ] {
            let mut pairs = head;
            pairs.extend(seq73x_float_pairs());
            let bytes = synth_raw_fcs("FCS3.1", &pairs, &seq73x_float_data(), &[], false);
            let datasets = inspect_chain(&bytes).expect("welded TEXT inspects");
            assert_eq!(
                lookup(&datasets[0].pairs, "$DATATYPE"),
                Some("F"),
                "{label}: $DATATYPE survives the weld"
            );
            assert!(
                datasets[0]
                    .text_normalisations
                    .iter()
                    .any(|n| n.contains("welded")),
                "{label}: unweld must force a canonical rebuild: {:?}",
                datasets[0].text_normalisations
            );
            let staged = stage_fcs_bytes(&bytes, Path::new("weld.fcs"), 0)
                .expect("welded file stages");
            assert!(staged.staged, "{label}: staging rebuilds");
            assert!(
                !staged.bytes.windows(2).any(|w| w == b"//"),
                "{label}: staged TEXT carries no doubled delimiter to re-weld"
            );
        }
        // Empty final pair: TEXT ends …/$COM// (the synth tail shape).
        // The closing delimiter stays: omitting it would weld $COM
        // into the $ENDDATA value (…/257$COM//), a different shape.
        let bytes = synth_raw_fcs(
            "FCS3.1",
            &seq73x_float_pairs(),
            &seq73x_float_data(),
            b"$COM//",
            false,
        );
        let datasets = inspect_chain(&bytes).expect("empty final pair inspects");
        assert_eq!(lookup(&datasets[0].pairs, "$COM"), Some(""));
        assert_eq!(lookup(&datasets[0].pairs, "$DATATYPE"), Some("F"));
    }

    #[test]
    fn sweep118_weld_unweld_preserves_escaped_values() {
        // An empty $COM (canonical weld) plus a legitimately escaped
        // delimiter in $FIL: split-everywhere destroyed the $FIL
        // value and shifted the pairs after it; token-level unweld
        // keeps it whole.
        let mut pairs = vec![("$COM", ""), ("$FIL", "a/b.fcs")];
        pairs.extend(seq73x_float_pairs());
        let bytes = synth_raw_fcs("FCS3.1", &pairs, &seq73x_float_data(), &[], false);
        let datasets = inspect_chain(&bytes).expect("weld + escaped value inspects");
        assert_eq!(lookup(&datasets[0].pairs, "$FIL"), Some("a/b.fcs"));
        assert_eq!(lookup(&datasets[0].pairs, "$DATATYPE"), Some("F"));
        assert_eq!(lookup(&datasets[0].pairs, "$PAR"), Some("1"));
    }

    #[test]
    fn sweep118_exact_spelling_beats_variant_duplicate() {
        // Both spellings present: the exact one is what the crate's
        // exact-key map decodes with, wherever the variant sits.
        let pairs = bug124_pairs(&[("$BYTEORD", "4,3,2,1"), ("$byteord", "1,2,3,4")]);
        assert_eq!(lookup(&pairs, "$BYTEORD"), Some("4,3,2,1"));
        // No exact spelling: the variant still reads (Bug #124).
        let pairs = bug124_pairs(&[("$byteord", "1,2,3,4")]);
        assert_eq!(lookup(&pairs, "$BYTEORD"), Some("1,2,3,4"));
        // Staging drops the variant beside the exact spelling.
        let pairs = bug124_pairs(&[("$BYTEORD", "4,3,2,1"), ("$byteord", "1,2,3,4")]);
        let (out, notes) = normalise_pairs(&pairs);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].0, "$BYTEORD");
        assert!(notes.iter().any(|n| n.contains("variant")), "notes: {notes:?}");
        // check_datatype likewise: exact $P1B 64 under $DATATYPE I is
        // refused even though a later $p1b 32 would pass.
        let pairs = bug124_pairs(&[
            ("$DATATYPE", "I"),
            ("$PAR", "1"),
            ("$P1B", "64"),
            ("$p1b", "32"),
        ]);
        assert!(check_datatype(&pairs, 0, "FCS3.1").is_err());
    }

    #[test]
    fn sweep118_per_channel_datatype_governs_without_global() {
        // Missing global, per-channel types present: validated per
        // channel (the mask plan already honoured this shape). Tested
        // at FCS 3.2, where $PnDATATYPE is defined (Plane 7 Lane A);
        // pre-3.2 disagreement with a present global is refused there.
        let pairs = bug124_pairs(&[("$PAR", "1"), ("$P1B", "32"), ("$P1DATATYPE", "F")]);
        assert!(check_datatype(&pairs, 0, "FCS3.2").is_ok());
        let pairs = bug124_pairs(&[("$PAR", "1"), ("$P1B", "8"), ("$P1DATATYPE", "A")]);
        assert!(check_datatype(&pairs, 0, "FCS3.2").is_err());
        // ASCII global with every channel overridden: the override governs.
        let pairs = bug124_pairs(&[
            ("$DATATYPE", "A"),
            ("$PAR", "1"),
            ("$P1B", "32"),
            ("$P1DATATYPE", "F"),
        ]);
        assert!(check_datatype(&pairs, 0, "FCS3.2").is_ok());
    }

    // ── Plane 7 Lane A: $PnDATATYPE version gating ─────────────────────
    // Synthetic FCS bytes only (seeded, generated truth read back exact).
    // Per-parameter $PnDATATYPE is an FCS 3.2 keyword; before 3.2 the
    // global $DATATYPE governs. Where the two disagree pre-3.2 the stored
    // bytes are ambiguous — refuse loud, never guess. Where exactly one
    // decoding exists (equal declarations, $Pn-only, global F on an
    // FCS 2.0 header) current behaviour is pinned and documented.

    fn plane7_pairs() -> Vec<(&'static str, &'static str)> {
        vec![
            ("$BYTEORD", "1,2,3,4"),
            ("$MODE", "L"),
            ("$BEGINANALYSIS", "0"),
            ("$ENDANALYSIS", "0"),
            ("$BEGINSTEXT", "0"),
            ("$ENDSTEXT", "0"),
            ("$NEXTDATA", "0"),
        ]
    }

    fn plane7_f32_data(values: &[f32]) -> Vec<u8> {
        values.iter().flat_map(|v| v.to_le_bytes()).collect()
    }

    #[test]
    fn plane7_flow_datatype_pre32_mismatch_refused() {
        // Global I + $P1DATATYPE F (data written as f32) under a pre-3.2
        // header: spec readers decode per global, lenient readers per
        // $PnDATATYPE — refuse naming parameter and expected-vs-found.
        for version in ["FCS2.0", "FCS3.0", "FCS3.1"] {
            let mut pairs = plane7_pairs();
            pairs.extend([
                ("$DATATYPE", "I"),
                ("$PAR", "1"),
                ("$TOT", "2"),
                ("$P1B", "32"),
                ("$P1DATATYPE", "F"),
                ("$P1E", "0,0"),
                ("$P1N", "FS"),
                ("$P1R", "262144"),
            ]);
            let bytes = synth_raw_fcs(version, &pairs, &plane7_f32_data(&[100.5, 200.5]), &[], false);
            let err = read_synth("plane7-pre32-mismatch", &bytes)
                .expect_err("pre-3.2 $PnDATATYPE disagreeing with $DATATYPE must be refused");
            assert!(err.contains("$P1DATATYPE"), "{version} refusal must name $P1DATATYPE: {err}");
            assert!(err.contains(version), "{version} refusal must name the version: {err}");
            assert!(err.contains("\"F\"") && err.contains("\"I\""), "{version} refusal must name expected-vs-found: {err}");
        }
    }

    #[test]
    fn plane7_flow_datatype_pre32_equal_global_reads() {
        // $PnDATATYPE == global pre-3.2: both readings decode identically.
        let mut pairs = plane7_pairs();
        pairs.extend([
            ("$DATATYPE", "F"),
            ("$PAR", "1"),
            ("$TOT", "2"),
            ("$P1B", "32"),
            ("$P1DATATYPE", "F"),
            ("$P1E", "0,0"),
            ("$P1N", "FS"),
            ("$P1R", "262144"),
        ]);
        let bytes = synth_raw_fcs("FCS3.1", &pairs, &plane7_f32_data(&[100.5, 200.5]), &[], false);
        let sample = read_synth("plane7-pre32-equal", &bytes).expect("equal $PnDATATYPE must read");
        assert_eq!(sample.columns[0], vec![100.5, 200.5]);
    }

    #[test]
    fn plane7_flow_datatype_32_mixed_reads_exact() {
        // FCS 3.2 mixed per-parameter types: I16 + F32 + D64 under a
        // global F default — each column read back exact vs generated truth.
        let mut pairs = plane7_pairs();
        pairs.extend([
            ("$DATATYPE", "F"),
            ("$PAR", "3"),
            ("$TOT", "2"),
            ("$P1B", "16"), ("$P1DATATYPE", "I"), ("$P1E", "0,0"), ("$P1N", "FS"), ("$P1R", "65535"),
            ("$P2B", "32"), ("$P2DATATYPE", "F"), ("$P2E", "0,0"), ("$P2N", "FL1"), ("$P2R", "262144"),
            ("$P3B", "64"), ("$P3DATATYPE", "D"), ("$P3E", "0,0"), ("$P3N", "FL2"), ("$P3R", "262144"),
            ("$CYT", "TiterSynthetic"),
        ]);
        let mut data = Vec::new();
        for (i, f, d) in [(7i16, 1.5f32, 100.25f64), (8i16, 2.5f32, 200.75f64)] {
            data.extend_from_slice(&i.to_le_bytes());
            data.extend_from_slice(&f.to_le_bytes());
            data.extend_from_slice(&d.to_le_bytes());
        }
        let bytes = synth_raw_fcs("FCS3.2", &pairs, &data, &[], false);
        let sample = read_synth("plane7-32-mixed", &bytes).expect("FCS 3.2 mixed datatypes must read");
        assert_eq!(sample.version, "FCS3.2");
        assert_eq!(sample.columns[0], vec![7.0, 8.0]);
        assert_eq!(sample.columns[1], vec![1.5, 2.5]);
        assert_eq!(sample.columns[2], vec![100.25, 200.75]);
    }

    #[test]
    fn plane7_flow_datatype_global_float_on_fcs20_pinned() {
        // Pinned interpretation: FCS 2.0 defines only I/A $DATATYPE, but a
        // declared F with $P1B 32 has exactly one decoding (the crate and
        // Titer agree, no width coercion) — reads exact, header aside.
        let mut pairs = plane7_pairs();
        pairs.extend([
            ("$DATATYPE", "F"),
            ("$PAR", "1"),
            ("$TOT", "2"),
            ("$P1B", "32"),
            ("$P1E", "0,0"),
            ("$P1N", "FS"),
            ("$P1R", "262144"),
        ]);
        let bytes = synth_raw_fcs("FCS2.0", &pairs, &plane7_f32_data(&[100.5, 200.5]), &[], false);
        let sample = read_synth("plane7-20-float", &bytes).expect("declared F on FCS2.0 reads (pinned)");
        assert_eq!(sample.columns[0], vec![100.5, 200.5]);
    }

    #[test]
    fn plane7_flow_datatype_f64_bits_under_f_refused() {
        // $DATATYPE F with $P1B 64: F is float32 by definition (64-bit
        // floats are D) — refuse naming $P1B, never coerce the width.
        let mut pairs = plane7_pairs();
        pairs.extend([
            ("$DATATYPE", "F"),
            ("$PAR", "1"),
            ("$TOT", "2"),
            ("$P1B", "64"),
            ("$P1E", "0,0"),
            ("$P1N", "FS"),
            ("$P1R", "262144"),
        ]);
        let data: Vec<u8> = [100.5f64, 200.5].iter().flat_map(|v| v.to_le_bytes()).collect();
        let bytes = synth_raw_fcs("FCS3.1", &pairs, &data, &[], false);
        let err = read_synth("plane7-f64-under-f", &bytes)
            .expect_err("F with $P1B 64 must be refused");
        assert!(err.contains("unsupported data") && err.contains("$P1B") && err.contains("64"), "gate refusal must name $P1B 64: {err}");
    }

    #[test]
    fn plane7_flow_datatype_bitpacked_float_refused_named() {
        // Bit-packed widths are integer-only: F with $P1B 10 must be
        // refused by Titer's gate naming the parameter, not fall through
        // to a downstream decode error.
        let mut pairs = plane7_pairs();
        pairs.extend([
            ("$DATATYPE", "F"),
            ("$PAR", "1"),
            ("$TOT", "2"),
            ("$P1B", "10"),
            ("$P1E", "0,0"),
            ("$P1N", "FS"),
            ("$P1R", "1024"),
        ]);
        let bytes = synth_raw_fcs("FCS3.1", &pairs, &[0xFF, 0x80], &[], false);
        let err = read_synth("plane7-bitpacked-f", &bytes)
            .expect_err("bit-packed float data must be refused");
        assert!(err.contains("bit-packed $P1B"), "gate refusal must name bit-packed $P1B: {err}");
    }

    #[test]
    fn plane7_flow_datatype_lying_width_refused_32() {
        // Regression pin: FCS 3.2 $P1DATATYPE D with $P1B 32 (a lying
        // width) is refused naming the parameter — never coerced to 64.
        let mut pairs = plane7_pairs();
        pairs.extend([
            ("$DATATYPE", "I"),
            ("$PAR", "1"),
            ("$TOT", "2"),
            ("$P1B", "32"),
            ("$P1DATATYPE", "D"),
            ("$P1E", "0,0"),
            ("$P1N", "FS"),
            ("$P1R", "262144"),
        ]);
        let bytes = synth_raw_fcs("FCS3.2", &pairs, &plane7_f32_data(&[100.5, 200.5]), &[], false);
        let err = read_synth("plane7-lying-width", &bytes)
            .expect_err("D with $P1B 32 must be refused");
        assert!(err.contains("$P1B") && err.contains("32"), "refusal must name $P1B 32: {err}");
        assert!(err.contains("$P1DATATYPE"), "refusal must name $P1DATATYPE: {err}");
    }

    #[test]
    fn plane7_flow_datatype_truncated_data_refused() {
        // Pinned: $TOT 2 but DATA holds 1.5 f32 events — the crate
        // refuses loud with exact byte counts (base behaviour, kept).
        let mut pairs = plane7_pairs();
        pairs.extend([
            ("$DATATYPE", "F"),
            ("$PAR", "1"),
            ("$TOT", "2"),
            ("$P1B", "32"),
            ("$P1E", "0,0"),
            ("$P1N", "FS"),
            ("$P1R", "262144"),
        ]);
        let mut data = plane7_f32_data(&[100.5]);
        data.extend_from_slice(&[0x00, 0x00]);
        let bytes = synth_raw_fcs("FCS3.1", &pairs, &data, &[], false);
        let err = read_synth("plane7-truncated", &bytes)
            .expect_err("DATA shorter than $TOT × width must be refused");
        assert!(err.contains("Insufficient data"), "refusal must name the shortfall: {err}");
    }

    // ── Plane 7 Lane B: $PnB/$PnR/$PnS exact-key retrieval ─────────────
    //
    // FCS keywords are case-insensitive and often space-padded (Bug
    // #124), so $P<n>B/$P<n>R/$P<n>S must resolve by exact parameter
    // number under the same folded matching every other reader path
    // uses (`lookup`: exact spelling wins, last occurrence wins within
    // a spelling class) — never the crate's exact-key map alone, which
    // silently zeroes variant-spelled ranges (breaking $PnE
    // linearisation over a present $p1r) and, for $PnB/$PnN, refuses
    // spec-valid files outright. Synthetic files only, generated truth.

    fn p7_base_pairs() -> Vec<(&'static str, &'static str)> {
        vec![
            ("$BYTEORD", "1,2,3,4"), ("$DATATYPE", "F"), ("$MODE", "L"), ("$PAR", "1"),
            ("$TOT", "2"), ("$P1B", "32"), ("$P1N", "FS"), ("$P1R", "262144"),
            ("$P1S", "FITC"), ("$FIL", "probe.fcs"), ("$CYT", "ProbeCyt"),
            ("$BEGINANALYSIS", "0"), ("$ENDANALYSIS", "0"), ("$BEGINSTEXT", "0"),
            ("$ENDSTEXT", "0"), ("$NEXTDATA", "0"),
        ]
    }

    fn p7_swap<'a>(
        pairs: &[(&'a str, &'a str)],
        from: &str,
        key: &'a str,
        val: &'a str,
    ) -> Vec<(&'a str, &'a str)> {
        pairs.iter().map(|(k, v)| if *k == from { (key, val) } else { (*k, *v) }).collect()
    }

    fn p7_dropk<'a>(pairs: &[(&'a str, &'a str)], key: &str) -> Vec<(&'a str, &'a str)> {
        pairs.iter().filter(|(k, _)| *k != key).cloned().collect()
    }

    fn p7_float_data(values: &[f32]) -> Vec<u8> {
        values.iter().flat_map(|v| v.to_le_bytes()).collect()
    }

    fn p7_read(
        name: &str,
        pairs: &[(&str, &str)],
        data: &[u8],
    ) -> Result<ReadFcsSample, String> {
        read_synth(name, &synth_raw_fcs("FCS3.1", pairs, data, &[], false))
    }

    #[test]
    fn plane7_variant_param_keywords_read_exact_values() {
        // Lowercase suffix spellings ($P1b/$p1R/$P1s) with an exact
        // $P1N: the file must open and report ITS OWN bits/range/stain.
        // Base: the crate refuses the file (exact-key $PnB lookup).
        let pairs = p7_swap(&p7_base_pairs(), "$P1B", "$P1b", "32");
        let pairs = p7_swap(&pairs, "$P1R", "$p1R", "262144");
        let pairs = p7_swap(&pairs, "$P1S", "$P1s", "FITC");
        let sample = p7_read("p7-variant", &pairs, &p7_float_data(&[100.0, 200.0]))
            .expect("variant-spelled $PnB/$PnR/$PnS must open");
        assert_eq!(sample.parameters.len(), 1);
        let p = &sample.parameters[0];
        assert_eq!((p.bits, p.range, p.stain.as_deref()), (32, 262144, Some("FITC")));
        assert_eq!(sample.columns[0], vec![100.0, 200.0]);
    }

    #[test]
    fn plane7_padded_param_keyword_names_read_exact_values() {
        // Space-padded keyword NAMES (vendor sloppiness, Bug #124).
        let pairs = p7_swap(&p7_base_pairs(), "$P1B", "$P1B ", "32");
        let pairs = p7_swap(&pairs, "$P1R", " $P1R", "262144");
        let pairs = p7_swap(&pairs, "$P1S", "$P1S ", "FITC");
        let sample = p7_read("p7-padded-keys", &pairs, &p7_float_data(&[100.0, 200.0]))
            .expect("space-padded $Pn keyword names must open");
        let p = &sample.parameters[0];
        assert_eq!((p.bits, p.range, p.stain.as_deref()), (32, 262144, Some("FITC")));
    }

    #[test]
    fn plane7_lowercase_p1n_reads() {
        let pairs = p7_swap(&p7_base_pairs(), "$P1N", "$p1n", "FS");
        let sample = p7_read("p7-lower-n", &pairs, &p7_float_data(&[100.0, 200.0]))
            .expect("lowercase $p1n must open");
        assert_eq!(sample.parameters[0].name, "FS");
        assert_eq!(sample.parameters[0].range, 262144);
    }

    #[test]
    fn plane7_pne_linearises_over_lowercase_pnr() {
        // $PnE linearisation needs $PnR; a present-but-variant $p1r must
        // supply it. Base kept the raw column (510) with a "cannot
        // linearise without a usable $PnR" warning over a file that
        // DOES carry $PnR — wrong data, silently.
        let pairs = p7_swap(&p7_base_pairs(), "$P1R", "$p1r", "1024");
        let mut pairs = pairs;
        pairs.push(("$P1E", "4,0.1024"));
        let sample = p7_read("p7-pne", &pairs, &p7_float_data(&[510.0, 0.0]))
            .expect("the $PnE file must open");
        assert_eq!(sample.parameters[0].range, 1024);
        let expected = 0.1024f64 * 10f64.powf(4.0 * 510.0 / 1024.0);
        let got = sample.columns[0][0] as f64;
        assert!((got - expected).abs() < 0.01, "linearised {got} must equal generated truth {expected}");
        assert!(
            !sample.warnings.iter().any(|w| w.contains("cannot linearise")),
            "no linearisation refusal may stand over a present $PnR: {:?}",
            sample.warnings
        );
    }

    #[test]
    fn plane7_lowercase_fil_cyt_resolve() {
        // $FIL/$CYT variant spellings must not silently fall back to the
        // file stem / no instrument.
        let pairs = p7_swap(&p7_base_pairs(), "$FIL", "$fil", "Dated Sample.fcs");
        let pairs = p7_swap(&pairs, "$CYT", "$cyt", "ProbeCyt");
        let sample = p7_read("p7-filcase", &pairs, &p7_float_data(&[100.0, 200.0]))
            .expect("the $fil/$cyt file must open");
        assert_eq!(sample.name, "Dated Sample.fcs");
        assert_eq!(sample.instrument.as_deref(), Some("ProbeCyt"));
    }
    #[test]
    fn plane7_exact_spelling_wins_over_variant() {
        // Regression pins (pass on base, must keep passing): an exact
        // spelling beats a case variant in either order, and duplicate
        // exact spellings read last-wins — the `lookup` contract.
        let data = p7_float_data(&[100.0, 200.0]);
        let mut g2 = p7_swap(&p7_base_pairs(), "$P1R", "$P1R", "200");
        g2.push(("$p1r", "100"));
        let s = p7_read("p7-g2", &g2, &data).expect("opens");
        assert_eq!(s.parameters[0].range, 200, "exact before variant must win");

        let mut g3 = p7_swap(&p7_base_pairs(), "$P1R", "$p1r", "100");
        g3.push(("$P1R", "200"));
        let s = p7_read("p7-g3", &g3, &data).expect("opens");
        assert_eq!(s.parameters[0].range, 200, "exact after variant must win");

        let mut f = p7_base_pairs();
        f.push(("$P1R", "200"));
        let s = p7_read("p7-f", &f, &data).expect("opens");
        assert_eq!(s.parameters[0].range, 200, "duplicate exact must read last-wins");
    }

    #[test]
    fn plane7_28_params_keep_own_keywords() {
        // Alignment guard: 28 parameters, each with its OWN range/stain
        // (1000+n / S{n}) — no $P1-vs-$P12 bleed, no off-by-one.
        let mut pairs: Vec<(String, String)> = vec![
            ("$BYTEORD".into(), "1,2,3,4".into()),
            ("$DATATYPE".into(), "F".into()),
            ("$MODE".into(), "L".into()),
            ("$PAR".into(), "28".into()),
            ("$TOT".into(), "2".into()),
        ];
        for n in 1..=28 {
            pairs.push((format!("$P{n}B"), "32".into()));
            pairs.push((format!("$P{n}N"), format!("Param{n}")));
            pairs.push((format!("$P{n}R"), format!("{}", 1000 + n)));
            pairs.push((format!("$P{n}S"), format!("S{n}")));
        }
        for k in ["$BEGINANALYSIS", "$ENDANALYSIS", "$BEGINSTEXT", "$ENDSTEXT"] {
            pairs.push((k.into(), "0".into()));
        }
        pairs.push(("$NEXTDATA".into(), "0".into()));
        let borrowed: Vec<(&str, &str)> = pairs.iter().map(|(k, v)| (k.as_str(), v.as_str())).collect();
        let values: Vec<f32> = (0..56).map(|k| k as f32).collect();
        let sample = p7_read("p7-28", &borrowed, &p7_float_data(&values)).expect("28-param file opens");
        assert_eq!(sample.parameters.len(), 28);
        for (i, p) in sample.parameters.iter().enumerate() {
            let n = i + 1;
            assert_eq!(p.name, format!("Param{n}"), "parameter {n} name");
            assert_eq!((p.bits, p.range), (32, 1000 + n), "parameter {n} bits/range");
            assert_eq!(p.stain.as_deref(), Some(format!("S{n}").as_str()), "parameter {n} stain");
        }
    }

    #[test]
    fn plane7_escaped_and_nonascii_stains_survive() {
        // Regression pins: doubled-delimiter escaping (FCS 3.1) and
        // non-ASCII UTF-8 in values read back verbatim.
        let data = p7_float_data(&[100.0, 200.0]);
        let pairs = p7_swap(&p7_base_pairs(), "$P1S", "$P1S", "A/B");
        let s = p7_read("p7-esc", &pairs, &data).expect("opens");
        assert_eq!(s.parameters[0].stain.as_deref(), Some("A/B"));

        let pairs = p7_swap(&p7_base_pairs(), "$P1S", "$P1S", "PE-Cy7™");
        let s = p7_read("p7-uni", &pairs, &data).expect("opens");
        assert_eq!(s.parameters[0].stain.as_deref(), Some("PE-Cy7™"));

        let pairs = p7_swap(&p7_base_pairs(), "$P1N", "$P1N", "FLÜ1");
        let s = p7_read("p7-unin", &pairs, &data).expect("opens");
        assert_eq!(s.parameters[0].name, "FLÜ1");
    }

    #[test]
    fn plane7_missing_p2n_is_loud() {
        // A $PAR=2 file with no $P2N must refuse naming $P2N — never
        // shift $P2's keywords onto a neighbouring parameter.
        let pairs: Vec<(&str, &str)> = vec![
            ("$BYTEORD", "1,2,3,4"), ("$DATATYPE", "F"), ("$MODE", "L"), ("$PAR", "2"),
            ("$TOT", "2"), ("$P1B", "32"), ("$P1N", "FS"), ("$P1R", "111"),
            ("$P2B", "32"), ("$P2R", "222"), ("$BEGINANALYSIS", "0"), ("$ENDANALYSIS", "0"),
            ("$BEGINSTEXT", "0"), ("$ENDSTEXT", "0"), ("$NEXTDATA", "0"),
        ];
        let err = p7_read("p7-gap", &pairs, &p7_float_data(&[1.0, 2.0, 3.0, 4.0]))
            .expect_err("a missing $P2N must be refused");
        assert!(err.contains("$P2N"), "refusal must name $P2N: {err}");
    }

    #[test]
    fn plane7_nonnumeric_pnr_warns() {
        // Present-but-unparseable $PnR: range reads unknown (0, dropped
        // downstream) WITH a warning naming the keyword and value —
        // never a silent zero.
        let pairs = p7_swap(&p7_base_pairs(), "$P1R", "$P1R", "big");
        let s = p7_read("p7-bad-r", &pairs, &p7_float_data(&[100.0, 200.0])).expect("opens");
        assert_eq!(s.parameters[0].range, 0);
        assert!(
            s.warnings.iter().any(|w| w.contains("$P1R") && w.contains("big")),
            "the $P1R warning must name keyword and value: {:?}",
            s.warnings
        );
    }

    #[test]
    fn plane7_padded_values_whitespace_stain_and_missing() {
        // Regression pins: space-padded VALUES trim-read; a
        // whitespace-only stain is no stain; missing $PnR/$PnS read
        // unknown without inventing values; junk $P0 keywords never
        // land on parameter 1.
        let data = p7_float_data(&[100.0, 200.0]);

        let pairs = p7_swap(&p7_base_pairs(), "$P1B", "$P1B", " 32 ");
        let pairs = p7_swap(&pairs, "$P1R", "$P1R", " 262144");
        let pairs = p7_swap(&pairs, "$P1S", "$P1S", " FITC ");
        let s = p7_read("p7-padval", &pairs, &data).expect("opens");
        let p = &s.parameters[0];
        assert_eq!((p.bits, p.range, p.stain.as_deref()), (32, 262144, Some("FITC")));

        let pairs = p7_swap(&p7_base_pairs(), "$P1S", "$P1S", "   ");
        let s = p7_read("p7-ws", &pairs, &data).expect("opens");
        assert_eq!(s.parameters[0].stain, None);

        let pairs = p7_dropk(&p7_dropk(&p7_base_pairs(), "$P1R"), "$P1S");
        let s = p7_read("p7-miss", &pairs, &data).expect("opens");
        let p = &s.parameters[0];
        assert_eq!((p.bits, p.range, p.stain.as_deref()), (32, 0, None));

        let mut pairs = vec![("$P0B", "8"), ("$P0R", "999")];
        pairs.extend(p7_base_pairs());
        let s = p7_read("p7-junk0", &pairs, &data).expect("opens");
        let p = &s.parameters[0];
        assert_eq!((p.bits, p.range, p.stain.as_deref()), (32, 262144, Some("FITC")));
    }
    #[test]
    fn sweep131_check_datatype_lowest_param_first_and_type_only_channels() {
        // Two bad widths: the refusal deterministically names the
        // lowest parameter, whatever order the pairs arrive in.
        for pairs in [
            bug124_pairs(&[("$DATATYPE", "I"), ("$PAR", "2"), ("$P2B", "24"), ("$P1B", "8")]),
            bug124_pairs(&[("$DATATYPE", "I"), ("$PAR", "2"), ("$P1B", "8"), ("$P2B", "24")]),
        ] {
            let err = check_datatype(&pairs, 0, "FCS3.1").expect_err("bad widths refused");
            assert!(err.contains("$P1B"), "lowest param named first: {err}");
        }
        // A $PnDATATYPE with no $PnB is still validated.
        let pairs = bug124_pairs(&[("$PAR", "1"), ("$P1DATATYPE", "A")]);
        assert!(check_datatype(&pairs, 0, "FCS3.2").is_err(), "type-only ASCII channel refused");
        // ASCII global with $PAR but no $PnB anywhere refuses too.
        let pairs = bug124_pairs(&[("$DATATYPE", "A"), ("$PAR", "3")]);
        let err = check_datatype(&pairs, 0, "FCS3.1").expect_err("ASCII global refused");
        assert!(err.contains("ASCII"), "{err}");
    }
}

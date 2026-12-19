// FlowJo track, seq 441 (F1a): the columnar event store (Rust side).
//
// Events live here, in Rust — never in the TS heap, never in the `.hlx`
// JSON, never in an MCP snapshot. One sample is one set of columns: a
// `Vec<f32>` per parameter, columnar, so a later lane can hand one parameter
// to a gate, a transform or a stats pass without touching the others. f32,
// not f64: FCS data is natively float32 (or narrower), so f32 halves the
// memory of JS numbers and matches the file — 1M events × 40 parameters is
// 160 MB as f32. The TS side (`src/flow/store.ts`) holds only references
// (sample ids) + metadata, and mirrors this interface; `TauriFlowStore`
// there is the thin invoke client over the commands below.
//
// ── Storage decision: in-memory columnar, file-backed load ──────────────
// This is NOT mmap (yet). The `.tfcs` sidecar the file loader reads is
// column-major contiguous f32 (see `SIDECAR_*` below), so swapping the
// `fs::read` for a memmap2 mapping later is mechanical — one column is one
// contiguous run — but F1a takes no new crates.io dependency and no
// alignment/lifetime machinery for a gain that only matters past RAM.
// What the file load buys today: a saved project reloads its samples from
// the sidecar without re-parsing the FCS file (the FCS reader lane owns
// parsing and calls `flow_load_sample` with parsed columns).
//
// ── Lifecycle / memory pressure ──────────────────────────────────────────
// One global `FlowStore` (Tauri managed state), one byte budget (default
// 512 MiB, `TITER_FLOW_STORE_BUDGET_MB` overrides). Loading past the budget
// unloads the least-recently-used sample(s); unloading drops the columns
// only — the sample's `.hlx` reference (file path + metadata) is untouched,
// so the sample reloads from its file on demand. Every read refreshes the
// sample's recency, so a sample in active use is never the eviction victim.
//
// ── Commands (the store API contract; `src/flow/store.ts` documents it) ──
//   flow_load_sample(sample_id, param_names, columns, name?, source_path?)
//   flow_load_sample_file(sample_id, path, param_names, name?, source_path?)
//   flow_get_column(sample_id, param) -> Vec<f32> | null
//   flow_get_base_column(sample_id, param) -> Vec<f32> | null
//   flow_list_samples() -> Vec<FlowSampleInfo>
//   flow_unload_sample(sample_id) -> bool
//   flow_sample_stats(sample_id) -> FlowSampleStats | null
//   flow_store_status() -> FlowStoreStatus
//   flow_apply_compensation(sample_id, fluorochromes, matrix, source)
//     -> FlowCompensationState  (F2a, seq 447)
//   flow_get_compensation(sample_id) -> FlowCompensationState | null
//   flow_clear_compensation(sample_id) -> bool
//
// ── Compensation (F2a, seq 447) ──────────────────────────────────────────
// Compensation is the inverse of the spillover matrix, multiplied per
// event as a row vector: compensated = observed x S^-1 (FCS/FlowJo
// rows are source fluorochromes, columns are detectors). The raw columns
// are never mutated: applying materialises a compensated copy of the
// fluorochrome columns only, so re-applying with an edited matrix
// recomputes from raw (never double compensation) and clearing drops the
// copy. Channels outside the fluorochrome list pass through unchanged
// (FCS 3.1 sparse-matrix guidance: height vs area). The inverse is f64
// Gauss-Jordan with partial pivoting — the same algorithm as
// `src/flow/compensation.ts`, so the two sides agree to f32 rounding.
// `FlowSampleInfo.bytes` counts the compensated copy on top of the raw.
//
// ── Transforms (F2b, seq 448; #117, seq 594) ─────────────────────────
// A transform runs over the BASE column (compensated when active, else
// raw) into a separate display-layer copy — raw → compensate →
// transform — so the raw columns stay strictly immutable, re-applying
// a transform recomputes from the base (never composes), and
// compensation apply/clear recomputes every transformed column from
// the new base. `FlowSampleInfo.bytes` counts the transformed copy on
// top of raw (+ compensated, when active).

use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;
use std::time::Instant;

/// Default memory budget: 512 MiB of event columns across all samples.
pub const FLOW_STORE_DEFAULT_BUDGET_BYTES: u64 = 512 * 1024 * 1024;

/// Bytes per event value: f32.
const BYTES_PER_VALUE: u64 = 4;

/// The Titer sidecar format (`.tfcs`): a little-endian column-major dump of
/// one sample's columns, so a saved project reloads without re-parsing FCS.
///   bytes 0..4    magic "TFCS"
///   bytes 4..8    u32 LE parameter count
///   bytes 8..12   u32 LE event count
///   bytes 12..    param_count × event_count f32 LE, column-major
///                   (all of parameter 0, then all of parameter 1, …)
/// The layout is deliberately mmap-shaped: each column is one contiguous
/// run, so a future memmap2 load maps the file and slices per column.
const SIDECAR_MAGIC: &[u8; 4] = b"TFCS";
const SIDECAR_HEADER_LEN: usize = 12;

/// Largest single file the flow reader / sidecar loader will read into
/// RAM (BUG-REPORT #125): FCS files are legitimately large, but an
/// unbounded `fs::read` lets a crafted path OOM the app — the size is
/// checked from metadata first, so the bytes are never read.
pub(crate) const MAX_FLOW_FILE_BYTES: u64 = 2 * 1024 * 1024 * 1024;

/// Refuse a file whose metadata length is over `max_bytes` — the caller
/// never reads a byte of it. `what` names the file kind in the error.
pub(crate) fn check_file_size(len: u64, max_bytes: u64, what: &str) -> Result<(), String> {
    if len > max_bytes {
        return Err(format!(
            "The {what} file is {len} bytes, over the {max_bytes} byte limit — refusing to read it into memory."
        ));
    }
    Ok(())
}

/// Read a whole file, capped: the metadata length is checked first, so
/// an over-limit file is refused without reading it.
pub(crate) fn read_file_capped(path: &Path, max_bytes: u64, what: &str) -> Result<Vec<u8>, String> {
    let display = path.display();
    let len = std::fs::metadata(path).map_err(|e| format!("Cannot read {what} file “{display}”: {e}"))?.len();
    check_file_size(len, max_bytes, what)?;
    std::fs::read(path).map_err(|e| format!("Cannot read {what} file “{display}”: {e}"))
}

/// Refuse any sidecar path that is not a `.tfcs` file (BUG-REPORT #125):
/// `flow_load_sample_file` reads the file straight into RAM and parses
/// it as columns — without this gate it would read an arbitrary file.
pub(crate) fn check_tfcs_extension(path: &str) -> Result<(), String> {
    let is_tfcs = Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("tfcs"))
        .unwrap_or(false);
    if is_tfcs {
        Ok(())
    } else {
        Err(format!(
            "“{path}” is not a .tfcs sidecar file — flow_load_sample_file only reads .tfcs files."
        ))
    }
}

/// One parameter's stats: min/max/mean over its finite values. `count` is
/// the finite count; min/max/mean are null when the parameter has no finite
/// value.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FlowParamStats {
    pub name: String,
    pub count: usize,
    pub min: Option<f32>,
    pub max: Option<f32>,
    pub mean: Option<f32>,
}

/// A sample's stats: its event count plus one entry per parameter.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FlowSampleStats {
    pub sample_id: String,
    pub event_count: usize,
    pub params: Vec<FlowParamStats>,
}

/// An export snapshot plus the named READABLE columns captured under
/// the same lock — the export's gate mask must evaluate over exactly
/// the sample state the writer writes, never a second read that a
/// concurrent compensation apply can move between the two.
pub(crate) type FlowExportSnapshotWithReadable =
    (Vec<String>, Vec<Vec<f32>>, usize, FlowCompensationState, HashMap<String, Vec<f32>>);
#[cfg(test)]
type ReadableColumns = (Vec<String>, Vec<Vec<f32>>, usize);

/// A loaded sample, as the store reports it: identity + metadata only.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FlowSampleInfo {
    pub sample_id: String,
    pub name: String,
    pub event_count: usize,
    pub parameter_count: usize,
    pub bytes: u64,
    pub source_path: Option<String>,
}

/// Store-wide memory state.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FlowStoreStatus {
    pub samples: usize,
    pub bytes: u64,
    pub budget_bytes: u64,
}

/// A sample's compensation state, as the store reports it (F2a, seq 447).
/// `spillover` is the matrix as applied (the editable source of truth);
/// `inverse` is the matrix actually multiplied. After clearing, the last
/// matrix is kept with `applied: false`.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FlowCompensationState {
    pub fluorochromes: Vec<String>,
    pub spillover: Vec<Vec<f64>>,
    pub inverse: Vec<Vec<f64>>,
    pub source: String,
    pub applied: bool,
}

/// The unapplied state for a sample that never had compensation.
fn unapplied_compensation_state() -> FlowCompensationState {
    FlowCompensationState { fluorochromes: vec![], spillover: vec![], inverse: vec![], source: "file".to_string(), applied: false }
}

/// The compensated fluorochrome columns: one `Vec<f32>` per fluorochrome,
/// in `fluorochromes` order, materialised from the raw columns on apply.
#[derive(Debug)]
struct Compensated {
    fluorochromes: Vec<String>,
    columns: Vec<Vec<f32>>,
}

/// A transform applied to one parameter, stored replayably (#117, seq
/// 594): the kind + resolved numbers, so the display column can be
/// recomputed from the current base (compensated, else raw) whenever
/// compensation changes — the raw columns are never mutated.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct StoredTransform {
    pub param: String,
    pub kind: String,
    pub t: f64,
    pub w: f64,
    pub m: f64,
    pub a: f64,
    pub base: f64,
    pub floor: f64,
    /// Gate-coordinate convention (1 legacy, 2 current) — replayed
    /// through `resolve_stored` so recomputes after compensation
    /// changes keep the convention the transform was applied under.
    pub convention: u8,
}

/// Resolve a stored transform back into the math (`flow_transform.rs`
/// owns the validation; a spec that passed `apply_transform` resolves).
fn resolve_stored(spec: &StoredTransform) -> Result<crate::flow_transform::ResolvedTransform, String> {
    crate::flow_transform::resolve_transform(
        &spec.kind,
        &serde_json::json!({
            "T": spec.t, "W": spec.w, "M": spec.m, "A": spec.a,
            "base": spec.base, "floor": spec.floor, "convention": spec.convention,
        }),
    )
}

/// The transformed columns: one `Vec<f32>` per transformed parameter,
/// in `params` order (parallel to `LoadedSample::transforms`),
/// materialised from the BASE column (compensated when active, else
/// raw) on apply and recomputed on compensation apply/clear.
#[derive(Debug)]
struct Transformed {
    params: Vec<String>,
    columns: Vec<Vec<f32>>,
}

/// One loaded sample: its columns, in `param_names` order.
#[derive(Debug)]
struct LoadedSample {
    info: FlowSampleInfo,
    param_names: Vec<String>,
    columns: Vec<Vec<f32>>,
    compensated: Option<Compensated>,
    compensation: FlowCompensationState,
    /// The transforms applied per parameter, as replayable specs (#117).
    transforms: Vec<StoredTransform>,
    /// The transformed display-layer columns, or None when no parameter
    /// carries a transform.
    transformed: Option<Transformed>,
    last_used: Instant,
}

impl LoadedSample {
    /// The column a transform reads: the compensated copy for a
    /// compensated fluorochrome, the raw column for everything else.
    /// Never a transformed column — a transform always recomputes from
    /// this base, so it can never compose on its own output.
    fn base_column(&self, index: usize) -> &[f32] {
        if let Some(compensated) = &self.compensated {
            if let Some(at) = compensated.fluorochromes.iter().position(|f| f == &self.param_names[index]) {
                return &compensated.columns[at];
            }
        }
        &self.columns[index]
    }

    /// The column a reader sees: the transformed copy for a transformed
    /// parameter, the compensated copy for a compensated fluorochrome,
    /// the raw column for everything else (raw → compensate → transform).
    fn readable_column(&self, index: usize) -> &[f32] {
        if let Some(transformed) = &self.transformed {
            if let Some(at) = transformed.params.iter().position(|p| p == &self.param_names[index]) {
                return &transformed.columns[at];
            }
        }
        self.base_column(index)
    }

    /// Recompute every transformed column from its current base column
    /// (#117): called whenever compensation is applied or cleared, so a
    /// transform survives a matrix edit instead of going stale — and the
    /// raw columns are never the transform's input.
    fn recompute_transformed(&mut self) -> Result<(), String> {
        if self.transformed.is_none() {
            return Ok(());
        }
        // Compute the fresh columns first (immutable borrows only), then
        // swap them in — the base and the display layer are separate
        // borrows of `self` and cannot be held at once.
        let mut fresh: Vec<Vec<f32>> = Vec::with_capacity(self.transforms.len());
        for (i, spec) in self.transforms.iter().enumerate() {
            let Some(index) = self.param_names.iter().position(|n| n == &spec.param) else {
                // Parameter names are fixed at load, so this cannot
                // happen — keep the old column (and the lengths aligned)
                // rather than shifting every later parameter's column.
                fresh.push(self.transformed.as_ref().map(|t| t.columns[i].clone()).unwrap_or_default());
                continue;
            };
            let resolved = resolve_stored(spec)?;
            let base = self.base_column(index);
            fresh.push(
                base.iter()
                    .map(|v| {
                        if v.is_finite() {
                            crate::flow_transform::transform_value(&resolved, *v as f64) as f32
                        } else {
                            *v
                        }
                    })
                    .collect(),
            );
        }
        if let Some(transformed) = &mut self.transformed {
            transformed.columns = fresh;
        }
        Ok(())
    }
}

/// The event store: all loaded samples + their byte budget. Held in Tauri
/// managed state (`main.rs`); every command locks it briefly — columns are
/// cloned out on read, so no lock is held across IPC.
#[derive(Debug)]
pub struct FlowStore {
    samples: Mutex<FlowStoreInner>,
}

#[derive(Debug)]
struct FlowStoreInner {
    samples: HashMap<String, LoadedSample>,
    // Eviction removes event data while project sheets may still refer to
    // the ID. Keep each imported ID's source path for the life of the
    // store: re-importing the SAME file under its ID is the save/reopen
    // reload (FCS Lane C) and must succeed once evicted/unloaded, while
    // a DIFFERENT file under a reserved ID would silently repoint every
    // sheet/gate/graph that names it and stays refused.
    imported_ids: HashMap<String, (String, usize)>,
    bytes: u64,
    budget_bytes: u64,
}

impl Default for FlowStore {
    fn default() -> Self {
        Self::with_budget(read_budget_bytes())
    }
}

impl FlowStoreInner {
    /// Evict least-recently-used samples until the store fits its budget.
    /// The loop always leaves at least the `keep_id` sample behind.
    fn evict_lru_until_fit(&mut self, keep_id: &str) {
        while self.bytes > self.budget_bytes && self.samples.len() > 1 {
            let lru = self
                .samples
                .iter()
                .filter(|(id, _)| id.as_str() != keep_id)
                .min_by_key(|(_, s)| s.last_used)
                .map(|(id, _)| id.clone());
            match lru {
                Some(id) => {
                    if let Some(evicted) = self.samples.remove(&id) {
                        self.bytes -= evicted.info.bytes;
                    }
                }
                None => break,
            }
        }
    }
}

impl FlowStore {
    pub fn with_budget(budget_bytes: u64) -> Self {
        Self {
            samples: Mutex::new(FlowStoreInner {
                samples: HashMap::new(),
                imported_ids: HashMap::new(),
                bytes: 0,
                budget_bytes: if budget_bytes > 0 { budget_bytes } else { FLOW_STORE_DEFAULT_BUDGET_BYTES },
            }),
        }
    }

    /// Insert (or replace) a sample's columns, evicting least-recently-used
    /// samples until the store fits its budget — never the sample just loaded.
    pub(crate) fn insert(
        &self,
        sample_id: &str,
        name: Option<String>,
        source_path: Option<String>,
        param_names: Vec<String>,
        columns: Vec<Vec<f32>>,
    ) -> Result<FlowSampleInfo, String> {
        self.insert_sample(sample_id, name, source_path, 0, param_names, columns, false)
    }

    /// An FCS import creates a new sample shared by all project windows.
    pub(crate) fn insert_import(
        &self,
        sample_id: &str,
        name: String,
        source_path: String,
        dataset: usize,
        param_names: Vec<String>,
        columns: Vec<Vec<f32>>,
    ) -> Result<FlowSampleInfo, String> {
        self.insert_sample(sample_id, Some(name), Some(source_path), dataset, param_names, columns, true)
    }

    #[allow(clippy::too_many_arguments)] // sample identity + payload, one call site family
    fn insert_sample(
        &self,
        sample_id: &str,
        name: Option<String>,
        source_path: Option<String>,
        dataset: usize,
        param_names: Vec<String>,
        columns: Vec<Vec<f32>>,
        importing: bool,
    ) -> Result<FlowSampleInfo, String> {
        if sample_id.is_empty() {
            return Err("A flow sample needs an id.".to_string());
        }
        if param_names.is_empty() {
            return Err(format!("Sample “{sample_id}” has no parameters."));
        }
        if columns.len() != param_names.len() {
            return Err(format!(
                "Sample “{sample_id}” has {} columns for {} parameters.",
                columns.len(),
                param_names.len()
            ));
        }
        if param_names.iter().collect::<std::collections::HashSet<_>>().len() != param_names.len() {
            return Err(format!("Sample “{sample_id}” repeats a parameter name."));
        }
        let event_count = columns.first().map(|c| c.len()).unwrap_or(0);
        if columns.iter().any(|c| c.len() != event_count) {
            return Err(format!("Sample “{sample_id}” has columns of different lengths."));
        }
        let bytes = event_count as u64 * param_names.len() as u64 * BYTES_PER_VALUE;
        let mut inner = self.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
        if importing {
            if inner.samples.contains_key(sample_id) {
                return Err(format!("Sample “{sample_id}” is already loaded. Choose a different sample ID."));
            }
            if let Some((holder, holder_dataset)) = inner.imported_ids.get(sample_id) {
                let incoming = source_path.as_deref().unwrap_or_default();
                // Same path is not the same sample: a chained file's
                // later dataset under a reserved ID would repoint
                // every sheet/gate at different events (sweep 142).
                let same_file = *holder_dataset == dataset
                    && match (
                        std::fs::canonicalize(holder).ok(),
                        std::fs::canonicalize(incoming).ok(),
                    ) {
                        (Some(a), Some(b)) => a == b,
                        _ => holder == incoming,
                    };
                if !same_file {
                    return Err(format!("Sample “{sample_id}” was already imported in this session from a different file. Choose a different sample ID."));
                }
                // Same file, not currently loaded (evicted/unloaded, or
                // a reopened project): the reload lands under its ID.
            } else {
                inner.imported_ids.insert(
                    sample_id.to_string(),
                    (source_path.clone().unwrap_or_default(), dataset),
                );
            }
        }
        if let Some(old) = inner.samples.remove(sample_id) {
            inner.bytes -= old.info.bytes;
        }
        let info = FlowSampleInfo {
            sample_id: sample_id.to_string(),
            name: name.unwrap_or_else(|| sample_id.to_string()),
            event_count,
            parameter_count: param_names.len(),
            bytes,
            source_path,
        };
        inner.samples.insert(
            sample_id.to_string(),
            LoadedSample {
                info: info.clone(),
                param_names,
                columns,
                compensated: None,
                compensation: unapplied_compensation_state(),
                transforms: vec![],
                transformed: None,
                last_used: Instant::now(),
            },
        );
        inner.bytes += bytes;
        // Evict least-recently-used samples until the store fits its budget.
        // The loop always leaves at least the sample just loaded behind.
        inner.evict_lru_until_fit(sample_id);
        Ok(info)
    }

    /// Transform one parameter's column (seq 448, F2b; #117, seq 594):
    /// the transform runs over the BASE column (compensated when
    /// active, else raw) into a fresh display-layer copy — the raw
    /// columns are never mutated. `spec` is the replayable record of
    /// the transform, so compensation apply/clear recomputes the display
    /// column from the new base; re-applying the same parameter
    /// recomputes from the base instead of composing. Non-finite values
    /// are left alone (the transform is undefined there, and a NaN must
    /// not become a display value). Returns the event count plus the
    /// before/after stats of the parameter (`before` describes the base
    /// column, `after` the transformed one). `pub(crate)`: the transform
    /// lane (`flow_transform.rs`) resolves the transform into `spec`
    /// and calls this.
    pub(crate) fn apply_transform(
        &self,
        sample_id: &str,
        param: &str,
        spec: &StoredTransform,
    ) -> Result<(usize, FlowParamStats, FlowParamStats), String> {
        let resolved = resolve_stored(spec)?;
        let mut inner = self.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
        let result = {
            // Split borrows (see apply_compensation): `sample` borrows
            // `samples` while `bytes` is a separate borrow (E0499).
            let FlowStoreInner { samples, bytes, .. } = &mut *inner;
            let Some(sample) = samples.get_mut(sample_id) else {
                return Err(format!("flow store: sample “{sample_id}” is not loaded"));
            };
            let Some(index) = sample.param_names.iter().position(|n| n == param) else {
                return Err(format!(
                    "flow store: sample “{sample_id}” has no parameter “{param}” (unknown parameter)"
                ));
            };
            let before = param_stats(param, sample.base_column(index));
            let column: Vec<f32> = sample
                .base_column(index)
                .iter()
                .map(|v| {
                    if v.is_finite() {
                        crate::flow_transform::transform_value(&resolved, *v as f64) as f32
                    } else {
                        *v
                    }
                })
                .collect();
            let after = param_stats(param, &column);
            // The stored spec names the parameter it was applied to, whatever
            // the caller put in `spec.param` — the record is the store's.
            let mut stored = spec.clone();
            stored.param = param.to_string();
            match sample.transforms.iter().position(|t| t.param == param) {
                Some(at) => {
                    sample.transforms[at] = stored;
                    if let Some(transformed) = &mut sample.transformed {
                        transformed.columns[at] = column;
                    }
                }
                None => {
                    sample.transforms.push(stored);
                    match &mut sample.transformed {
                        Some(transformed) => {
                            transformed.params.push(param.to_string());
                            transformed.columns.push(column);
                        }
                        None => {
                            sample.transformed = Some(Transformed { params: vec![param.to_string()], columns: vec![column] });
                        }
                    }
                    let new_bytes = sample.info.event_count as u64 * BYTES_PER_VALUE;
                    sample.info.bytes += new_bytes;
                    *bytes += new_bytes;
                }
            }
            let event_count = sample.info.event_count;
            sample.last_used = Instant::now();
            (event_count, before, after)
        };
        // A first transform per parameter charges a fresh transformed
        // column on top of the raw columns, so run the same LRU eviction
        // loop insert() and apply_compensation() run (#135) — never the
        // sample just transformed.
        inner.evict_lru_until_fit(sample_id);
        Ok(result)
    }

    fn touch(&self, sample_id: &str) {
        if let Ok(mut inner) = self.samples.lock() {
            if let Some(sample) = inner.samples.get_mut(sample_id) {
                sample.last_used = Instant::now();
            }
        }
    }

    /// Apply a spillover matrix to a loaded sample (F2a, seq 447):
    /// materialise the compensated fluorochrome columns from the RAW
    /// columns (never from an already-compensated copy), charge their
    /// bytes, and record the state. Re-applying with an edited matrix
    /// recomputes from raw. `source` is "file" | "csv" | "manual".
    pub(crate) fn apply_compensation(
        &self,
        sample_id: &str,
        fluorochromes: Vec<String>,
        matrix: Vec<Vec<f64>>,
        source: String,
    ) -> Result<FlowCompensationState, String> {
        let mut inner = self.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
        let state = {
            // Split borrows: `sample` borrows `samples` while `bytes` is a
            // separate borrow, so charging bytes alongside the sample edit
            // is not a double mutable borrow of `inner` (E0499).
            let FlowStoreInner { samples, bytes, .. } = &mut *inner;
            let Some(sample) = samples.get_mut(sample_id) else {
                return Err(format!("flow store: sample “{sample_id}” is not loaded"));
            };
            validate_spillover(&fluorochromes, &matrix, &sample.param_names)?;
            let inverse = invert_matrix(&matrix)?;
            let compensated_columns =
                compensate_fluorochrome_columns(&sample.columns, &sample.param_names, &fluorochromes, &inverse)?;
            if let Some(old) = &sample.compensated {
                let old_bytes = sample.info.event_count as u64 * old.fluorochromes.len() as u64 * BYTES_PER_VALUE;
                *bytes -= old_bytes;
                sample.info.bytes -= old_bytes;
            }
            let new_bytes = sample.info.event_count as u64 * fluorochromes.len() as u64 * BYTES_PER_VALUE;
            sample.compensated =
                Some(Compensated { fluorochromes: fluorochromes.clone(), columns: compensated_columns });
            sample.compensation =
                FlowCompensationState { fluorochromes, spillover: matrix, inverse, source, applied: true };
            // The base changed: every transformed column recomputes from the
            // new compensated columns (#117) — the byte count is unchanged
            // (same parameters transformed, same lengths).
            sample.recompute_transformed()?;
            sample.info.bytes += new_bytes;
            *bytes += new_bytes;
            sample.last_used = Instant::now();
            sample.compensation.clone()
        };
        // #135: compensation charges new bytes on top of the raw columns,
        // so run the same LRU eviction loop insert() runs — never the
        // sample just compensated.
        inner.evict_lru_until_fit(sample_id);
        Ok(state)
    }

    /// A sample's compensation state, or None when it isn't loaded.
    pub(crate) fn get_compensation(&self, sample_id: &str) -> Result<Option<FlowCompensationState>, String> {
        let state = {
            let inner = self.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
            inner.samples.get(sample_id).map(|s| s.compensation.clone())
        };
        // Every read refreshes the sample's recency (see the header
        // contract): touch after the guard drops — touch locks
        // internally, like flow_get_column does.
        if state.is_some() {
            self.touch(sample_id);
        }
        Ok(state)
    }

    /// The source path of the sample holding `sample_id`, if it is still
    /// loaded. `None` when the id is free — or when its sample was
    /// evicted: the id stays reserved for the session, but the path it
    /// came from is gone with the data, so the caller cannot prove the
    /// holder is a different file and must keep the plain id (see
    /// `import_fcs_sample`'s stem-collision disambiguation).
    pub(crate) fn loaded_sample_source_path(&self, sample_id: &str) -> Option<String> {
        let inner = self.samples.lock().ok()?;
        inner.samples.get(sample_id).and_then(|s| s.info.source_path.clone())
    }

    /// The sample's READABLE columns (seq 450, F3): compensated +
    /// transformed, the same values the plot shows — cloned out, with the
    /// parameter names and the event count. The gating engine
    /// (`flow_gating.rs`) evaluates on these, never on raw columns, so a
    /// gate drawn on a logicle axis selects exactly the events the plot
    /// shows inside it. `pub(crate)`: the engine is the only caller.
    #[cfg(test)]
    pub(crate) fn readable_columns(
        &self,
        sample_id: &str,
    ) -> Result<ReadableColumns, String> {
        let result = {
            let inner = self.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
            let Some(sample) = inner.samples.get(sample_id) else {
                return Err(format!("flow store: sample “{sample_id}” is not loaded"));
            };
            let event_count = sample.info.event_count;
            let columns = sample
                .param_names
                .iter()
                .enumerate()
                .map(|(i, _)| sample.readable_column(i).to_vec())
                .collect();
            (sample.param_names.clone(), columns, event_count)
        };
        // Every read refreshes the sample's recency (see the header
        // contract): touch after the guard drops — touch locks
        // internally, like flow_get_column does — so a sample being
        // actively gated is never the eviction victim.
        self.touch(sample_id);
        Ok(result)
    }

    /// Only the named READABLE columns (B-20): cloned out under one
    /// brief lock, with the event count — names the sample does not
    /// have are skipped (the gating engine refuses them itself, with
    /// its own error). The gating engine asks only for the parameters
    /// its predicates reference, so a gate edit on a 40-parameter
    /// sample no longer clones every column under the store lock;
    /// `readable_columns` above still serves callers that need all.
    /// `pub(crate)`: the engine is the only caller.
    pub(crate) fn readable_named_columns(
        &self,
        sample_id: &str,
        names: &[String],
    ) -> Result<(HashMap<String, Vec<f32>>, usize), String> {
        let result = {
            let inner = self.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
            let Some(sample) = inner.samples.get(sample_id) else {
                return Err(format!("flow store: sample “{sample_id}” is not loaded"));
            };
            let mut columns = HashMap::with_capacity(names.len());
            for name in names {
                if let Some(at) = sample.param_names.iter().position(|n| n == name) {
                    columns.entry(name.clone()).or_insert_with(|| sample.readable_column(at).to_vec());
                }
            }
            (columns, sample.info.event_count)
        };
        // Touch after the guard drops, as `readable_columns` does: an
        // actively gated sample is never the eviction victim.
        self.touch(sample_id);
        Ok(result)
    }

    /// The sample's EXPORT snapshot plus the named readable columns, all cloned
    /// under ONE lock acquisition: the base columns the writer writes
    /// and the readable columns the gate mask evaluates over are the
    /// same sample state, so a compensation applied concurrently
    /// cannot split the export across two states. Names the sample
    /// does not have are skipped (the gating engine refuses them).
    pub(crate) fn export_snapshot_with_readable(
        &self,
        sample_id: &str,
        readable_names: &[String],
    ) -> Result<FlowExportSnapshotWithReadable, String> {
        let result = {
            let inner = self.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
            let Some(sample) = inner.samples.get(sample_id) else {
                return Err(format!("flow store: sample “{sample_id}” is not loaded"));
            };
            let event_count = sample.info.event_count;
            let columns = sample
                .param_names
                .iter()
                .enumerate()
                .map(|(i, _)| sample.base_column(i).to_vec())
                .collect();
            let mut readable = HashMap::with_capacity(readable_names.len());
            for name in readable_names {
                if let Some(at) = sample.param_names.iter().position(|n| n == name) {
                    readable.entry(name.clone()).or_insert_with(|| sample.readable_column(at).to_vec());
                }
            }
            (
                sample.param_names.clone(),
                columns,
                event_count,
                sample.compensation.clone(),
                readable,
            )
        };
        // Every read refreshes the sample's recency (see the header
        // contract): touch after the guard drops — touch locks
        // internally, like flow_get_column does — so a sample being
        // actively exported is never the eviction victim.
        self.touch(sample_id);
        Ok(result)
    }

    /// Drop a sample's compensated copy (readable columns revert to raw)
    /// and keep the last matrix in the state with `applied: false`.
    /// False when the sample isn't loaded.
    pub(crate) fn clear_compensation(&self, sample_id: &str) -> Result<bool, String> {
        let mut inner = self.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
        // Split borrows (see apply_compensation): `sample` borrows
        // `samples` while `bytes` is a separate borrow (E0499).
        let FlowStoreInner { samples, bytes, .. } = &mut *inner;
        let Some(sample) = samples.get_mut(sample_id) else {
            return Ok(false);
        };
        if let Some(old) = sample.compensated.take() {
            let old_bytes = sample.info.event_count as u64 * old.fluorochromes.len() as u64 * BYTES_PER_VALUE;
            *bytes -= old_bytes;
            sample.info.bytes -= old_bytes;
        }
        sample.compensation.applied = false;
        // The base reverted to raw: every transformed column recomputes
        // from the raw columns (#117).
        sample.recompute_transformed()?;
        sample.last_used = Instant::now();
        Ok(true)
    }
}

/// Invert a square matrix (f64 Gauss-Jordan with partial pivoting — the
/// same algorithm as `src/flow/compensation.ts`). Refuses non-square,
/// non-finite and singular matrices.
fn invert_matrix(matrix: &[Vec<f64>]) -> Result<Vec<Vec<f64>>, String> {
    let n = matrix.len();
    if n == 0 {
        return Err("A compensation matrix must not be empty.".to_string());
    }
    for row in matrix {
        if row.len() != n {
            return Err(format!("A compensation matrix must be square: got a {n}x{} matrix.", row.len()));
        }
        if row.iter().any(|v| !v.is_finite()) {
            return Err("A compensation matrix must hold only finite numbers.".to_string());
        }
    }
    // Column scales for the relative pivot test (bug16-C5, mirrors
    // TS): the absolute 1e-12 threshold refused uniformly tiny
    // well-conditioned matrices as singular.
    let col_scale: Vec<f64> = (0..n)
        .map(|j| matrix.iter().map(|row| row[j].abs()).fold(0.0f64, f64::max))
        .collect();
    // Augment with the identity; row-reduce to the inverse.
    let mut aug: Vec<Vec<f64>> = matrix
        .iter()
        .enumerate()
        .map(|(i, row)| {
            let mut r = row.clone();
            r.extend((0..n).map(|j| if i == j { 1.0 } else { 0.0 }));
            r
        })
        .collect();
    for col in 0..n {
        let mut pivot = col;
        for r in col + 1..n {
            if aug[r][col].abs() > aug[pivot][col].abs() {
                pivot = r;
            }
        }
        if aug[pivot][col].abs() <= 1e-12 * col_scale[col] {
            return Err("A compensation matrix must not be singular: it has no inverse.".to_string());
        }
        if pivot != col {
            aug.swap(col, pivot);
        }
        let divisor = aug[col][col];
        for cell in &mut aug[col] {
            *cell /= divisor;
        }
        // Ill-scaled elimination overflows here first (bug16-C5,
        // mirrors TS): refuse by the finite name before a later
        // pivot test can misname the matrix singular (#135 parity).
        if aug[col].iter().any(|v| !v.is_finite()) {
            return Err(
                "A compensation matrix must invert to finite numbers: it is too ill-scaled to invert safely.".to_string()
            );
        }
        for r in 0..n {
            if r == col {
                continue;
            }
            let factor = aug[r][col];
            if factor == 0.0 {
                continue;
            }
            let (pivot_row, target_row) = if col < r {
                let (head, tail) = aug.split_at_mut(r);
                (&head[col], &mut tail[0])
            } else {
                let (head, tail) = aug.split_at_mut(col);
                (&tail[0], &mut head[r])
            };
            for (dst, src) in target_row.iter_mut().zip(pivot_row.iter()) {
                *dst -= factor * *src;
            }
        }
    }
    let inverse: Vec<Vec<f64>> = aug.iter().map(|row| row[n..].to_vec()).collect();
    // #135: ill-scaled finite matrices can overflow mid-elimination, so
    // the inverse itself must be finite — Inf/NaN entries would poison
    // every compensated event.
    if inverse.iter().flatten().any(|v| !v.is_finite()) {
        return Err(
            "A compensation matrix must invert to finite numbers: it is too ill-scaled to invert safely.".to_string()
        );
    }
    Ok(inverse)
}

/// Validate a spillover matrix against a sample's parameters: the
/// fluorochrome list must be non-empty and duplicate-free, the matrix
/// square over it, every fluorochrome a parameter of the sample, and
/// every entry finite.
fn validate_spillover(
    fluorochromes: &[String],
    matrix: &[Vec<f64>],
    param_names: &[String],
) -> Result<(), String> {
    if fluorochromes.is_empty() {
        return Err("A compensation matrix needs at least one fluorochrome.".to_string());
    }
    if fluorochromes.iter().collect::<std::collections::HashSet<_>>().len() != fluorochromes.len() {
        return Err("A compensation matrix must not repeat a fluorochrome.".to_string());
    }
    if matrix.len() != fluorochromes.len() {
        return Err(format!(
            "A compensation matrix must be square over its {} fluorochromes: got {} rows.",
            fluorochromes.len(),
            matrix.len()
        ));
    }
    for fluor in fluorochromes {
        if !param_names.iter().any(|p| p == fluor) {
            return Err(format!("Fluorochrome “{fluor}” is not a parameter of this sample."));
        }
    }
    // invert_matrix refuses non-square rows, non-finite entries and
    // singular matrices.
    invert_matrix(matrix)?;
    Ok(())
}

/// Compensate ONLY the fluorochrome columns: one `Vec<f32>` per
/// fluorochrome, in `fluorochromes` order, from the RAW columns (f64
/// accumulation, stored f32). `inverse` is the precomputed inverse of
/// the spillover matrix.
fn compensate_fluorochrome_columns(
    columns: &[Vec<f32>],
    param_names: &[String],
    fluorochromes: &[String],
    inverse: &[Vec<f64>],
) -> Result<Vec<Vec<f32>>, String> {
    let event_count = columns.first().map(|c| c.len()).unwrap_or(0);
    let raw_index: Vec<usize> = fluorochromes
        .iter()
        .map(|f| {
            param_names
                .iter()
                .position(|p| p == f)
                .ok_or_else(|| format!("Fluorochrome “{f}” is not a parameter of this sample."))
        })
        .collect::<Result<_, _>>()?;
    let mut out: Vec<Vec<f32>> = fluorochromes.iter().map(|_| vec![0.0; event_count]).collect();
    for e in 0..event_count {
        for (i, _) in fluorochromes.iter().enumerate() {
            let mut sum = 0.0f64;
            for (j, _) in fluorochromes.iter().enumerate() {
                sum += columns[raw_index[j]][e] as f64 * inverse[j][i];
            }
            out[i][e] = sum as f32;
        }
    }
    Ok(out)
}

/// The budget override: `TITER_FLOW_STORE_BUDGET_MB`, in MiB. Unset or
/// unparsable reads as the default.
fn read_budget_bytes() -> u64 {
    std::env::var("TITER_FLOW_STORE_BUDGET_MB")
        .ok()
        .and_then(|v| v.parse::<u64>().ok())
        .map(|mb| mb * 1024 * 1024)
        .unwrap_or(FLOW_STORE_DEFAULT_BUDGET_BYTES)
}

fn param_stats(name: &str, column: &[f32]) -> FlowParamStats {
    let mut count = 0usize;
    let mut min = f32::INFINITY;
    let mut max = f32::NEG_INFINITY;
    let mut sum = 0f64;
    for &v in column {
        if !v.is_finite() {
            continue;
        }
        count += 1;
        if v < min {
            min = v;
        }
        if v > max {
            max = v;
        }
        sum += v as f64;
    }
    FlowParamStats {
        name: name.to_string(),
        count,
        min: if count > 0 { Some(min) } else { None },
        max: if count > 0 { Some(max) } else { None },
        mean: if count > 0 { Some((sum / count as f64) as f32) } else { None },
    }
}

/// Load one sample's events, columnar: one `Vec<f32>` per parameter, in
/// `param_names` order. Replacing a loaded sample frees its bytes first.
#[tauri::command]
pub fn flow_load_sample(
    state: tauri::State<'_, FlowStore>,
    sample_id: String,
    param_names: Vec<String>,
    columns: Vec<Vec<f32>>,
    name: Option<String>,
    source_path: Option<String>,
) -> Result<FlowSampleInfo, String> {
    state.insert(&sample_id, name, source_path, param_names, columns)
}

/// Load one sample from a `.tfcs` sidecar file (see `SIDECAR_*` above):
/// the file's parameter count must match `param_names`, and its length must
/// be exactly the header + the columns — a truncated or padded file is
/// refused, not read halfway.
///
/// Async with `spawn_blocking` (BUG-REPORT #125): the `fs::read` + parse
/// run on the blocking pool, never the main thread — a sync read of a file
/// under ~/Documents (or ~/Desktop, ~/Downloads) can block in `open()` on
/// a macOS TCC consent prompt and wedge the whole app (see `read_text` in
/// `main.rs`, seq 248). Only `.tfcs` files are read, and the read is
/// capped at `MAX_FLOW_FILE_BYTES`.
#[tauri::command]
pub async fn flow_load_sample_file(
    state: tauri::State<'_, FlowStore>,
    sample_id: String,
    path: String,
    param_names: Vec<String>,
    name: Option<String>,
    source_path: Option<String>,
) -> Result<FlowSampleInfo, String> {
    check_tfcs_extension(&path)?;
    let param_count = param_names.len();
    let read_path = path.clone();
    let columns = tokio::task::spawn_blocking(move || {
        let bytes = read_file_capped(Path::new(&read_path), MAX_FLOW_FILE_BYTES, "sidecar")?;
        parse_sidecar(&bytes, param_count)
            .map_err(|e| format!("Sidecar file “{read_path}” is not a valid .tfcs file: {e}"))
    })
    .await
    .map_err(|e| e.to_string())??;
    state.insert(&sample_id, name, source_path.or(Some(path)), param_names, columns)
}

/// Parse `.tfcs` bytes into column-major `Vec<f32>` columns.
fn parse_sidecar(bytes: &[u8], param_count: usize) -> Result<Vec<Vec<f32>>, String> {
    if bytes.len() < SIDECAR_HEADER_LEN || &bytes[0..4] != SIDECAR_MAGIC {
        return Err("bad magic — expected \"TFCS\"".to_string());
    }
    let file_params = u32::from_le_bytes(bytes[4..8].try_into().unwrap()) as usize;
    let event_count = u32::from_le_bytes(bytes[8..12].try_into().unwrap()) as usize;
    if file_params != param_count {
        return Err(format!("file holds {file_params} parameters, expected {param_count}"));
    }
    // #135: checked arithmetic — the unchecked product wraps on
    // 32-bit targets (and on 64-bit for 2^31 x 2^31 x 4), passing a
    // 12-byte header as a valid multi-gigabyte sidecar.
    let overflow_err = || "sidecar dimensions overflow the file size: refusing an oversized sidecar".to_string();
    let data_bytes = file_params.checked_mul(event_count).and_then(|n| n.checked_mul(4)).ok_or_else(overflow_err)?;
    let expected = SIDECAR_HEADER_LEN.checked_add(data_bytes).ok_or_else(overflow_err)?;
    if bytes.len() != expected {
        return Err(format!(
            "file is {} bytes, expected {expected} for {file_params} parameters × {event_count} events",
            bytes.len()
        ));
    }
    let mut columns = Vec::with_capacity(file_params);
    for p in 0..file_params {
        let start = SIDECAR_HEADER_LEN
            .checked_add(p.checked_mul(event_count).and_then(|n| n.checked_mul(4)).ok_or_else(overflow_err)?)
            .ok_or_else(overflow_err)?;
        let mut column = Vec::with_capacity(event_count);
        for i in 0..event_count {
            let at = start.checked_add(i.checked_mul(4).ok_or_else(overflow_err)?).ok_or_else(overflow_err)?;
            let end = at.checked_add(4).ok_or_else(overflow_err)?;
            column.push(f32::from_le_bytes(bytes[at..end].try_into().unwrap()));
        }
        columns.push(column);
    }
    Ok(columns)
}

/// One parameter's events, or null when the sample or the parameter is
/// unknown. The returned column is a copy — the store keeps its own.
/// After compensation the COMPENSATED column is returned for a
/// compensated fluorochrome, the raw column otherwise.
#[tauri::command]
pub fn flow_get_column(
    state: tauri::State<'_, FlowStore>,
    sample_id: String,
    param: String,
) -> Result<Option<Vec<f32>>, String> {
    let column = {
        let inner = state.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
        let Some(sample) = inner.samples.get(&sample_id) else {
            return Ok(None);
        };
        let Some(index) = sample.param_names.iter().position(|n| n == &param) else {
            return Ok(None);
        };
        sample.readable_column(index).to_vec()
    };
    state.touch(&sample_id);
    Ok(Some(column))
}

/// One parameter's BASE events (compensated when applied, else raw —
/// never display-transformed), or null when unknown. Population
/// fluorescence statistics read this column; gates read the readable
/// column from `flow_get_column`.
#[tauri::command]
pub fn flow_get_base_column(
    state: tauri::State<'_, FlowStore>,
    sample_id: String,
    param: String,
) -> Result<Option<Vec<f32>>, String> {
    let column = {
        let inner = state.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
        let Some(sample) = inner.samples.get(&sample_id) else {
            return Ok(None);
        };
        let Some(index) = sample.param_names.iter().position(|n| n == &param) else {
            return Ok(None);
        };
        sample.base_column(index).to_vec()
    };
    state.touch(&sample_id);
    Ok(Some(column))
}

/// Every loaded sample's info, least-recently-used first.
#[tauri::command]
pub fn flow_list_samples(state: tauri::State<'_, FlowStore>) -> Result<Vec<FlowSampleInfo>, String> {
    let inner = state.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
    let mut samples: Vec<&LoadedSample> = inner.samples.values().collect();
    samples.sort_by_key(|s| s.last_used);
    Ok(samples.iter().map(|s| s.info.clone()).collect())
}

/// Drop one sample; true when it was loaded, false when it wasn't.
#[tauri::command]
pub fn flow_unload_sample(state: tauri::State<'_, FlowStore>, sample_id: String) -> Result<bool, String> {
    let mut inner = state.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
    match inner.samples.remove(&sample_id) {
        Some(removed) => {
            inner.bytes -= removed.info.bytes;
            Ok(true)
        }
        None => Ok(false),
    }
}

/// A sample's stats: its event count plus each parameter's min/max/mean;
/// null when the sample isn't loaded. Stats run over the READABLE
/// columns, so after compensation they describe the compensated data.
#[tauri::command]
pub fn flow_sample_stats(
    state: tauri::State<'_, FlowStore>,
    sample_id: String,
) -> Result<Option<FlowSampleStats>, String> {
    let stats = {
        let inner = state.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
        let Some(sample) = inner.samples.get(&sample_id) else {
            return Ok(None);
        };
        FlowSampleStats {
            sample_id: sample.info.sample_id.clone(),
            event_count: sample.info.event_count,
            params: sample
                .param_names
                .iter()
                .enumerate()
                .map(|(i, name)| param_stats(name, sample.readable_column(i)))
                .collect(),
        }
    };
    state.touch(&sample_id);
    Ok(Some(stats))
}

/// Apply a spillover matrix to a loaded sample (F2a, seq 447): the
/// compensated fluorochrome columns are materialised from the RAW columns
/// and become the readable columns. `source` is "file" | "csv" | "manual".
#[tauri::command]
pub fn flow_apply_compensation(
    state: tauri::State<'_, FlowStore>,
    sample_id: String,
    fluorochromes: Vec<String>,
    matrix: Vec<Vec<f64>>,
    source: String,
) -> Result<FlowCompensationState, String> {
    state.apply_compensation(&sample_id, fluorochromes, matrix, source)
}

/// A sample's compensation state, or null when it isn't loaded.
#[tauri::command]
pub fn flow_get_compensation(
    state: tauri::State<'_, FlowStore>,
    sample_id: String,
) -> Result<Option<FlowCompensationState>, String> {
    state.get_compensation(&sample_id)
}

/// Drop a sample's compensated copy (readable columns revert to raw);
/// true when the sample was loaded, false when it wasn't.
#[tauri::command]
pub fn flow_clear_compensation(
    state: tauri::State<'_, FlowStore>,
    sample_id: String,
) -> Result<bool, String> {
    state.clear_compensation(&sample_id)
}

/// Store-wide memory state.
#[tauri::command]
pub fn flow_store_status(state: tauri::State<'_, FlowStore>) -> Result<FlowStoreStatus, String> {
    let inner = state.samples.lock().map_err(|_| "Flow store lock is poisoned.".to_string())?;
    Ok(FlowStoreStatus { samples: inner.samples.len(), bytes: inner.bytes, budget_bytes: inner.budget_bytes })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn load_test_sample(store: &FlowStore) -> FlowSampleInfo {
        store
            .insert(
                "s1",
                Some("Sample 1".to_string()),
                Some("sample1.fcs".to_string()),
                vec!["FSC-A".to_string(), "SSC-A".to_string(), "CD4".to_string()],
                vec![
                    vec![100.0, 200.0, 300.0, 400.0, 500.0],
                    vec![10.0, 20.0, 30.0, 40.0, 50.0],
                    vec![0.5, 1.5, 2.5, 3.5, 4.5],
                ],
            )
            .expect("test sample loads")
    }

    #[test]
    fn load_and_stats_round_trip() {
        let store = FlowStore::with_budget(1024 * 1024);
        let info = load_test_sample(&store);
        assert_eq!(info.event_count, 5);
        assert_eq!(info.parameter_count, 3);
        assert_eq!(info.bytes, 5 * 3 * 4);
        let inner = store.samples.lock().unwrap();
        let sample = inner.samples.get("s1").unwrap();
        assert_eq!(sample.columns[2], vec![0.5, 1.5, 2.5, 3.5, 4.5]);
        assert_eq!(param_stats("CD4", &sample.columns[2]).mean, Some(2.5));
        assert_eq!(param_stats("FSC-A", &sample.columns[0]).min, Some(100.0));
        assert_eq!(param_stats("FSC-A", &sample.columns[0]).max, Some(500.0));
    }

    #[test]
    fn apply_transform_reads_base_and_keeps_raw_immutable() {
        // Seq 448 (F2b), #117: the store-level transform — only the named
        // column's READABLE values change, non-finite values are left
        // alone, and the before/after stats describe the transform; the
        // raw columns are never mutated, and re-applying recomputes from
        // the base instead of composing.
        let store = FlowStore::with_budget(1024 * 1024);
        load_test_sample(&store);
        let spec = StoredTransform {
            param: "CD4".to_string(),
            kind: "linear".to_string(),
            t: 0.5,
            w: 0.5,
            m: 4.5,
            a: 0.0,
            base: 10.0,
            floor: 0.0,
            convention: 2,
        };
        let (events, before, after) = store.apply_transform("s1", "CD4", &spec).expect("transform applies");
        assert_eq!(events, 5);
        assert_eq!(before.mean, Some(2.5));
        assert_eq!(after.mean, Some(5.0));
        let inner = store.samples.lock().unwrap();
        let sample = inner.samples.get("s1").unwrap();
        assert_eq!(sample.readable_column(2), &[1.0, 3.0, 5.0, 7.0, 9.0]);
        // The raw columns are untouched — the transform lives in the
        // display layer, charged on top of the raw bytes.
        assert_eq!(sample.columns[2], vec![0.5, 1.5, 2.5, 3.5, 4.5]);
        assert_eq!(sample.columns[0], vec![100.0, 200.0, 300.0, 400.0, 500.0]);
        assert_eq!(sample.info.bytes, 5 * 3 * 4 + 5 * 4);
        // Re-applying the same transform recomputes from the base (2x of
        // raw), it does not compose (4x of raw).
        drop(inner);
        store.apply_transform("s1", "CD4", &spec).expect("re-apply applies");
        let inner = store.samples.lock().unwrap();
        let sample = inner.samples.get("s1").unwrap();
        assert_eq!(sample.readable_column(2), &[1.0, 3.0, 5.0, 7.0, 9.0]);
        assert_eq!(sample.info.bytes, 5 * 3 * 4 + 5 * 4, "re-apply charges no new bytes");
        // The guard stays alive past the last `sample` use (no early drop),
        // and apply_transform re-locks this same non-reentrant Mutex — drop
        // it explicitly first, or the error-path calls deadlock (gate hang).
        drop(inner);
        let bad = StoredTransform { param: "CD4".to_string(), ..spec.clone() };
        assert!(store.apply_transform("no-such", "CD4", &bad).is_err());
        assert!(store.apply_transform("s1", "no-such", &bad).is_err());
    }

    #[test]
    fn mismatched_columns_are_refused() {
        let store = FlowStore::with_budget(1024 * 1024);
        assert!(store
            .insert("bad", None, None, vec!["A".to_string(), "B".to_string()], vec![vec![1.0, 2.0], vec![1.0]])
            .is_err());
        assert!(store
            .insert("bad", None, None, vec!["A".to_string(), "A".to_string()], vec![vec![1.0], vec![1.0]])
            .is_err());
    }

    #[test]
    fn lru_eviction_keeps_the_just_loaded_sample() {
        // Budget fits 4 samples of 20 B; the 5th load evicts the oldest.
        let store = FlowStore::with_budget(80);
        for id in ["a", "b", "c", "d", "e"] {
            store.insert(id, None, None, vec!["FSC-A".to_string()], vec![vec![1.0, 2.0, 3.0, 4.0, 5.0]]).unwrap();
        }
        let inner = store.samples.lock().unwrap();
        assert!(!inner.samples.contains_key("a"));
        assert_eq!(inner.samples.len(), 4);
        assert_eq!(inner.bytes, 80);
    }

    /// Sweep-baseline store-budget (L2 read-touch): a read through a
    /// gating/export path refreshes the sample's recency, so a sample in
    /// active use is never the eviction victim. Budget 40 B fits two
    /// 20 B samples; reading "a" (the gating path, `readable_columns`)
    /// must make "b" the LRU victim when a third sample loads.
    /// Pre-fix FAIL: without the read touch, "a" is the oldest and is
    /// evicted; post-fix PASS: "a" survives and "b" is evicted.
    #[test]
    fn read_refreshes_recency_so_a_gated_sample_survives_eviction() {
        let store = FlowStore::with_budget(40);
        for id in ["a", "b"] {
            store
                .insert(id, None, None, vec!["FSC-A".to_string()], vec![vec![1.0, 2.0, 3.0, 4.0, 5.0]])
                .unwrap();
        }
        store.readable_columns("a").expect("gating read of a succeeds");
        store
            .insert("c", None, None, vec!["FSC-A".to_string()], vec![vec![1.0, 2.0, 3.0, 4.0, 5.0]])
            .unwrap();
        let inner = store.samples.lock().unwrap();
        assert!(inner.samples.contains_key("a"), "a read just before eviction must survive: bytes={}", inner.bytes);
        assert!(!inner.samples.contains_key("b"), "b (never read) must be the eviction victim");
        assert!(inner.samples.contains_key("c"), "the just-loaded sample must survive its own eviction");
        assert_eq!(inner.bytes, 40, "store must fit its budget after eviction");
    }

    #[test]
    fn sidecar_fixture_parses() {
        let bytes = include_bytes!("../../tests/testdata/flow-sample-1.tfcs");
        let columns = parse_sidecar(bytes, 3).expect("fixture parses");
        assert_eq!(columns.len(), 3);
        assert_eq!(columns[0].len(), 8);
        assert_eq!(columns[0][0], 100.0);
        assert_eq!(columns[2][7], 7.5);
    }

    #[test]
    fn sidecar_rejects_bad_magic_and_truncation() {
        assert!(parse_sidecar(b"XXXX\x03\x00\x00\x00\x08\x00\x00\x00", 3).is_err());
        let mut truncated = include_bytes!("../../tests/testdata/flow-sample-1.tfcs").to_vec();
        truncated.truncate(truncated.len() - 4);
        assert!(parse_sidecar(&truncated, 3).is_err());
        assert!(parse_sidecar(include_bytes!("../../tests/testdata/flow-sample-1.tfcs"), 2).is_err());
    }

    /// BUG-REPORT #125 (NEW, High): `flow_load_sample_file` only reads
    /// `.tfcs` sidecars — any other extension is refused before a single
    /// byte is read. Pre-fix FAIL: the gate does not exist, so a
    /// non-`.tfcs` path is accepted.
    #[test]
    fn bug125_load_sample_file_rejects_non_tfcs() {
        assert!(check_tfcs_extension("sample.tfcs").is_ok());
        assert!(check_tfcs_extension("SAMPLE.TFCS").is_ok());
        for bad in ["sample.txt", "sample.fcs", "sample", "sample.tfcs.bak"] {
            let err = check_tfcs_extension(bad).unwrap_err();
            assert!(err.contains(".tfcs"), "{bad} refusal must name .tfcs: {err}");
        }
    }

    /// BUG-REPORT #125: the sidecar/FCS read is capped — a file over the
    /// limit is refused from its metadata length, never read into RAM.
    /// Pre-fix FAIL: the capped reader does not exist (reads are unbounded
    /// `fs::read`s).
    #[test]
    fn bug125_file_read_is_capped() {
        assert!(check_file_size(1024, 1024, "test").is_ok());
        let err = check_file_size(1025, 1024, "test").expect_err("one byte over the cap must fail");
        assert!(err.contains("1025"), "cap refusal must name the size: {err}");
        // The reader enforces the same cap end to end on a real file.
        let dir = std::env::temp_dir().join(format!("titer-bug125-cap-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("cap scratch dir");
        let path = dir.join("probe.bin");
        std::fs::write(&path, vec![0u8; 100]).expect("probe file");
        let err = read_file_capped(&path, 64, "test").expect_err("100 bytes over a 64-byte cap must fail");
        assert!(err.contains("100"), "cap refusal must name the size: {err}");
        let bytes = read_file_capped(&path, 100, "test").expect("exactly at the cap must read");
        assert_eq!(bytes.len(), 100);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn store_info_serialises_camel_case_for_the_ts_contract() {
        // Seq 443 (F1c): the TS store interface reads `sampleId` /
        // `eventCount` / `parameterCount` / `sourcePath` — the wire
        // format must be camelCase, not serde's snake_case default.
        let store = FlowStore::with_budget(1024 * 1024);
        let info = load_test_sample(&store);
        let value = serde_json::to_value(&info).expect("info serialises");
        assert_eq!(value["sampleId"], "s1");
        assert_eq!(value["eventCount"], 5);
        assert_eq!(value["parameterCount"], 3);
        assert_eq!(value["sourcePath"], "sample1.fcs");
        assert!(value.get("sample_id").is_none(), "no snake_case keys leak: {value}");
        let status = FlowStoreStatus { samples: 1, bytes: 60, budget_bytes: 1024 * 1024 };
        assert_eq!(serde_json::to_value(&status).unwrap()["budgetBytes"], 1024 * 1024);
    }

    // ── F2a (seq 447): compensation ─────────────────────────────────────

    /// The synth-spill 3x3 and its columns, as the F0 harness verified.
    fn spill_matrix() -> Vec<Vec<f64>> {
        vec![
            vec![1.0, 0.05, 0.01],
            vec![0.02, 1.0, 0.03],
            vec![0.0, 0.04, 1.0],
        ]
    }

    fn spill_fluorochromes() -> Vec<String> {
        vec!["FL1-A".to_string(), "FL2-A".to_string(), "FL3-A".to_string()]
    }

    fn load_spill_sample(store: &FlowStore) {
        store
            .insert(
                "spill",
                Some("synth-spill".to_string()),
                Some("synth-spill.fcs".to_string()),
                spill_fluorochromes(),
                vec![
                    vec![100.0, 200.0, 300.0, 400.0],
                    vec![200.0, 400.0, 600.0, 800.0],
                    vec![300.0, 600.0, 900.0, 1200.0],
                ],
            )
            .expect("spill sample loads");
    }

    fn close(actual: f32, expected: f64, what: &str) {
        assert!((actual as f64 - expected).abs() < 1e-3, "{what} must be ~{expected} (got {actual})");
    }

    #[test]
    fn invert_matrix_matches_numpy_reference() {
        // numpy inv(S): the F0 oracle's independent reference.
        let inv = invert_matrix(&spill_matrix()).expect("spill matrix inverts");
        assert!((inv[0][0] - 1.00099418).abs() < 1e-7);
        assert!((inv[0][1] - -0.04970896).abs() < 1e-7);
        assert!((inv[1][2] - -0.02986547).abs() < 1e-7);
        assert!((inv[2][0] - 0.00080176).abs() < 1e-7);
        // Refusals: singular, non-square, non-finite.
        assert!(invert_matrix(&[vec![1.0, 1.0], vec![1.0, 1.0]]).is_err(), "singular must be refused");
        assert!(invert_matrix(&[vec![1.0, 0.0], vec![0.0, 1.0, 0.0]]).is_err(), "non-square must be refused");
        assert!(invert_matrix(&[vec![1.0, f64::NAN], vec![0.0, 1.0]]).is_err(), "non-finite must be refused");
    }

    #[test]
    fn compensation_applies_the_file_matrix() {
        let store = FlowStore::with_budget(1024 * 1024);
        load_spill_sample(&store);
        let state = store
            .apply_compensation("spill", spill_fluorochromes(), spill_matrix(), "file".to_string())
            .expect("apply succeeds");
        assert!(state.applied);
        assert_eq!(state.source, "file");
        assert_eq!(state.fluorochromes, spill_fluorochromes());
        // The F0 oracle: first compensated value 96.33116.
        let inner = store.samples.lock().unwrap();
        let sample = inner.samples.get("spill").unwrap();
        close(sample.readable_column(0)[0], 96.33116, "compensated FL1-A event 0");
        close(sample.readable_column(1)[0], 183.44211, "compensated FL2-A event 0");
        close(sample.readable_column(2)[0], 293.53343, "compensated FL3-A event 0");
        close(sample.readable_column(0)[3], 385.32463, "compensated FL1-A event 3");
        // The raw columns are untouched.
        assert_eq!(sample.columns[0], vec![100.0, 200.0, 300.0, 400.0]);
        // The compensated copy is charged on top of the raw columns.
        assert_eq!(sample.info.bytes, 4 * 3 * 4 + 4 * 3 * 4);
        // The state serialises camelCase for the TS contract.
        let value = serde_json::to_value(&state).expect("state serialises");
        assert_eq!(value["applied"], true);
        assert_eq!(value["source"], "file");
        assert!(value.get("spillover").is_some() && value.get("inverse").is_some());
        drop(inner);
        // Re-applying with an edited matrix (identity) recomputes from
        // RAW — it does not stack on the compensated values.
        store
            .apply_compensation(
                "spill",
                spill_fluorochromes(),
                vec![vec![1.0, 0.0, 0.0], vec![0.0, 1.0, 0.0], vec![0.0, 0.0, 1.0]],
                "manual".to_string(),
            )
            .expect("re-apply succeeds");
        let inner = store.samples.lock().unwrap();
        let sample = inner.samples.get("spill").unwrap();
        assert_eq!(sample.readable_column(0), &[100.0, 200.0, 300.0, 400.0]);
        assert_eq!(sample.compensation.source, "manual");
        drop(inner);
        // Clear reverts to raw and reports unapplied, keeping the matrix.
        assert!(store.clear_compensation("spill").expect("clear succeeds"));
        let state = store.get_compensation("spill").expect("get succeeds").expect("sample loaded");
        assert!(!state.applied);
        assert_eq!(state.source, "manual");
        let inner = store.samples.lock().unwrap();
        let sample = inner.samples.get("spill").unwrap();
        assert_eq!(sample.readable_column(1), &[200.0, 400.0, 600.0, 800.0]);
        assert_eq!(sample.info.bytes, 4 * 3 * 4, "clear frees the compensated bytes");
        // Drop the guard before the re-locking call below (same shape as F2b).
        drop(inner);
        assert!(!store.clear_compensation("missing").expect("clear of unknown is false"));
    }

    #[test]
    fn compensation_is_sparse_across_measurement_types() {
        // The real multi-type fixture, loaded through the FCS reader: its
        // 3x3 $SPILLOVER covers the -A fluorochromes only, so the -H
        // params and FSC-A/FSC-H must pass through bit-identical.
        let store = FlowStore::with_budget(1024 * 1024);
        let path = format!("{}/../tests/testdata/fcs/f2a-multi-type.fcs", env!("CARGO_MANIFEST_DIR"));
        let summary = crate::flow::import_fcs_file(&path, Some("multi".to_string()), None, 0, &store)
            .expect("multi-type fixture imports");
        assert_eq!(summary.event_count, 4);
        let spill = summary.spillover.expect("fixture carries $SPILLOVER");
        assert_eq!(spill.fluorochromes, spill_fluorochromes());
        let matrix: Vec<Vec<f64>> = spill.matrix.iter().map(|row| row.iter().map(|v| *v as f64).collect()).collect();
        store
            .apply_compensation("multi", spill.fluorochromes, matrix, "file".to_string())
            .expect("apply succeeds");
        let inner = store.samples.lock().unwrap();
        let sample = inner.samples.get("multi").unwrap();
        // Param order: FSC-A, FSC-H, FL1-A, FL1-H, FL2-A, FL2-H, FL3-A, FL3-H.
        assert_eq!(sample.readable_column(1), &[100.0, 200.0, 300.0, 400.0], "FSC-H passes through");
        assert_eq!(sample.readable_column(3), &[10.0, 20.0, 30.0, 40.0], "FL1-H passes through");
        assert_eq!(sample.readable_column(0), &[1000.0, 2000.0, 3000.0, 4000.0], "FSC-A passes through");
        close(sample.readable_column(2)[0], 96.33116, "multi-type FL1-A event 0");
        close(sample.readable_column(6)[3], 1174.13370, "multi-type FL3-A event 3");
    }

    #[test]
    fn compensation_refusals() {
        let store = FlowStore::with_budget(1024 * 1024);
        load_spill_sample(&store);
        // Unknown sample.
        assert!(store.apply_compensation("missing", spill_fluorochromes(), spill_matrix(), "file".to_string()).is_err());
        // Unknown fluorochrome.
        assert!(store
            .apply_compensation(
                "spill",
                vec!["FL1-A".to_string(), "NOPE".to_string()],
                vec![vec![1.0, 0.0], vec![0.0, 1.0]],
                "manual".to_string()
            )
            .is_err());
        // Singular matrix.
        assert!(store
            .apply_compensation(
                "spill",
                vec!["FL1-A".to_string(), "FL2-A".to_string()],
                vec![vec![1.0, 1.0], vec![1.0, 1.0]],
                "manual".to_string()
            )
            .is_err());
        // A never-compensated sample reports applied: false.
        let state = store.get_compensation("spill").expect("get succeeds").expect("sample loaded");
        assert!(!state.applied);
        assert!(store.get_compensation("missing").expect("get succeeds").is_none());
    }

    // ── #117 (2.0.10, seq 594): transform honours compensation ────────

    fn log_spec(param: &str) -> StoredTransform {
        StoredTransform {
            param: param.to_string(),
            kind: "log".to_string(),
            t: 262144.0,
            w: 0.5,
            m: 4.5,
            a: 0.0,
            base: 10.0,
            floor: 0.0,
            convention: 2,
        }
    }

    #[test]
    fn transform_honours_compensation_and_keeps_raw_immutable() {
        // The #117 repro, on the Rust store: compensate with the
        // non-identity spill matrix, then transform FL1-A with log —
        // the readable column must be log(COMPENSATED), the before stats
        // must describe the compensated input (mean 240.82789, not raw
        // 250: compensated FL1-A = 0.9633116 x [100,200,300,400] under
        // the seq-711 orientation, raw row-vector x inv(S); 219.00506
        // was the transposed-orientation mean), and the raw columns
        // must be untouched. Pre-fix the
        // transform rewrote the raw column in place: getColumn kept
        // returning the untransformed compensated values and the raw
        // data was permanently overwritten.
        let store = FlowStore::with_budget(1024 * 1024);
        load_spill_sample(&store);
        store
            .apply_compensation("spill", spill_fluorochromes(), spill_matrix(), "file".to_string())
            .expect("apply succeeds");
        let (events, before, after) = store
            .apply_transform("spill", "FL1-A", &log_spec("FL1-A"))
            .expect("transform applies");
        assert_eq!(events, 4);
        assert!((before.mean.unwrap() - 240.8279).abs() < 1e-3, "before must be the compensated mean: {:?}", before.mean);
        assert!((after.mean.unwrap() - 0.31340).abs() < 1e-3, "after must be the log mean: {:?}", after.mean);
        let inner = store.samples.lock().unwrap();
        let sample = inner.samples.get("spill").unwrap();
        close(sample.readable_column(0)[0], 0.23672, "transformed FL1-A event 0");
        close(sample.readable_column(0)[3], 0.37051, "transformed FL1-A event 3");
        // The raw columns are untouched, and the transformed copy is
        // charged on top of raw + compensated (4 × 3 × 4 B each).
        assert_eq!(sample.columns[0], vec![100.0, 200.0, 300.0, 400.0]);
        assert_eq!(sample.info.bytes, 4 * 3 * 4 + 4 * 3 * 4 + 4 * 4);
        // An untransformed fluorochrome still reads its compensated column.
        close(sample.readable_column(1)[0], 183.44211, "FL2-A still compensated");
        drop(inner);
        // Re-applying the same transform recomputes from the base — it
        // does not compose (log(log(x)) would pile at the floor).
        store.apply_transform("spill", "FL1-A", &log_spec("FL1-A")).expect("re-apply applies");
        let inner = store.samples.lock().unwrap();
        let sample = inner.samples.get("spill").unwrap();
        close(sample.readable_column(0)[0], 0.23672, "re-applied FL1-A event 0");
        drop(inner);
        // Re-applying compensation with an edited matrix recomputes the
        // transform from the NEW compensated base. M2: FL1-A spills 10%
        // into the FL2-A detector (row = source), so compensated =
        // raw x inv(M2) leaves FL1-A unchanged and FL2-A = raw FL2-A
        // − 0.1 × raw FL1-A = [190, 380, 570, 760]. Pre-fix the raw
        // FL1-A column already held log(compensated) (~0.23672), so
        // FL2-A would have read ~199.98, not 190.
        store
            .apply_compensation(
                "spill",
                spill_fluorochromes(),
                vec![vec![1.0, 0.1, 0.0], vec![0.0, 1.0, 0.0], vec![0.0, 0.0, 1.0]],
                "manual".to_string(),
            )
            .expect("re-apply succeeds");
        let inner = store.samples.lock().unwrap();
        let sample = inner.samples.get("spill").unwrap();
        close(sample.readable_column(0)[0], 0.24032, "re-compensated FL1-A event 0");
        close(sample.readable_column(1)[0], 190.0, "re-compensated FL2-A event 0");
        drop(inner);
        // Clearing compensation recomputes the transform from RAW
        // (log(100) ~ 0.24032) — pre-fix it returned the baked
        // log(compensated) value 0.23672.
        assert!(store.clear_compensation("spill").expect("clear succeeds"));
        let inner = store.samples.lock().unwrap();
        let sample = inner.samples.get("spill").unwrap();
        close(sample.readable_column(0)[0], 0.24032, "cleared FL1-A event 0");
        assert_eq!(sample.columns[0], vec![100.0, 200.0, 300.0, 400.0]);
    }

    // ── #135 (2.0.14, seq 615): compensation LRU / invert / sidecar ──

    #[test]
    fn apply_compensation_evicts_lru_samples_to_fit_budget() {
        // #135 (1): apply_compensation charges new_bytes on top of the
        // raw columns without the LRU eviction loop insert() runs, so
        // the store could reach ~2x budget_bytes. Budget 40 B fits two
        // 20 B samples; compensating one (+20 B) must evict the LRU
        // sample ("a") and leave the store at budget with "b" intact.
        let store = FlowStore::with_budget(40);
        for id in ["a", "b"] {
            store
                .insert(id, None, None, vec!["FSC-A".to_string()], vec![vec![1.0, 2.0, 3.0, 4.0, 5.0]])
                .unwrap();
        }
        let state = store
            .apply_compensation("b", vec!["FSC-A".to_string()], vec![vec![1.0]], "manual".to_string())
            .expect("apply succeeds");
        assert!(state.applied);
        let inner = store.samples.lock().unwrap();
        assert!(!inner.samples.contains_key("a"), "LRU sample must be evicted: bytes={} budget=40", inner.bytes);
        assert!(inner.samples.contains_key("b"), "compensated sample must survive its own eviction");
        assert_eq!(inner.bytes, 40, "store must fit its budget after compensation");
        assert_eq!(inner.samples.get("b").unwrap().info.bytes, 40);
    }

    #[test]
    fn apply_transform_evicts_lru_samples_to_fit_budget() {
        // Same hole #135 fixed for compensation, left open for
        // transforms: apply_transform charges a fresh transformed
        // column (event_count × 4 B) on top of the raw columns without
        // the LRU eviction loop insert() runs, so the store could reach
        // ~2x budget_bytes. Budget 40 B fits two 20 B samples;
        // transforming one parameter of "b" (+20 B) must evict the LRU
        // sample ("a") and leave the store at budget with "b" intact.
        let store = FlowStore::with_budget(40);
        for id in ["a", "b"] {
            store
                .insert(id, None, None, vec!["FSC-A".to_string()], vec![vec![1.0, 2.0, 3.0, 4.0, 5.0]])
                .unwrap();
        }
        store.apply_transform("b", "FSC-A", &log_spec("FSC-A")).expect("apply succeeds");
        let inner = store.samples.lock().unwrap();
        assert!(!inner.samples.contains_key("a"), "LRU sample must be evicted: bytes={} budget=40", inner.bytes);
        assert!(inner.samples.contains_key("b"), "transformed sample must survive its own eviction");
        assert_eq!(inner.bytes, 40, "store must fit its budget after transform");
        assert_eq!(inner.samples.get("b").unwrap().info.bytes, 40);
    }

    #[test]
    fn invert_matrix_rejects_overflow_to_non_finite() {
        // #135 (2): finite but ill-scaled [[1e-11, 1e300], [0, 1e-11]]
        // passes the abs() < 1e-12 pivot check, then 1e300 / 1e-11
        // overflows to Inf in the elimination — the inverse must be
        // refused, not returned with Inf/NaN entries that would poison
        // every compensated event.
        let err = invert_matrix(&[vec![1e-11, 1e300], vec![0.0, 1e-11]])
            .expect_err("ill-scaled matrix must be refused, not inverted to Inf/NaN");
        assert!(err.contains("finite"), "refusal must name non-finiteness: {err}");
        // A well-conditioned matrix still inverts (no over-refusal).
        let inv = invert_matrix(&spill_matrix()).expect("spill matrix still inverts");
        assert!(inv.iter().flatten().all(|v| v.is_finite()));
    }

    #[test]
    fn bug16c_invert_matrix_scale_relative_pivot() {
        // Bug16-C5 (mirrors TS): the absolute 1e-12 pivot refused
        // uniformly tiny well-conditioned matrices as singular.
        let inv = invert_matrix(&[vec![1e-13, 0.0], vec![0.0, 1e-13]])
            .expect("tiny-scaled identity inverts");
        assert_eq!(inv, [vec![1e13, 0.0], vec![0.0, 1e13]]);
        let extreme = invert_matrix(&[vec![1e308, 0.0], vec![0.0, 1e-308]])
            .expect("diagonally extreme matrix inverts");
        assert!(extreme.iter().flatten().all(|v| v.is_finite()));
        // Singular and ill-conditioned still refuse by name.
        assert!(invert_matrix(&[vec![1.0, 1.0], vec![1.0, 1.0]])
            .expect_err("singular refuses")
            .contains("singular"));
    }

    #[test]
    fn parse_sidecar_rejects_dimensions_whose_size_overflows() {
        // #135 (3): file_params = event_count = 2^31 makes
        // SIDECAR_HEADER_LEN + file_params * event_count * 4 wrap to 12
        // on a 64-bit usize (2^31 * 2^31 * 4 = 2^64), so the unchecked
        // length check passes a 12-byte header and the column loop
        // then indexes out of bounds (or allocates absurdly). The
        // checked computation must refuse the header outright.
        let mut header = Vec::new();
        header.extend_from_slice(b"TFCS");
        header.extend_from_slice(&(1u32 << 31).to_le_bytes());
        header.extend_from_slice(&(1u32 << 31).to_le_bytes());
        assert_eq!(header.len(), 12);
        let err = parse_sidecar(&header, 1usize << 31)
            .expect_err("overflowing sidecar dimensions must be refused");
        assert!(err.contains("overflow"), "refusal must name the overflow: {err}");
    }

    #[test]
    fn base_column_reflects_compensation_without_display_transform() {
        let store = FlowStore::with_budget(1024 * 1024);
        load_spill_sample(&store);

        {
            let inner = store.samples.lock().unwrap();
            let sample = inner.samples.get("spill").unwrap();
            assert_eq!(sample.base_column(0), &[100.0, 200.0, 300.0, 400.0]);
        }

        store
            .apply_compensation("spill", spill_fluorochromes(), spill_matrix(), "file".to_string())
            .expect("compensation succeeds");

        let comp_base = {
            let inner = store.samples.lock().unwrap();
            let sample = inner.samples.get("spill").unwrap();
            sample.base_column(0).to_vec()
        };
        assert!((comp_base[0] - 100.0).abs() > 1.0, "compensated base should differ from raw: {:?}", comp_base);

        store
            .apply_transform("spill", "FL1-A", &log_spec("FL1-A"))
            .expect("transform succeeds");

        let inner = store.samples.lock().unwrap();
        let sample = inner.samples.get("spill").unwrap();
        assert_eq!(
            sample.base_column(0),
            comp_base.as_slice(),
            "base_column must stay untransformed compensated data after display transform",
        );
        close(sample.readable_column(0)[0], 0.23672, "readable_column applies log display transform");
    }

    #[test]
    fn sweep142_reserved_id_rejects_a_different_dataset_of_the_same_file() {
        // Same path, later $NEXTDATA dataset: different events under a
        // reserved ID must refuse, while the same dataset reloads.
        let store = FlowStore::with_budget(8);
        let cols = || vec![vec![1.0f32, 2.0]];
        store
            .insert_import("s", "S".into(), "/tmp/chain.fcs".into(), 0, vec!["FSC-A".into()], cols())
            .expect("first import lands");
        store
            .insert_import("t", "T".into(), "/tmp/other.fcs".into(), 0, vec!["FSC-A".into()], cols())
            .expect("second import evicts the first");
        let hijack = store.insert_import(
            "s", "S".into(), "/tmp/chain.fcs".into(), 1, vec!["FSC-A".into()], cols(),
        );
        assert!(hijack.unwrap_err().contains("already imported"));
        store
            .insert_import("s", "S".into(), "/tmp/chain.fcs".into(), 0, vec!["FSC-A".into()], cols())
            .expect("same file and dataset reloads");
    }
}

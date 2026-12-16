//! FlowJo track — the gating engine (seq 450, F3).
//!
//! Vectorised point-in-gate evaluation over the event store, in Rust —
//! never JS per-event loops. One `flow_evaluate_gates` call resolves a
//! whole gating tree into per-population counts: each population is a
//! boolean membership mask over the sample's events, a child is evaluated
//! within its parent's mask, and boolean gates combine sibling masks.
//!
//! BINDING RULE (v1-remainder contract): gates evaluate on compensated +
//! transformed values — the same values the plot shows. The engine reads
//! the store's READABLE columns (`FlowStore::readable_columns`), i.e. the
//! exact columns the viewer plots, so a gate drawn on a logicle axis
//! selects exactly the events the plot shows inside it. The TS reference
//! implementation (`src/flow/gating.ts` + `resolvePopulationIndices` in
//! `src/flow/stats.ts`) evaluates the same predicates on the same
//! readable columns; the two sides agree to f32 rounding.
//!
//! Predicate semantics (shared with the TS side):
//! - `range`: half-open [min, max) — a pair of gates at the same cut
//!   partitions the events with no overlap and no gap.
//! - `rect` / `polygon` / `ellipse` / `quadrant`: INCLUSIVE bounds —
//!   the plot shows the boundary inside the gate, so the gate selects it.
//!   Polygon is ray-cast (even-odd), boundary-inclusive; ellipse honours
//!   an optional rotation in degrees. One exception (Low41): a `rect`
//!   with `upperExclusive` (stamped by the FlowJo .wsp importer, whose
//!   rectangle maxima are exclusive) compares its maxima with `<`.
//! - `quadrant`: one predicate selects one quadrant (Q1 = x ≥ t, y ≥ t).
//! - `boolean`: `and` / `or` over two or more sibling ids, `not` over
//!   exactly one; the result is intersected with the parent.
//! - Non-finite values never pass a gate.

use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

use tauri::Manager;

use crate::flow_store::FlowStore;

/// Deepest parent/boolean chain resolution will walk (bug16-C4,
/// mirrors TS `MAX_GATING_DEPTH` in stats.ts).
const MAX_GATING_DEPTH: usize = 200;

/// One population predicate, as the frontend sends it (camelCase JSON,
/// `kind`-tagged — the same shape as `FlowPopulationPredicate` in
/// `src/flow/sample.ts`). Note: the enum-level `rename_all` renames the
/// variants only; each struct variant carries its own `rename_all` so
/// its fields arrive camelCase too (`x_param` would otherwise be
/// expected on the wire and the TS client's `xParam` silently dropped).
#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum GatePredicate {
    #[serde(rename_all = "camelCase")]
    Range {
        param: String,
        min: Option<f64>,
        max: Option<f64>,
    },
    #[serde(rename_all = "camelCase")]
    Rect {
        x_param: String,
        y_param: String,
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        #[serde(default)]
        upper_exclusive: bool,
    },
    #[serde(rename_all = "camelCase")]
    Polygon {
        x_param: String,
        y_param: String,
        vertices: Vec<(f64, f64)>,
    },
    #[serde(rename_all = "camelCase")]
    Ellipse {
        x_param: String,
        y_param: String,
        cx: f64,
        cy: f64,
        rx: f64,
        ry: f64,
        rotation: Option<f64>,
    },
    #[serde(rename_all = "camelCase")]
    Quadrant {
        x_param: String,
        y_param: String,
        x_threshold: f64,
        y_threshold: f64,
        quadrant: String,
    },
    #[serde(rename_all = "camelCase")]
    Boolean {
        op: String,
        population_ids: Vec<String>,
    },
}

/// One population of a gating tree, as the frontend sends it.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GatePopulation {
    pub id: String,
    #[allow(dead_code)]
    pub name: String,
    pub parent_id: Option<String>,
    pub predicate: Option<GatePredicate>,
}

/// One population's evaluation: its event count only — never event arrays.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GateEvaluation {
    pub id: String,
    pub count: usize,
    pub pct_parent: f64,
    pub pct_total: f64,
}

/// Ray-cast point-in-polygon (even-odd rule), boundary-inclusive: a point
/// on a vertex or an edge counts as inside — the plot shows the boundary
/// inside the gate. Mirrors `pointInPolygon` in `src/flow/stats.ts`.
pub fn point_in_polygon(x: f64, y: f64, vertices: &[(f64, f64)]) -> bool {
    let n = vertices.len();
    for i in 0..n {
        let (x1, y1) = vertices[i];
        let (x2, y2) = vertices[(i + 1) % n];
        if x == x1 && y == y1 {
            return true;
        }
        let cross = (x - x1) * (y2 - y1) - (y - y1) * (x2 - x1);
        if cross == 0.0 {
            let dot = (x - x1) * (x - x2) + (y - y1) * (y - y2);
            if dot <= 0.0 {
                return true;
            }
        }
    }
    let mut inside = false;
    let mut j = n - 1;
    for i in 0..n {
        let (xi, yi) = vertices[i];
        let (xj, yj) = vertices[j];
        if (yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi {
            inside = !inside;
        }
        j = i;
    }
    inside
}

/// B-20: the engine holds only the columns its predicates reference
/// (cloned by `FlowStore::readable_named_columns`), keyed by parameter
/// name — never every column of the sample.
struct Engine<'a> {
    columns: HashMap<String, Vec<f32>>,
    event_count: usize,
    by_id: HashMap<&'a str, &'a GatePopulation>,
    masks: HashMap<String, Vec<bool>>,
}

impl<'a> Engine<'a> {
    fn column(&self, name: &str) -> Result<&[f32], String> {
        match self.columns.get(name) {
            Some(column) => Ok(column),
            None => Err(format!("Population gates on unknown parameter \"{name}\".")),
        }
    }

    /// One event against a non-boolean predicate, on the readable columns.
    fn test(&self, predicate: &GatePredicate, event: usize) -> Result<bool, String> {
        match predicate {
            GatePredicate::Range { param, min, max } => {
                let column = self.column(param)?;
                let v = column[event] as f64;
                if !v.is_finite() {
                    return Ok(false);
                }
                if let Some(min) = min {
                    if v < *min {
                        return Ok(false);
                    }
                }
                if let Some(max) = max {
                    if v >= *max {
                        return Ok(false);
                    }
                }
                Ok(true)
            }
            GatePredicate::Rect { x_param, y_param, x_min, x_max, y_min, y_max, upper_exclusive } => {
                let x = self.column(x_param)?[event] as f64;
                let y = self.column(y_param)?[event] as f64;
                let x_in = if *upper_exclusive { x < *x_max } else { x <= *x_max };
                let y_in = if *upper_exclusive { y < *y_max } else { y <= *y_max };
                Ok(x.is_finite() && y.is_finite() && x >= *x_min && x_in && y >= *y_min && y_in)
            }
            GatePredicate::Polygon { x_param, y_param, vertices } => {
                let x = self.column(x_param)?[event] as f64;
                let y = self.column(y_param)?[event] as f64;
                if !x.is_finite() || !y.is_finite() {
                    return Ok(false);
                }
                Ok(point_in_polygon(x, y, vertices))
            }
            GatePredicate::Ellipse { x_param, y_param, cx, cy, rx, ry, rotation } => {
                let x = self.column(x_param)?[event] as f64;
                let y = self.column(y_param)?[event] as f64;
                if !x.is_finite() || !y.is_finite() {
                    return Ok(false);
                }
                let theta = rotation.unwrap_or(0.0).to_radians();
                let (sin, cos) = theta.sin_cos();
                let dx = x - cx;
                let dy = y - cy;
                let u = (dx * cos + dy * sin) / rx;
                let v = (-dx * sin + dy * cos) / ry;
                Ok(u * u + v * v <= 1.0)
            }
            GatePredicate::Quadrant { x_param, y_param, x_threshold, y_threshold, quadrant } => {
                let x = self.column(x_param)?[event] as f64;
                let y = self.column(y_param)?[event] as f64;
                if !x.is_finite() || !y.is_finite() {
                    return Ok(false);
                }
                let right = x >= *x_threshold;
                let top = y >= *y_threshold;
                Ok(match quadrant.as_str() {
                    "Q1" => right && top,
                    "Q2" => !right && top,
                    "Q3" => !right && !top,
                    "Q4" => right && !top,
                    other => return Err(format!("Unknown quadrant \"{other}\" — expected Q1, Q2, Q3 or Q4.")),
                })
            }
            GatePredicate::Boolean { .. } => {
                Err("A boolean predicate is evaluated over populations, not single events.".to_string())
            }
        }
    }

    /// Resolve one population to its membership mask, parents first.
    /// `seen` is the cycle guard: a population already on the chain is
    /// refused, never silently treated as a root.
    fn resolve(&mut self, id: &str, seen: &mut Vec<String>) -> Result<Vec<bool>, String> {
        if let Some(mask) = self.masks.get(id) {
            return Ok(mask.clone());
        }
        // Clone the population's data out of the map first: resolving
        // the parent / referenced populations re-borrows `self`
        // mutably, so no borrow of `by_id` may be held across it.
        let (parent_id, predicate, pop_name) = {
            let Some(pop) = self.by_id.get(id) else {
                return Err(format!("Unknown population \"{id}\"."));
            };
            (pop.parent_id.clone(), pop.predicate.clone(), pop.name.clone())
        };
        if seen.iter().any(|s| s == id) {
            return Err(format!("Gating cycle at population \"{pop_name}\"."));
        }
        // Bug16-C4 (mirrors TS): resolution recurses over parent /
        // boolean chains; a child-first deep tree would overflow the
        // stack (a process abort in Rust) instead of refusing.
        if seen.len() >= MAX_GATING_DEPTH {
            return Err(format!(
                "Gating tree nested deeper than {MAX_GATING_DEPTH} levels at population \"{pop_name}\"."
            ));
        }
        seen.push(id.to_string());
        let mut mask = match &parent_id {
            None => vec![true; self.event_count],
            Some(parent) => self.resolve(parent, seen)?,
        };
        if let Some(predicate) = &predicate {
            match predicate {
                GatePredicate::Boolean { op, population_ids } => {
                    let mut refs: Vec<Vec<bool>> = Vec::with_capacity(population_ids.len());
                    for ref_id in population_ids {
                        if !self.by_id.contains_key(ref_id.as_str()) {
                            return Err(format!(
                                "Population \"{pop_name}\" references unknown population \"{ref_id}\"."
                            ));
                        }
                        refs.push(self.resolve(ref_id, seen)?);
                    }
                    for event in 0..self.event_count {
                        if !mask[event] {
                            continue;
                        }
                        mask[event] = match op.as_str() {
                            "and" => refs.iter().all(|m| m[event]),
                            "or" => refs.iter().any(|m| m[event]),
                            "not" => !refs[0][event],
                            other => {
                                return Err(format!(
                                    "Unknown boolean operator \"{other}\" — expected and, or or not."
                                ))
                            }
                        };
                    }
                }
                _ => {
                    for (event, keep) in mask.iter_mut().enumerate() {
                        if *keep && !self.test(predicate, event)? {
                            *keep = false;
                        }
                    }
                }
            }
        }
        seen.pop();
        self.masks.insert(id.to_string(), mask.clone());
        Ok(mask)
    }
}

/// Validate one population's shape — unknown parent, boolean arity and
/// operator, polygon vertex count, quadrant name — before anything is
/// resolved. `Engine::resolve` refuses some of these too, but only when
/// an event is actually tested: `not` over zero ids panics on `refs[0]`
/// instead, `not` over two ids silently uses only the first, and an
/// unknown operator / quadrant / short polygon with an empty parent mask
/// (or zero events) succeeds with a meaningless mask. Validation runs
/// up front so a malformed tree is refused, never silently accepted.
/// `by_id` is the tree the population belongs to; reference existence
/// is left to `resolve`, which refuses unknown references before any
/// event is tested.
fn validate_population(
    pop: &GatePopulation,
    by_id: &HashMap<&str, &GatePopulation>,
) -> Result<(), String> {
    if let Some(parent) = &pop.parent_id {
        if !by_id.contains_key(parent.as_str()) {
            return Err(format!("Population \"{}\" has unknown parent \"{parent}\".", pop.name));
        }
    }
    match &pop.predicate {
        Some(GatePredicate::Boolean { op, population_ids }) => match op.as_str() {
            "not" => {
                if population_ids.len() != 1 {
                    return Err(format!(
                        "Population \"{}\" uses NOT over {} populations — NOT takes exactly one.",
                        pop.name,
                        population_ids.len()
                    ));
                }
            }
            "and" | "or" => {
                if population_ids.len() < 2 {
                    return Err(format!(
                        "Population \"{}\" uses {op} over {} populations — AND / OR need at least two.",
                        pop.name,
                        population_ids.len()
                    ));
                }
            }
            other => {
                return Err(format!("Unknown boolean operator \"{other}\" — expected and, or or not."));
            }
        },
        Some(GatePredicate::Polygon { vertices, .. }) if vertices.len() < 3 => {
            return Err(format!("Population \"{}\" has a polygon with fewer than 3 vertices.", pop.name));
        }
        Some(GatePredicate::Quadrant { quadrant, .. }) if !matches!(quadrant.as_str(), "Q1" | "Q2" | "Q3" | "Q4") => {
            return Err(format!("Unknown quadrant \"{quadrant}\" — expected Q1, Q2, Q3 or Q4."));
        }
        _ => {}
    }
    Ok(())
}

/// Validate every population of a whole tree, in input order — the
/// pre-check `evaluate_gates` applies before resolving anything.
fn validate_gating_tree(
    populations: &[GatePopulation],
    by_id: &HashMap<&str, &GatePopulation>,
) -> Result<(), String> {
    for pop in populations {
        validate_population(pop, by_id)?;
    }
    Ok(())
}

/// Validate only the (sub)tree an export actually resolves: the
/// population, its ancestors, and (for boolean gates) its references,
/// transitively. An unrelated broken population elsewhere in the tree
/// does not block the export. `seen` cuts cycles — `Engine::resolve`
/// is the cycle guard and refuses them; validation must not loop first.
/// Unknown ids are skipped here: `resolve` refuses them.
fn validate_reachable_tree(
    by_id: &HashMap<&str, &GatePopulation>,
    population_id: &str,
) -> Result<(), String> {
    let mut stack = vec![population_id];
    let mut seen: HashSet<&str> = HashSet::new();
    while let Some(id) = stack.pop() {
        if !seen.insert(id) {
            continue;
        }
        let Some(pop) = by_id.get(id) else {
            continue;
        };
        validate_population(pop, by_id)?;
        if let Some(parent) = &pop.parent_id {
            stack.push(parent.as_str());
        }
        if let Some(GatePredicate::Boolean { population_ids, .. }) = &pop.predicate {
            for ref_id in population_ids {
                stack.push(ref_id.as_str());
            }
        }
    }
    Ok(())
}

/// B-20: the parameter names one predicate reads (deduped, in first-use
/// order). Boolean predicates read no column directly.
fn predicate_params(predicate: &GatePredicate, out: &mut Vec<String>) {
    let push = |name: &str, out: &mut Vec<String>| {
        if !out.iter().any(|n| n == name) {
            out.push(name.to_string());
        }
    };
    match predicate {
        GatePredicate::Range { param, .. } => push(param, out),
        GatePredicate::Rect { x_param, y_param, .. }
        | GatePredicate::Polygon { x_param, y_param, .. }
        | GatePredicate::Ellipse { x_param, y_param, .. }
        | GatePredicate::Quadrant { x_param, y_param, .. } => {
            push(x_param, out);
            push(y_param, out);
        }
        GatePredicate::Boolean { .. } => {}
    }
}

/// B-20: every parameter the (sub)tree rooted at `population_id` reads —
/// the population, its ancestors, and (for boolean gates) its
/// references, transitively. Unknown ids contribute nothing (the caller
/// validates / resolves them). Cycles are cut by `seen`.
fn reachable_params(
    by_id: &HashMap<&str, &GatePopulation>,
    population_id: &str,
) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut stack = vec![population_id];
    let mut seen: HashSet<&str> = HashSet::new();
    while let Some(id) = stack.pop() {
        if !seen.insert(id) {
            continue;
        }
        let Some(pop) = by_id.get(id) else {
            continue;
        };
        if let Some(predicate) = &pop.predicate {
            predicate_params(predicate, &mut out);
        }
        if let Some(parent) = &pop.parent_id {
            stack.push(parent.as_str());
        }
        if let Some(GatePredicate::Boolean { population_ids, .. }) = &pop.predicate {
            for ref_id in population_ids {
                stack.push(ref_id.as_str());
            }
        }
    }
    out
}

/// B-20: every parameter any population in the tree reads.
fn tree_params(populations: &[GatePopulation]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for pop in populations {
        if let Some(predicate) = &pop.predicate {
            predicate_params(predicate, &mut out);
        }
    }
    out
}

/// The membership mask of ONE population of a gating tree (seq 635,
/// FCS export): `true` for the events the population selects, in event
/// order. The mask is resolved through the same engine as
/// `evaluate_gates` — over the store's READABLE columns, so a gate
/// drawn on a logicle axis selects exactly the events the plot shows
/// inside it — and an unknown population id is refused, never silently
/// treated as the whole sample. The (sub)tree the export resolves is
/// validated the same way `evaluate_gates` validates the whole tree
/// (`validate_reachable_tree`): a malformed ancestor or boolean
/// reference — `not` over ≠ 1 ids, an unknown operator, a short
/// polygon, a bad quadrant — is refused with a clear error instead of
/// panicking or silently exporting the wrong population. `pub(crate)`:
/// the export command (`flow_export.rs`) is the only caller, and the
/// unit tests below.
#[cfg(test)]
pub fn population_mask(
    store: &FlowStore,
    sample_id: &str,
    populations: &[GatePopulation],
    population_id: &str,
) -> Result<Vec<bool>, String> {
    if !populations.iter().any(|p| p.id == population_id) {
        return Err(format!("Unknown population \"{population_id}\"."));
    }
    let by_id: HashMap<&str, &GatePopulation> = populations.iter().map(|p| (p.id.as_str(), p)).collect();
    validate_reachable_tree(&by_id, population_id)?;
    // B-20: clone only the columns this (sub)tree reads, not every
    // parameter of the sample, under the store lock.
    let names = reachable_params(&by_id, population_id);
    let (columns, event_count) = store.readable_named_columns(sample_id, &names)?;
    population_mask_from_columns(columns, event_count, populations, population_id)
}

/// The readable-column names the (sub)tree rooted at `population_id`
/// reads — the export snapshot captures exactly these under its lock,
/// so the mask below evaluates over the same sample state the writer
/// writes (never a second store read a concurrent compensation apply
/// can interleave with).
pub(crate) fn reachable_population_params(
    populations: &[GatePopulation],
    population_id: &str,
) -> Vec<String> {
    let by_id: HashMap<&str, &GatePopulation> = populations.iter().map(|p| (p.id.as_str(), p)).collect();
    reachable_params(&by_id, population_id)
}

/// `population_mask` over caller-captured readable columns (no store
/// read): the FCS export path, whose snapshot captured base columns,
/// compensation state and these readable columns under one lock.
/// Same validation and engine as `population_mask`.
pub(crate) fn population_mask_from_columns(
    columns: HashMap<String, Vec<f32>>,
    event_count: usize,
    populations: &[GatePopulation],
    population_id: &str,
) -> Result<Vec<bool>, String> {
    if !populations.iter().any(|p| p.id == population_id) {
        return Err(format!("Unknown population \"{population_id}\"."));
    }
    // Resolve through the same engine as `evaluate_gates`, over the
    // readable columns: resolving one population resolves its ancestors
    // and (for boolean gates) its references, with the same cycle /
    // unknown-parent / malformed-gate refusals — an unrelated broken
    // population elsewhere in the tree does not block this export.
    let by_id: HashMap<&str, &GatePopulation> = populations.iter().map(|p| (p.id.as_str(), p)).collect();
    validate_reachable_tree(&by_id, population_id)?;
    let mut engine = Engine { columns, event_count, by_id, masks: HashMap::new() };
    engine.resolve(population_id, &mut Vec::new())
}

/// Evaluate a whole gating tree over a loaded sample's READABLE columns.
/// Returns one count per population, in the tree's input order. Refuses
/// unknown parents / references, cycles, unknown parameters and malformed
/// boolean gates — never silently. `pub(crate)`: the Tauri command below
/// is the only caller, and the unit tests below.
pub fn evaluate_gates(
    store: &FlowStore,
    sample_id: &str,
    populations: &[GatePopulation],
) -> Result<Vec<GateEvaluation>, String> {
    let by_id: HashMap<&str, &GatePopulation> = populations.iter().map(|p| (p.id.as_str(), p)).collect();
    // The same shape checks `population_mask` applies to the export
    // subtree, over the whole tree here — plus the unknown-operator
    // refusal neither path had up front (an unknown op only errored
    // inside `resolve` when an event was actually tested).
    validate_gating_tree(populations, &by_id)?;
    // B-20: clone only the columns the tree's predicates reference,
    // not every parameter of the sample, under the store lock.
    let names = tree_params(populations);
    let (columns, event_count) = store.readable_named_columns(sample_id, &names)?;
    let mut engine = Engine { columns, event_count, by_id, masks: HashMap::new() };
    let root_count = event_count as f64;
    let mut out = Vec::with_capacity(populations.len());
    for pop in populations {
        let mask = engine.resolve(&pop.id, &mut Vec::new())?;
        let count = mask.iter().filter(|m| **m).count();
        let parent_count = match &pop.parent_id {
            // A parentless population reads against the whole sample, not
            // its own count: ad-hoc gated top-level populations (each
            // `parent_id: None` with a filter predicate, no "All events"
            // root) must report % Parent against the true event total
            // (BUG-REPORT #137). A parentless population's own count as
            // its baseline made every gated top-level population read
            // pct_parent = 100%.
            None => root_count,
            Some(parent) => engine.masks.get(parent).map(|m| m.iter().filter(|b| **b).count() as f64).unwrap_or(0.0),
        };
        out.push(GateEvaluation {
            id: pop.id.clone(),
            count,
            pct_parent: if parent_count == 0.0 { 0.0 } else { 100.0 * count as f64 / parent_count },
            pct_total: if root_count == 0.0 { 0.0 } else { 100.0 * count as f64 / root_count },
        });
    }
    Ok(out)
}

/// Tauri command: evaluate a gating tree over a loaded sample. The
/// result is per-population counts only — never event arrays.
///
/// B-20: async on the blocking pool (seq 248 pattern, as
/// `flow_import_fcs` in flow.rs) — the O(populations × events) mask
/// work ran on the sync main thread and froze the app per gate edit.
/// The store is reached through the moved `AppHandle` inside the
/// blocking closure, so no `State` borrow crosses the pool.
#[tauri::command]
pub async fn flow_evaluate_gates(
    app: tauri::AppHandle,
    sample_id: String,
    populations: Vec<GatePopulation>,
) -> Result<Vec<GateEvaluation>, String> {
    tokio::task::spawn_blocking(move || {
        let store = app.state::<FlowStore>();
        evaluate_gates(&store, &sample_id, &populations)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Six events on CD4 / CD8, hand-counted: the rect (CD4 1000–262144,
    /// CD8 0–1000) takes events 1 and 3 (0-based); the polygon takes 1 and
    /// 3; the ellipse (cx 8000, cy 120, rx 6000, ry 300) takes 1 and 3;
    /// Q1 takes none; Q2 takes events 2 and 4; NOT Q2 takes the other
    /// four; the rect's CD4 ≥ 4000 child takes 1 and 3.
    fn sample_store() -> FlowStore {
        let store = FlowStore::with_budget(1024 * 1024);
        store
            .insert(
                "g1",
                Some("Gate sample".to_string()),
                None,
                vec!["CD4".to_string(), "CD8".to_string()],
                vec![
                    vec![100.0, 8000.0, 110.0, 9000.0, 120.0, 5000.0],
                    vec![110.0, 120.0, 9000.0, 120.0, 9000.0, f32::NAN],
                ],
            )
            .expect("gate sample loads");
        store
    }

    fn tree() -> Vec<GatePopulation> {
        vec![
            GatePopulation { id: "root".to_string(), name: "All events".to_string(), parent_id: None, predicate: None },
            GatePopulation {
                id: "rect".to_string(),
                name: "Rect".to_string(),
                parent_id: Some("root".to_string()),
                predicate: Some(GatePredicate::Rect {
                    x_param: "CD4".to_string(),
                    y_param: "CD8".to_string(),
                    x_min: 1000.0,
                    x_max: 262144.0,
                    y_min: 0.0,
                    y_max: 1000.0,
                    upper_exclusive: false,
                }),
            },
            GatePopulation {
                id: "poly".to_string(),
                name: "Poly".to_string(),
                parent_id: Some("root".to_string()),
                predicate: Some(GatePredicate::Polygon {
                    x_param: "CD4".to_string(),
                    y_param: "CD8".to_string(),
                    vertices: vec![(1000.0, 0.0), (20000.0, 0.0), (20000.0, 500.0), (1000.0, 500.0)],
                }),
            },
            GatePopulation {
                id: "ell".to_string(),
                name: "Ellipse".to_string(),
                parent_id: Some("root".to_string()),
                predicate: Some(GatePredicate::Ellipse {
                    x_param: "CD4".to_string(),
                    y_param: "CD8".to_string(),
                    cx: 8000.0,
                    cy: 120.0,
                    rx: 6000.0,
                    ry: 300.0,
                    rotation: None,
                }),
            },
            GatePopulation {
                id: "q1".to_string(),
                name: "Q1".to_string(),
                parent_id: Some("root".to_string()),
                predicate: Some(GatePredicate::Quadrant {
                    x_param: "CD4".to_string(),
                    y_param: "CD8".to_string(),
                    x_threshold: 1000.0,
                    y_threshold: 1000.0,
                    quadrant: "Q1".to_string(),
                }),
            },
            GatePopulation {
                id: "q2".to_string(),
                name: "Q2".to_string(),
                parent_id: Some("root".to_string()),
                predicate: Some(GatePredicate::Quadrant {
                    x_param: "CD4".to_string(),
                    y_param: "CD8".to_string(),
                    x_threshold: 1000.0,
                    y_threshold: 1000.0,
                    quadrant: "Q2".to_string(),
                }),
            },
            GatePopulation {
                id: "notq2".to_string(),
                name: "Not Q2".to_string(),
                parent_id: Some("root".to_string()),
                predicate: Some(GatePredicate::Boolean { op: "not".to_string(), population_ids: vec!["q2".to_string()] }),
            },
            GatePopulation {
                id: "child".to_string(),
                name: "Rect child".to_string(),
                parent_id: Some("rect".to_string()),
                predicate: Some(GatePredicate::Range { param: "CD4".to_string(), min: Some(4000.0), max: None }),
            },
        ]
    }

    fn counts(evals: &[GateEvaluation]) -> Vec<(String, usize)> {
        evals.iter().map(|e| (e.id.clone(), e.count)).collect()
    }

    #[test]
    fn bug16c_deep_child_first_chain_refuses_by_name() {
        // Bug16-C4: resolution recursed over parent chains — a
        // child-first deep tree overflowed the stack. Refuse by name.
        let store = sample_store();
        let mut pops: Vec<GatePopulation> = Vec::new();
        for i in (0..5000usize).rev() {
            pops.push(GatePopulation {
                id: format!("p{i}"),
                name: format!("p{i}"),
                parent_id: if i == 0 { None } else { Some(format!("p{}", i - 1)) },
                predicate: None,
            });
        }
        let err = evaluate_gates(&store, "g1", &pops).expect_err("deep chain must refuse");
        assert!(err.contains("deeper than 200"), "refusal names the depth cap: {err}");
    }

    #[test]
    fn f3_all_gate_kinds_select_the_hand_counted_events() {
        let store = sample_store();
        let evals = evaluate_gates(&store, "g1", &tree()).expect("gates evaluate");
        assert_eq!(
            counts(&evals),
            vec![
                ("root".to_string(), 6),
                ("rect".to_string(), 2),
                ("poly".to_string(), 2),
                ("ell".to_string(), 2),
                ("q1".to_string(), 0),
                ("q2".to_string(), 2),
                ("notq2".to_string(), 4),
                ("child".to_string(), 2),
            ]
        );
        // Frequencies: the rect is 2/6 of the root; its child is all of it.
        let rect = &evals[1];
        assert!((rect.pct_parent - 100.0 * 2.0 / 6.0).abs() < 1e-9);
        assert!((rect.pct_total - 100.0 * 2.0 / 6.0).abs() < 1e-9);
        let child = &evals[7];
        assert!((child.pct_parent - 100.0).abs() < 1e-9);
        // The NaN event (index 5, CD8 NaN) passes no gate — it is in the
        // root only, never in a gated population.
        assert_eq!(evals[0].count, 6);
    }

    #[test]
    fn bug137_gated_top_level_populations_use_event_total_as_parent_baseline() {
        // BUG-REPORT #137 (Plane seq 624): ad-hoc gated top-level
        // populations — each `parent_id: None` with a filter predicate and
        // no "All events" root — must report % Parent / % Total against
        // the true event total (6 here), not against their own count.
        // Pre-fix this fails: a parentless population's own count was its
        // parent baseline, so every gated top-level population read
        // pct_parent = 100%.
        let store = sample_store();
        let pops = vec![
            GatePopulation {
                id: "hi".to_string(),
                name: "CD4 hi".to_string(),
                parent_id: None,
                predicate: Some(GatePredicate::Range { param: "CD4".to_string(), min: Some(1000.0), max: None }),
            },
            GatePopulation {
                id: "rect".to_string(),
                name: "Rect".to_string(),
                parent_id: None,
                predicate: Some(GatePredicate::Rect {
                    x_param: "CD4".to_string(),
                    y_param: "CD8".to_string(),
                    x_min: 1000.0,
                    x_max: 262144.0,
                    y_min: 0.0,
                    y_max: 1000.0,
                    upper_exclusive: false,
                }),
            },
            GatePopulation {
                id: "child".to_string(),
                name: "CD4 hi child".to_string(),
                parent_id: Some("hi".to_string()),
                predicate: Some(GatePredicate::Range { param: "CD4".to_string(), min: Some(8000.0), max: None }),
            },
            GatePopulation { id: "all".to_string(), name: "All events".to_string(), parent_id: None, predicate: None },
        ];
        let evals = evaluate_gates(&store, "g1", &pops).expect("gates evaluate");
        assert_eq!(counts(&evals), vec![("hi".to_string(), 3), ("rect".to_string(), 2), ("child".to_string(), 2), ("all".to_string(), 6)]);
        // 3 of 6 events: % Parent and % Total are both 50.
        assert!((evals[0].pct_parent - 50.0).abs() < 1e-9, "hi pct_parent: {}", evals[0].pct_parent);
        assert!((evals[0].pct_total - 50.0).abs() < 1e-9, "hi pct_total: {}", evals[0].pct_total);
        // 2 of 6 events: % Parent and % Total are both 100 * 2 / 6.
        assert!((evals[1].pct_parent - 100.0 * 2.0 / 6.0).abs() < 1e-9, "rect pct_parent: {}", evals[1].pct_parent);
        assert!((evals[1].pct_total - 100.0 * 2.0 / 6.0).abs() < 1e-9, "rect pct_total: {}", evals[1].pct_total);
        // The child still reads against its own parent (2 of 3), not the total.
        assert!((evals[2].pct_parent - 100.0 * 2.0 / 3.0).abs() < 1e-9, "child pct_parent: {}", evals[2].pct_parent);
        assert!((evals[2].pct_total - 100.0 * 2.0 / 6.0).abs() < 1e-9, "child pct_total: {}", evals[2].pct_total);
        // The unpredicated top-level population is 100% of everything.
        assert!((evals[3].pct_parent - 100.0).abs() < 1e-9);
        assert!((evals[3].pct_total - 100.0).abs() < 1e-9);
    }

    #[test]
    fn f3_gates_evaluate_on_transformed_values() {
        // The transform applied in the store moves the gate with it. A
        // "linear" transform (x2 here, the flow_store.rs convention)
        // doubles CD4: 200, 16000, 220, 18000, 240, 10000 — a rect bound
        // at 17000 then takes only the 18000 event.
        let store = sample_store();
        let spec = crate::flow_store::StoredTransform {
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
        store.apply_transform("g1", "CD4", &spec).expect("transform applies");
        let mut high = tree();
        high[1].predicate = Some(GatePredicate::Rect {
            x_param: "CD4".to_string(),
            y_param: "CD8".to_string(),
            x_min: 17000.0,
            x_max: 262144.0,
            y_min: 0.0,
            y_max: 1000.0,
            upper_exclusive: false,
        });
        let evals = evaluate_gates(&store, "g1", &high).expect("gates evaluate");
        assert_eq!(evals[1].count, 1, "the 17000 bound on doubled CD4 takes only the 18000 event");
    }

    #[test]
    fn f3_point_in_polygon_is_boundary_inclusive() {
        assert!(point_in_polygon(1000.0, 0.0, &[(1000.0, 0.0), (20000.0, 0.0), (20000.0, 500.0), (1000.0, 500.0)]));
        assert!(point_in_polygon(1000.0, 250.0, &[(1000.0, 0.0), (20000.0, 0.0), (20000.0, 500.0), (1000.0, 500.0)]));
        assert!(!point_in_polygon(999.0, 250.0, &[(1000.0, 0.0), (20000.0, 0.0), (20000.0, 500.0), (1000.0, 500.0)]));
        assert!(!point_in_polygon(21000.0, 250.0, &[(1000.0, 0.0), (20000.0, 0.0), (20000.0, 500.0), (1000.0, 500.0)]));
    }

    #[test]
    fn f3_bad_trees_are_refused() {
        let store = sample_store();
        // Unknown parent.
        let mut bad = tree();
        bad[1].parent_id = Some("nope".to_string());
        assert!(evaluate_gates(&store, "g1", &bad).is_err());
        // Unknown boolean reference.
        let mut bad = tree();
        bad[6].predicate = Some(GatePredicate::Boolean { op: "not".to_string(), population_ids: vec!["nope".to_string()] });
        assert!(evaluate_gates(&store, "g1", &bad).is_err());
        // NOT over two ids.
        let mut bad = tree();
        bad[6].predicate = Some(GatePredicate::Boolean {
            op: "not".to_string(),
            population_ids: vec!["q1".to_string(), "q2".to_string()],
        });
        assert!(evaluate_gates(&store, "g1", &bad).is_err());
        // Unknown parameter.
        let mut bad = tree();
        bad[1].predicate = Some(GatePredicate::Range { param: "Nope".to_string(), min: Some(0.0), max: None });
        assert!(evaluate_gates(&store, "g1", &bad).is_err());
        // Unknown sample.
        assert!(evaluate_gates(&store, "missing", &tree()).is_err());
        // A cycle: rect's parent becomes its own child.
        let mut bad = tree();
        bad[1].parent_id = Some("child".to_string());
        assert!(evaluate_gates(&store, "g1", &bad).is_err());
        // Unknown boolean operator — refused up front by the shared
        // validation, not only when an event is actually tested.
        let mut bad = tree();
        bad[6].predicate = Some(GatePredicate::Boolean { op: "xor".to_string(), population_ids: vec!["q2".to_string()] });
        assert!(evaluate_gates(&store, "g1", &bad).is_err());
        // AND over one id, OR over zero ids.
        let mut bad = tree();
        bad[6].predicate = Some(GatePredicate::Boolean { op: "and".to_string(), population_ids: vec!["q2".to_string()] });
        assert!(evaluate_gates(&store, "g1", &bad).is_err());
        let mut bad = tree();
        bad[6].predicate = Some(GatePredicate::Boolean { op: "or".to_string(), population_ids: vec![] });
        assert!(evaluate_gates(&store, "g1", &bad).is_err());
        // Polygon with fewer than 3 vertices.
        let mut bad = tree();
        bad[2].predicate = Some(GatePredicate::Polygon {
            x_param: "CD4".to_string(),
            y_param: "CD8".to_string(),
            vertices: vec![(1000.0, 0.0), (20000.0, 0.0)],
        });
        assert!(evaluate_gates(&store, "g1", &bad).is_err());
        // Unknown quadrant.
        let mut bad = tree();
        bad[4].predicate = Some(GatePredicate::Quadrant {
            x_param: "CD4".to_string(),
            y_param: "CD8".to_string(),
            x_threshold: 1000.0,
            y_threshold: 1000.0,
            quadrant: "Q5".to_string(),
        });
        assert!(evaluate_gates(&store, "g1", &bad).is_err());
    }

    #[test]
    fn f3_population_mask_returns_the_hand_counted_mask() {
        // The export path resolves the same mask the evaluate path
        // counts: the rect takes events 1 and 3 (0-based), NOT Q2 takes
        // the other four (0, 1, 3, 5 — the NaN event is not in Q2).
        let store = sample_store();
        let mask = population_mask(&store, "g1", &tree(), "rect").expect("rect mask resolves");
        assert_eq!(mask, vec![false, true, false, true, false, false]);
        let mask = population_mask(&store, "g1", &tree(), "notq2").expect("notq2 mask resolves");
        assert_eq!(mask, vec![true, true, false, true, false, true]);
    }

    #[test]
    fn f3_population_mask_refuses_malformed_trees() {
        // The export path (`population_mask`, the only path
        // `flow_export_fcs` uses) refuses the same malformed trees
        // `f3_bad_trees_are_refused` pins on the evaluate path — a
        // malformed tree stored in a project must refuse the export,
        // never panic in the Tauri command or silently export the wrong
        // population.
        let store = sample_store();
        // Unknown parent.
        let mut bad = tree();
        bad[1].parent_id = Some("nope".to_string());
        assert!(population_mask(&store, "g1", &bad, "rect").is_err());
        // Unknown boolean reference.
        let mut bad = tree();
        bad[6].predicate = Some(GatePredicate::Boolean { op: "not".to_string(), population_ids: vec!["nope".to_string()] });
        assert!(population_mask(&store, "g1", &bad, "notq2").is_err());
        // NOT over two ids — silently used only the first pre-fix.
        let mut bad = tree();
        bad[6].predicate = Some(GatePredicate::Boolean {
            op: "not".to_string(),
            population_ids: vec!["q1".to_string(), "q2".to_string()],
        });
        assert!(population_mask(&store, "g1", &bad, "notq2").is_err());
        // NOT over zero ids — panicked on `refs[0]` pre-fix (index out
        // of bounds inside the Tauri command).
        let mut bad = tree();
        bad[6].predicate = Some(GatePredicate::Boolean { op: "not".to_string(), population_ids: vec![] });
        assert!(population_mask(&store, "g1", &bad, "notq2").is_err());
        // AND over one id, OR over zero ids.
        let mut bad = tree();
        bad[6].predicate = Some(GatePredicate::Boolean { op: "and".to_string(), population_ids: vec!["q2".to_string()] });
        assert!(population_mask(&store, "g1", &bad, "notq2").is_err());
        let mut bad = tree();
        bad[6].predicate = Some(GatePredicate::Boolean { op: "or".to_string(), population_ids: vec![] });
        assert!(population_mask(&store, "g1", &bad, "notq2").is_err());
        // Unknown boolean operator — passed pre-checks pre-fix and only
        // errored if some event was actually tested.
        let mut bad = tree();
        bad[6].predicate = Some(GatePredicate::Boolean { op: "xor".to_string(), population_ids: vec!["q2".to_string()] });
        assert!(population_mask(&store, "g1", &bad, "notq2").is_err());
        // Polygon with fewer than 3 vertices.
        let mut bad = tree();
        bad[2].predicate = Some(GatePredicate::Polygon {
            x_param: "CD4".to_string(),
            y_param: "CD8".to_string(),
            vertices: vec![(1000.0, 0.0), (20000.0, 0.0)],
        });
        assert!(population_mask(&store, "g1", &bad, "poly").is_err());
        // Unknown quadrant.
        let mut bad = tree();
        bad[4].predicate = Some(GatePredicate::Quadrant {
            x_param: "CD4".to_string(),
            y_param: "CD8".to_string(),
            x_threshold: 1000.0,
            y_threshold: 1000.0,
            quadrant: "Q5".to_string(),
        });
        assert!(population_mask(&store, "g1", &bad, "q1").is_err());
        // A cycle: rect's parent becomes its own child.
        let mut bad = tree();
        bad[1].parent_id = Some("child".to_string());
        assert!(population_mask(&store, "g1", &bad, "rect").is_err());
        // Unknown sample / unknown population.
        assert!(population_mask(&store, "missing", &tree(), "rect").is_err());
        assert!(population_mask(&store, "g1", &tree(), "nope").is_err());
        // Scoping: a broken population elsewhere in the tree does NOT
        // block an export that never resolves it.
        let mut broken_elsewhere = tree();
        broken_elsewhere[2].predicate = Some(GatePredicate::Polygon {
            x_param: "CD4".to_string(),
            y_param: "CD8".to_string(),
            vertices: vec![(1000.0, 0.0), (20000.0, 0.0)],
        });
        broken_elsewhere[6].predicate = Some(GatePredicate::Boolean {
            op: "not".to_string(),
            population_ids: vec!["q1".to_string(), "q2".to_string()],
        });
        assert!(population_mask(&store, "g1", &broken_elsewhere, "rect").is_ok());
        // But a broken ancestor DOES block it.
        let mut broken_ancestor = tree();
        broken_ancestor[2].predicate = Some(GatePredicate::Polygon {
            x_param: "CD4".to_string(),
            y_param: "CD8".to_string(),
            vertices: vec![(1000.0, 0.0), (20000.0, 0.0)],
        });
        assert!(population_mask(&store, "g1", &broken_ancestor, "poly").is_err());
    }

    #[test]
    fn f3_predicate_json_matches_the_ts_shape() {
        // The wire shape the TS client sends (camelCase, kind-tagged)
        // must deserialize into the Rust enum — a mismatch here is a
        // silent None at the Tauri boundary.
        let rect: GatePredicate = serde_json::from_value(serde_json::json!({
            "kind": "rect", "xParam": "CD4", "yParam": "CD8",
            "xMin": 1000, "xMax": 262144, "yMin": 0, "yMax": 1000
        }))
        .expect("rect JSON deserialises");
        assert_eq!(
            rect,
            GatePredicate::Rect {
                x_param: "CD4".to_string(),
                y_param: "CD8".to_string(),
                x_min: 1000.0,
                x_max: 262144.0,
                y_min: 0.0,
                y_max: 1000.0,
                upper_exclusive: false
            }
        );
        let boolean: GatePredicate = serde_json::from_value(serde_json::json!({
            "kind": "boolean", "op": "not", "populationIds": ["q2"]
        }))
        .expect("boolean JSON deserialises");
        assert_eq!(
            boolean,
            GatePredicate::Boolean { op: "not".to_string(), population_ids: vec!["q2".to_string()] }
        );
        // The evaluation serialises camelCase for the TS contract.
        let value = serde_json::to_value(&GateEvaluation { id: "rect".to_string(), count: 3, pct_parent: 50.0, pct_total: 50.0 })
            .expect("evaluation serialises");
        assert_eq!(value["pctParent"], 50.0);
        assert!(value.get("pct_parent").is_none(), "no snake_case keys leak: {value}");
    }

    #[test]
    fn low41_upper_exclusive_rect_excludes_exact_maxima() {
        // Serde: the flag arrives camelCase; absent means inclusive (the
        // pre-Low41 wire shape keeps evaluating exactly as before).
        let exclusive: GatePredicate = serde_json::from_value(serde_json::json!({
            "kind": "rect", "xParam": "CD4", "yParam": "CD8",
            "xMin": 0, "xMax": 10, "yMin": 0, "yMax": 10, "upperExclusive": true
        }))
        .expect("exclusive rect JSON deserialises");
        assert!(matches!(exclusive, GatePredicate::Rect { upper_exclusive: true, .. }));

        // Fixture events (sample_store): (100,110) (8000,120) (110,9000)
        // (9000,120) (120,9000) (5000,NaN). A [0,8000) x [0,120) rect
        // exclusive takes only (100,110); inclusive also takes the
        // (8000,120) corner event.
        let rect_with = |upper_exclusive: bool| GatePredicate::Rect {
            x_param: "CD4".to_string(),
            y_param: "CD8".to_string(),
            x_min: 0.0,
            x_max: 8000.0,
            y_min: 0.0,
            y_max: 120.0,
            upper_exclusive,
        };
        let store = sample_store();
        let mut pops = vec![
            GatePopulation { id: "root".to_string(), name: "All".to_string(), parent_id: None, predicate: None },
            GatePopulation {
                id: "r".to_string(),
                name: "R".to_string(),
                parent_id: Some("root".to_string()),
                predicate: Some(rect_with(true)),
            },
        ];
        assert_eq!(evaluate_gates(&store, "g1", &pops).expect("exclusive evaluates")[1].count, 1);
        pops[1].predicate = Some(rect_with(false));
        assert_eq!(evaluate_gates(&store, "g1", &pops).expect("inclusive evaluates")[1].count, 2);
    }
}

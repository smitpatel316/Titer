#!/usr/bin/env python3
"""Titer day-to-day readiness battery — full-loop driver (Hatch-side, headless).

Per file: import -> run the analyses the data supports -> export .hlx, .pzfx,
.prism -> re-import each export -> verify cell-identical tables + reproduced
analyses (same results as the first run, by canonical result hash).

Drives the shipped Linux AppImage via its in-process MCP server
(Streamable HTTP; discovery.json holds endpoint + token — the token is read
into memory only, never logged). Call patterns follow
scripts/smoke-test-mcp-phase2.py.

In-repo adoption (seq 188, 2.0.24): this file is scripts/battery-driver.py.
Changes vs the out-of-tree 1.6.2/1.7.1 driver it descends from:
  - the exact tool-count assert is a REQUIRED_TOOLS presence check (the
    count moves every release; the battery only needs its 10 tools);
  - manifest paths are relative to the corpus root — the directory
    containing test-corpus/ (testdata entries are tests/testdata/...
    under the same root) — and resolved against --corpus-root;
  - the SSE decode and the verdict decision are pure helpers
    (parse_sse_text, decide_verdict) so the checks.ts pins can drive them;
  - `requests` imports lazily, so importing this module for its pure
    helpers does not need it installed.
Everything else — per-file loop, verdict taxonomy, resume state — is
unchanged, so tallies compare across runs.

Usage:
  python3 scripts/battery-driver.py <discovery.json> --files <manifest.json>
      --out-dir <dir> --start N --count M [--plan coverage-final.json]
      [--corpus-root <dir>]
  Files manifest: {"files": [{"path": ..., "class": "real|reject|synthetic|testdata"}]}
  Writes per-file JSONL to out-dir/per-file/<slug>.jsonl and a resume state
  file out-dir/progress.json. Exit 0 only if every attempted file passed
  (expected-reject files pass when the import rejects plainly).

Variant -> (base analysis type, params) mapping: the 56 method-variant keys
from tests/battery/coverage-plan.json resolve onto the code's 60 base
types (src-tauri/src/mcp.rs ANALYSIS_TYPES, main @bbb21131):
  compare-two-groups:* via {paired, gaussian, equalVariance, ratio}
  binding-saturation:* via {model}; dose-response-special:* via {model}
  anderson-darling / dagostino-pearson / normality-kolmogorov-smirnov via
  shapiro-wilk + {test: ...} (src/stats/column/shapiro-wilk.ts, project-file.ts:324)
"""
import argparse
import hashlib
import json
import os
import sys
import time

try:
    import requests
except ImportError:  # pure helpers (variant map, SSE decode, verdict) need only stdlib
    requests = None

# Tools the battery actually calls. A presence check, NOT an exact count:
# the total moves every release (51 -> 52 -> 74) and the battery must not
# break when an unrelated tool is added. If the battery ever needs a new
# tool, add its name here AND to the checks.ts pin 6 list check.
REQUIRED_TOOLS = [
    "titer_import_prism",
    "titer_save_project",
    "titer_open_project",
    "titer_list_tables",
    "titer_read_table_summary",
    "titer_run_analysis",
    "titer_read_job",
    "titer_read_results",
    "titer_list_jobs",
    "titer_close_project",
]


def parse_sse_text(text):
    """Parse a text/event-stream body into the last data-frame JSON object.

    Pure helper (no I/O): decode is the caller's job — it must decode the
    raw bytes as UTF-8 and split on '\\n' ONLY. requests' r.text decodes
    text/event-stream with no charset as ISO-8859-1, and splitlines()
    also splits on \\x85 — UTF-8 byte 0x85 inside multi-byte chars
    (e.g. U+2085 in "ΔOD₅₉₅ (µM)", Cyrillic U+0445) chops the data
    line mid-JSON -> JSONDecodeError -> false FAIL-SNAPSHOT. The
    original battery's 3 FAIL-SNAPSHOT files were this driver bug,
    not Titer.
    """
    data = None
    for line in text.split("\n"):
        if line.startswith("data:"):
            payload = line[5:].strip()
            if payload:
                data = json.loads(payload)
    if data is None:
        raise RuntimeError(f"no data frame in SSE response: {text[:200]}")
    return data


def decide_verdict(verdict):
    """Verdict for one file, from its recorded stages. Pure helper.

    PASS: no bugs AND every export/reimport verified AND >=1 analysis ran
    (or the file legitimately supports none — empty/edge tables, i.e. a
    probe-only plan of just descriptive-statistics). PARTIAL: verified
    round-trip but zero analyses ran. FAIL: any bug present, or any
    export/reimport unverified. FAIL-IMPORT / PASS-REJECT are import-stage
    verdicts set by run_file, never by this function.
    """
    failed = verdict.get("bugs", [])
    analyses = verdict.get("analyses", {})
    n_an_ok = sum(1 for a in analyses.values() if a.get("ok"))
    re_ok = all(r.get("ok") or r.get("expected")
                for r in verdict.get("reimports", {}).values())
    ex_ok = all(e.get("ok") or e.get("expected_fail")
                for e in verdict.get("exports", {}).values())
    if failed or not (re_ok and ex_ok):
        return "FAIL"
    if n_an_ok == 0 and verdict.get("plan") != ["descriptive-statistics"]:
        return "PARTIAL"
    return "PASS"

# ---------------------------------------------------------------- MCP client
class Mcp:
    def __init__(self, discovery_path):
        if requests is None:
            raise RuntimeError("the battery driver needs the Python 'requests' package to drive MCP")
        disc = json.load(open(discovery_path))
        self.endpoint = disc["endpoint"]
        self.token = disc["token"]  # memory only; never printed/logged
        self.session = requests.Session()
        self.sid = None
        self.counter = 1
        self.H = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "MCP-Protocol-Version": "2025-11-25",
            "Authorization": f"Bearer {self.token}",
        }

    def rpc(self, method, params=None, notif=False):
        body = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            body["params"] = params
        if not notif:
            body["id"] = self.counter
            self.counter += 1
        h = dict(self.H)
        if self.sid:
            h["Mcp-Session-Id"] = self.sid
        r = self.session.post(self.endpoint, headers=h, json=body, timeout=120)
        if notif:
            return None
        if r.status_code != 200:
            raise RuntimeError(f"HTTP {r.status_code}: {r.text[:300]}")
        if "mcp-session-id" in r.headers:
            self.sid = r.headers["mcp-session-id"]
        ct = r.headers.get("content-type", "")
        if "application/json" in ct:
            return r.json()
        # SSE bodies arrive as raw bytes: decode as UTF-8 and hand the text
        # to parse_sse_text (see its docstring for why r.text/splitlines
        # chops multi-byte characters).
        text = r.content.decode("utf-8", errors="strict")
        return parse_sse_text(text)

    def tool_raw(self, name, arguments=None):
        out = self.rpc("tools/call", {"name": name, "arguments": arguments or {}})
        if "error" in out:
            raise RuntimeError(f"{name} RPC error: {out['error']}")
        return out["result"]

    def tool(self, name, arguments=None):
        res = self.tool_raw(name, arguments)
        if res.get("isError"):
            text = "".join(c.get("text", "") for c in res.get("content", []))
            raise RuntimeError(f"{name} tool error: {text[:500]}")
        text = "".join(c.get("text", "") for c in res.get("content", []))
        return json.loads(text)

    def tool_error(self, name, arguments=None):
        res = self.tool_raw(name, arguments)
        if not res.get("isError"):
            raise RuntimeError(f"{name} unexpectedly succeeded")
        return "".join(c.get("text", "") for c in res.get("content", []))

    def initialize(self):
        init = self.rpc("initialize", {
            "protocolVersion": "2025-11-25", "capabilities": {},
            "clientInfo": {"name": "battery-full-loop", "version": "1"},
        })
        assert init["result"]["protocolVersion"] == "2025-11-25", init
        self.rpc("notifications/initialized", notif=True)
        lst = self.rpc("tools/list")
        names = [t["name"] for t in lst["result"]["tools"]]
        missing = [t for t in REQUIRED_TOOLS if t not in names]
        assert not missing, f"battery tools missing from tools/list: {missing} (got {len(names)} tools)"
        return names

# ------------------------------------------------------- variant -> (base, params)
def variant_to_call(variant):
    if variant.startswith("compare-two-groups:"):
        m = variant.split(":", 1)[1]
        base = {"paired": False, "gaussian": True, "equalVariance": True,
                "ratio": False, "tails": "two-sided"}
        if m == "unpaired-t":
            pass
        elif m == "welch-t":
            base["equalVariance"] = False
        elif m == "mann-whitney":
            base["gaussian"] = False
        elif m == "wilcoxon":
            base["gaussian"] = False
            base["paired"] = True
        elif m == "paired-t":
            base["paired"] = True
        elif m == "ratio-paired-t":
            base["paired"] = True
            base["ratio"] = True
        else:
            raise ValueError(f"unknown compare-two-groups variant {variant}")
        return ("compare-two-groups", base)
    if variant.startswith("binding-saturation:"):
        return ("binding-saturation", {"model": variant.split(":", 1)[1]})
    if variant.startswith("dose-response-special:"):
        return ("dose-response-special", {"model": variant.split(":", 1)[1]})
    if variant == "anderson-darling":
        return ("shapiro-wilk", {"test": "anderson-darling"})
    if variant == "dagostino-pearson":
        return ("shapiro-wilk", {"test": "dagostino-pearson"})
    if variant == "normality-kolmogorov-smirnov":
        return ("shapiro-wilk", {"test": "kolmogorov-smirnov"})
    return (variant, {})

def dataset_names(summary):
    cols = summary.get("columns") or []
    return [c.get("name") for c in cols if c.get("name")]

def param_attempts(variant, base, summary):
    """Param dicts to try, in order. Most analyses run on defaults; a few
    need their target/columns named (else they fail with a data-shape error
    that is a driver gap, not an app bug)."""
    if variant == "monte-carlo":
        return [{"targetAnalysis": "descriptive-statistics",
                 "summaryStatistic": "Mean", "repeats": 100, "seed": 42},
                {"targetAnalysis": "linear-regression",
                 "summaryStatistic": "Slope", "repeats": 100, "seed": 42},
                {"targetAnalysis": "correlation",
                 "summaryStatistic": "r", "repeats": 100, "seed": 42}]
    if variant == "nonlinear-regression":
        # model is REQUIRED ("Choose a standard curve to fit") — try the
        # standard dose-response curve, then decay, then a line.
        return [{"model": "sigmoidal-4pl-logx"},
                {"model": "one-phase-decay"},
                {"model": "line"}]
    if variant == "roc-curve":
        names = dataset_names(summary)
        attempts = [{}]
        if len(names) >= 2:
            attempts.append({"truth": names[1], "score": names[0]})
            attempts.append({"truth": names[0], "score": names[1]})
        return attempts
    if variant == "one-sample-t":
        return [{"hypotheticalValue": 0, "tails": "two-sided", "gaussian": True}]
    return [{}]

# Table types each base analysis can plausibly run on (Prism semantics;
# the driver tries candidate tables in import order until one succeeds).
# Must stay the inversion of ANALYSIS_OPTIONS_BY_TABLE
# (src/views/analyses/index.ts, meta entries compare-many-groups /
# interpolate expanded) — the MCP gate (store/mcp-dispatch.ts) refuses
# anything else, so a wrong entry records a permanent ok:false. The
# checks.ts seq188 pin asserts the corrected entries against that table.
APPLICABLE = {
    "descriptive-statistics": ["column", "multiple"],  # app offers it on column/multiple only — NOT xy/grouped (Mac heavy lane, Nov 17; overclaim wasted attempts, 0 analyses on xy/grouped-only files)
    "frequency-distribution": ["column", "grouped"],
    "compare-two-groups": ["column", "multiple"],
    "one-sample-t": ["column"],
    "anova": ["column"],
    "kruskal-wallis": ["column"],
    "rm-anova": ["column", "grouped"],
    "friedman": ["column"],
    "mixed-effects": ["grouped", "column"],
    "shapiro-wilk": ["column", "multiple"],
    "kolmogorov-smirnov": ["column"],
    "outliers": ["column", "grouped", "multiple"],
    "monte-carlo": ["column", "xy", "grouped"],
    "bland-altman": ["column", "xy"],
    "roc-curve": ["column", "xy"],
    "correlation": ["xy", "multiple", "column"],
    "linear-regression": ["xy", "multiple"],
    "deming-regression": ["xy"],
    "simple-logistic-regression": ["xy"],
    "area-under-curve": ["xy"],
    "nonlinear-regression": ["xy", "multiple"],
    "dose-response-special": ["xy"],
    "binding-saturation": ["xy"],
    "binding-kinetics": ["xy"],
    "enzyme-inhibition": ["xy"],
    "spline-lowess": ["xy"],
    "two-way-anova": ["grouped"],
    "three-way-anova": ["grouped"],
    "multiple-t-tests": ["column", "grouped"],
    "nested-t-test": ["nested"],
    "nested-anova": ["nested"],
    "correlation-matrix": ["multiple", "column", "xy"],
    "multiple-regression": ["multiple", "xy"],
    "multiple-logistic-regression": ["multiple", "xy"],
    "poisson-regression": ["multiple", "xy", "column"],
    "principal-component-analysis": ["multiple", "column"],
    "k-means": ["multiple", "column"],
    "cox-proportional-hazards": ["multiple"],
    "cox": ["survival"],
    "survival": ["survival", "multiple"],
    "chi-square": ["contingency"],
    "mcnemar": ["contingency"],
    "transform-data": ["column", "xy", "grouped"],
    "transform-concentrations": ["xy"],
    "remove-baseline": ["column", "xy", "grouped"],
    "normalize": ["column", "xy", "grouped"],
    "transpose": ["column", "xy", "grouped"],
    "prune-rows": ["column", "xy", "grouped"],
    "fraction-of-total": ["column", "grouped", "parts-of-whole"],  # #676: the app offers it on Parts of Whole (its home analysis), so the pie-chart tables' plan variant applies there
    "row-means-totals": ["column", "grouped"],
    "smooth-differentiate-integrate": ["xy"],
    "plot-function": ["xy"],
    "extract-rearrange": ["multiple"],
}

# .pzfx / .prism writers FAIL the whole write on nested/multiple tables.
WRITER_UNSUPPORTED = {"nested", "multiple"}

def canon(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), default=str)

def sha(obj):
    return hashlib.sha256(canon(obj).encode()).hexdigest()[:16]


# ---------------------------------------------------------------- per-file loop
class Runner:
    def __init__(self, mcp, out_dir, rerun_cap=3, hlx_rerun_cap=6):
        self.mcp = mcp
        self.out_dir = out_dir
        self.rerun_cap = rerun_cap
        self.hlx_rerun_cap = hlx_rerun_cap
        os.makedirs(os.path.join(out_dir, "per-file"), exist_ok=True)

    def log(self, slug, rec):
        rec["ts"] = time.strftime("%H:%M:%S")
        with open(os.path.join(self.out_dir, "per-file", slug + ".jsonl"), "a") as f:
            f.write(json.dumps(rec) + "\n")

    def wait_tables_stable(self, pid, timeout_s=60):
        """Poll list_tables until two consecutive reads agree (the snapshot
        can lag an open/import: list_tables may return ids the read path
        doesn't know yet, or the fresh-project 'Table 1' before the real
        tables publish — the 08fe68af visibility-lag race on the open path).
        CAREFUL: two agreeing reads of the STALE blank project ([Table 1])
        are NOT stability — a 17.7 MB .hlx took ~14 s to publish its 18
        tables. While the list is exactly the blank-project signature,
        keep polling until it changes or the timeout expires."""
        prev = None
        deadline = time.time() + timeout_s
        while time.time() < deadline:
            try:
                tabs = self.mcp.tool("titer_list_tables", {"project_id": pid})["tables"]
            except Exception:
                time.sleep(1)
                continue
            cur = tuple((t.get("id"), t.get("name")) for t in tabs)
            blank = len(cur) == 1 and cur[0][1] == "Table 1"
            if cur == prev and cur and not blank:
                return
            prev = cur
            time.sleep(2)

    def wait_idle(self, pid, timeout_s=120):
        """Wait until the project window has no Running/Queued job (big
        imports keep finalizing after the import tool returns; starting an
        analysis earlier gets 'Still waiting ... project window may be
        busy'). NOTE: titer_list_jobs returns lowercase statuses
        ('running'/'queued'/'done') — a capitalized comparison never
        matches and the wait silently returns at once."""
        deadline = time.time() + timeout_s
        while time.time() < deadline:
            try:
                jobs = self.mcp.tool("titer_list_jobs", {"project_id": pid}).get("jobs", [])
            except Exception:
                return
            if not any(str(j.get("status", "")).lower() in ("running", "queued") for j in jobs):
                return
            time.sleep(2)

    def run_analysis_sync(self, pid, table_id, base, params, timeout_s=180):
        # Retry if the window is still busy with a previous job (import
        # finalizing on big files). DO NOT just sleep-and-recall: every
        # titer_run_analysis call enqueues a NEW job and then errors
        # "Still waiting on job <earlier> (status: Queued)" while any
        # earlier job is live — recalling every 5 s enqueues a duplicate
        # per retry and the busy window never clears (seq-188 file 135:
        # jobs 9675-9699, one per retry, ~35 s apart, driver never
        # receiving a job_id). Wait for the queue to drain first.
        last_err = None
        for _ in range(12):
            try:
                run = self.mcp.tool("titer_run_analysis", {
                    "project_id": pid, "table_id": table_id,
                    "analysis_type": base, **({"params": params} if params else {}),
                })
                break
            except Exception as e:
                last_err = e
                if "Still waiting" in str(e):
                    self.wait_idle(pid, timeout_s=300)
                    continue
                raise
        else:
            raise RuntimeError(f"run_analysis stayed busy: {last_err}")
        job_id, aid = run["job_id"], run["analysis_id"]
        job = None
        deadline = time.time() + timeout_s
        while time.time() < deadline:
            job = self.mcp.tool("titer_read_job", {"job_id": job_id})
            if job.get("status") in ("done", "error", "cancelled"):
                break
            time.sleep(1)
        if not job or job.get("status") != "done":
            raise RuntimeError(f"job {job_id} ended {job.get('status') if job else 'unknown'}: {str(job)[:300]}")
        res = self.mcp.tool("titer_read_results", {"project_id": pid, "analysis_id": aid})
        if res.get("status") != "computed":
            raise RuntimeError(f"results status {res.get('status')}: {str(res)[:300]}")
        return aid, res

    def snapshot_tables(self, pid):
        tables = self.mcp.tool("titer_list_tables", {"project_id": pid})["tables"]
        snap = {}
        for t in tables:
            tid = t["id"]
            summ = self.mcp.tool("titer_read_table_summary", {
                "project_id": pid, "table_id": tid,
                "include_values": True, "max_rows": 1000})
            snap[tid] = {"name": t.get("name"),
                         "type": (t.get("table_type") or "").lower(),
                         "summary": summ}
        return snap

    def close(self, pid):
        try:
            r = self.mcp.tool("titer_close_project", {"project_id": pid, "save": "discard"})
            return bool(r.get("closed"))
        except Exception as e:
            return f"close failed: {e}"

    def run_file(self, path, cls, plan_variants):
        name = os.path.basename(path)
        slug = name.replace(".", "_")
        file_out = os.path.join(self.out_dir, "exports", slug)
        os.makedirs(file_out, exist_ok=True)
        verdict = {"file": name, "path": path, "class": cls, "plan": plan_variants,
                   "import": None, "analyses": {}, "exports": {}, "reimports": {},
                   "verdict": None, "bugs": []}
        self.log(slug, {"event": "start", "file": name, "class": cls})
        # 1. import
        try:
            imp = self.mcp.tool("titer_import_prism", {"path": path})
            pid = imp["project_id"]
            verdict["import"] = {"ok": True, "project_id": pid,
                                 "tables": imp.get("imported_tables"),
                                 "warnings": imp.get("warnings")}
        except Exception as e:
            verdict["import"] = {"ok": False, "error": str(e)[:500]}
            if cls == "reject":
                verdict["verdict"] = "PASS-REJECT"
                self.log(slug, {"event": "verdict", "verdict": "PASS-REJECT",
                                "import_error": str(e)[:300]})
                return verdict
            verdict["verdict"] = "FAIL-IMPORT"
            verdict["bugs"].append({"stage": "import", "error": str(e)[:500]})
            self.log(slug, {"event": "verdict", "verdict": "FAIL-IMPORT", "error": str(e)[:300]})
            return verdict
        if cls == "reject":
            verdict["verdict"] = "FAIL-REJECT-NOT-REJECTED"
            verdict["bugs"].append({"stage": "import", "error": "expected-reject file imported without error"})
            self.log(slug, {"event": "verdict", "verdict": "FAIL-REJECT-NOT-REJECTED",
                            "error": "expected-reject file imported without error"})
            self.close(pid)
            return verdict
        time.sleep(1)  # post-import settle (08fe68af visibility-lag race)
        try:
            self.wait_tables_stable(pid)
            self.wait_idle(pid)
            snap0 = self.snapshot_tables(pid)
        except Exception as e:
            verdict["verdict"] = "FAIL-SNAPSHOT"
            verdict["bugs"].append({"stage": "snapshot", "error": str(e)[:500]})
            # Log the snapshot exception in full instead of swallowing it
            # (re-run fix: a FAIL-SNAPSHOT must carry its cause in the JSONL).
            self.log(slug, {"event": "snapshot_error", "error": str(e)[:2000]})
            self.log(slug, {"event": "verdict", "verdict": "FAIL-SNAPSHOT",
                            "error": str(e)[:300]})
            self.close(pid)
            return verdict
        verdict["tables"] = {tid: {"name": s["name"], "type": s["type"],
                                    "rows": s["summary"].get("rows"),
                                    "truncated": (s["summary"].get("rows") or 0) > 1000}
                             for tid, s in snap0.items()}
        self.log(slug, {"event": "imported", "tables": verdict["tables"]})
        # 2. analyses the data supports
        for variant in plan_variants:
            base, params = variant_to_call(variant)
            cands = [tid for tid, s in snap0.items()
                     if s["type"] in APPLICABLE.get(base, [])]
            ran = None
            last_err = None
            skipped_types = set()
            for tid in cands:
                ttype = snap0[tid]["type"]
                if ttype in skipped_types:
                    continue
                for attempt in param_attempts(variant, base, snap0[tid]["summary"]):
                    merged = dict(params)
                    merged.update(attempt)
                    try:
                        aid, res = self.run_analysis_sync(pid, tid, base, merged)
                        ran = {"table_id": tid, "table": snap0[tid]["name"],
                               "analysis_id": aid, "hash": sha(res.get("result", res)),
                               "base": base, "params": merged}
                        break
                    except Exception as e:
                        last_err = str(e)[:300]
                        # "not offered for <type> tables" is per table TYPE, not
                        # per table — no other table of that type will offer it.
                        if "is not offered for" in last_err:
                            skipped_types.add(ttype)
                            break
                if ran:
                    break
            if ran:
                verdict["analyses"][variant] = {"ok": True, **ran}
            else:
                verdict["analyses"][variant] = {"ok": False, "error": last_err,
                                                "candidates": len(cands)}
            self.log(slug, {"event": "analysis", "variant": variant,
                            "result": verdict["analyses"][variant]})
        # 3. exports (hlx, pzfx, prism)
        has_unsupported = any(s["type"] in WRITER_UNSUPPORTED for s in snap0.values())
        for fmt in ("hlx", "pzfx", "prism"):
            out_path = os.path.join(file_out, name.rsplit(".", 1)[0] + "." + fmt)
            try:
                saved = self.mcp.tool("titer_save_project", {
                    "project_id": pid, "path": out_path, "format": fmt})
                size = os.path.getsize(out_path) if os.path.isfile(out_path) else -1
                verdict["exports"][fmt] = {"ok": size > 0, "path": out_path,
                                           "size": size, "reported": saved}
                if size <= 0:
                    verdict["bugs"].append({"stage": f"export-{fmt}",
                                            "error": f"empty/missing export file ({size} bytes)"})
            except Exception as e:
                expect_fail = fmt in ("pzfx", "prism") and has_unsupported
                verdict["exports"][fmt] = {"ok": False, "error": str(e)[:500],
                                           "expected_fail": expect_fail}
                if not expect_fail:
                    verdict["bugs"].append({"stage": f"export-{fmt}", "error": str(e)[:500]})
            self.log(slug, {"event": "export", "format": fmt,
                            "result": verdict["exports"][fmt]})
            time.sleep(1)
        # 4. re-import each export + verify cells + re-run analyses
        for fmt in ("hlx", "pzfx", "prism"):
            exp = verdict["exports"][fmt]
            if not exp.get("ok"):
                verdict["reimports"][fmt] = {"ok": False, "skipped": "export failed",
                                             "expected": exp.get("expected_fail", False)}
                continue
            try:
                if fmt == "hlx":
                    re = self.mcp.tool("titer_open_project", {"path": exp["path"]})
                else:
                    re = self.mcp.tool("titer_import_prism", {"path": exp["path"]})
                pid2 = re["project_id"]
            except Exception as e:
                verdict["reimports"][fmt] = {"ok": False, "error": str(e)[:500]}
                verdict["bugs"].append({"stage": f"reimport-{fmt}", "error": str(e)[:500]})
                continue
            time.sleep(1)
            try:
                self.wait_tables_stable(pid2)
                self.wait_idle(pid2)
                snap1 = self.snapshot_tables(pid2)
            except Exception as e:
                verdict["reimports"][fmt] = {"ok": False, "error": f"snapshot: {e}"[:500]}
                verdict["bugs"].append({"stage": f"reimport-{fmt}-snapshot", "error": str(e)[:500]})
                self.close(pid2)
                continue
            # match tables by (name, type); compare cell values canonically
            by_key0 = {(s["name"], s["type"]): s for s in snap0.values()}
            by_key1 = {(s["name"], s["type"]): s for s in snap1.values()}
            cell_ok, cell_detail = True, {}
            for key, s0 in by_key0.items():
                s1 = by_key1.get(key)
                if s1 is None:
                    cell_ok = False
                    cell_detail[str(key)] = "missing after reimport"
                    continue
                # compare cell values AND column names canonically (a rename
                # like MitoFactory -> 'MitoFactory 2' must count as DIFFERS)
                v0 = {"columns": [c.get("name") for c in s0["summary"].get("columns", [])],
                      "values": s0["summary"].get("values")}
                v1 = {"columns": [c.get("name") for c in s1["summary"].get("columns", [])],
                      "values": s1["summary"].get("values")}
                same = canon(v0) == canon(v1)
                if not same:
                    cell_ok = False
                cell_detail[str(key)] = "identical" if same else "DIFFERS"
            extra = [str(k) for k in by_key1 if k not in by_key0]
            if extra:
                cell_detail["extra_tables"] = extra
                # .hlx is Titer's own round-trip: the table set must be
                # identical, so an invented/duplicated table fails the
                # reimport. .pzfx/.prism go through the Prism importer,
                # which may surface tables the export did not create —
                # record those, but do not fail on them here.
                if fmt == "hlx":
                    cell_ok = False
            # re-run a sample of the analyses that ran the first time; compare hashes
            # (.hlx re-runs all; .pzfx/.prism re-run the first --rerun-cap, since
            # those formats promise tables (+params for .prism), not results)
            rerun = {}
            ok_first = [v for v, f in verdict["analyses"].items() if f.get("ok")]
            cap = self.hlx_rerun_cap if fmt == "hlx" else self.rerun_cap
            sample = ok_first[:cap]
            for variant in sample:
                base, _ = variant_to_call(variant)
                first = verdict["analyses"][variant]
                params = first.get("params", {})
                key = (snap0[first["table_id"]]["name"], snap0[first["table_id"]]["type"])
                tid1 = next((tid for tid, s in snap1.items()
                             if (s["name"], s["type"]) == key), None)
                if tid1 is None:
                    rerun[variant] = {"ok": False, "error": "table missing after reimport"}
                    continue
                try:
                    _, res = self.run_analysis_sync(pid2, tid1, base, params)
                    h = sha(res.get("result", res))
                    rerun[variant] = {"ok": h == first["hash"], "hash": h,
                                      "first_hash": first["hash"]}
                except Exception as e:
                    rerun[variant] = {"ok": False, "error": str(e)[:300]}
            verdict["reimports"][fmt] = {"ok": cell_ok and all(r.get("ok") for r in rerun.values()),
                                         "cells": cell_detail, "rerun": rerun}
            if not verdict["reimports"][fmt]["ok"]:
                verdict["bugs"].append({"stage": f"reimport-{fmt}",
                                        "cells": cell_detail,
                                        "rerun": {k: v for k, v in rerun.items() if not v.get("ok")}})
            self.log(slug, {"event": "reimport", "format": fmt,
                            "result": verdict["reimports"][fmt]})
            self.close(pid2)
        self.close(pid)
        verdict["verdict"] = decide_verdict(verdict)
        n_an_ok = sum(1 for a in verdict["analyses"].values() if a.get("ok"))
        self.log(slug, {"event": "verdict", "verdict": verdict["verdict"],
                        "analyses_ok": f"{n_an_ok}/{len(plan_variants)}",
                        "bugs": len(verdict["bugs"])})
        return verdict


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("discovery")
    ap.add_argument("--files", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--count", type=int, default=1)
    ap.add_argument("--plan", default=None)
    ap.add_argument("--rerun-cap", type=int, default=3)
    ap.add_argument("--hlx-rerun-cap", type=int, default=6)
    ap.add_argument("--corpus-root", default=".",
                    help="directory manifest paths resolve against: the directory "
                         "containing test-corpus/ (and tests/testdata/ for the 3 "
                         "testdata entries); absolute manifest paths are used as-is")
    args = ap.parse_args()

    manifest = json.load(open(args.files))
    files = manifest["files"][args.start:args.start + args.count]
    for entry in files:
        if not os.path.isabs(entry["path"]):
            entry["path"] = os.path.join(args.corpus_root, entry["path"])
    # plan: file basename -> [variants]
    plan = {}
    if args.plan:
        cov = json.load(open(args.plan))
        for variant, info in cov.get("items", {}).items():
            for bucket in ("real", "synthetic"):
                for f in info.get(bucket, []):
                    plan.setdefault(f, []).append(variant)
    mcp = Mcp(args.discovery)
    mcp.initialize()
    runner = Runner(mcp, args.out_dir, rerun_cap=args.rerun_cap,
                    hlx_rerun_cap=args.hlx_rerun_cap)
    results = []
    for entry in files:
        path, cls = entry["path"], entry["class"]
        base = os.path.basename(path)
        variants = sorted(set(plan.get(base, [])))
        if not variants:
            variants = ["descriptive-statistics"]  # fallback probe
            probe_only = True
        else:
            probe_only = False
        print(f"== {base} [{cls}] plan={variants} probe_only={probe_only}", flush=True)
        try:
            v = runner.run_file(path, cls, variants)
        except Exception as e:
            v = {"file": base, "path": path, "class": cls, "verdict": "FAIL-DRIVER",
                 "bugs": [{"stage": "driver", "error": repr(e)[:500]}]}
            print(f"   DRIVER ERROR: {e}", flush=True)
        v["probe_only"] = probe_only
        results.append(v)
        print(f"   -> {v['verdict']} bugs={len(v.get('bugs', []))}", flush=True)
        # resume state
        prog_path = os.path.join(args.out_dir, "progress.json")
        done = json.load(open(prog_path)) if os.path.isfile(prog_path) else {"done": []}
        done["done"].append({"file": base, "verdict": v["verdict"]})
        json.dump(done, open(prog_path, "w"), indent=1)
    n_pass = sum(1 for r in results if r["verdict"] in ("PASS", "PASS-REJECT"))
    print(f"SLICE: {n_pass}/{len(results)} pass; "
          f"{sum(1 for r in results if r['verdict'] == 'PARTIAL')} partial; "
          f"{sum(1 for r in results if r['verdict'] not in ('PASS', 'PASS-REJECT', 'PARTIAL'))} fail")
    return 0 if n_pass == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())

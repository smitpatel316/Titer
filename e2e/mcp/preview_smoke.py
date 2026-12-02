#!/usr/bin/env python3
"""Run the public-preview project round trip on an installed Titer build."""

import argparse
import contextlib
import json
import math
from pathlib import Path
import shutil
import sys
import tempfile
import time

from client import Mcp, McpError


FIXTURES = Path(__file__).resolve().parents[2] / "tests" / "testdata"
REQUIRED_TOOLS = {
    "titer_import_prism", "titer_list_tables", "titer_run_analysis",
    "titer_read_results", "titer_build_graph", "titer_export_graph",
    "titer_read_graph", "titer_save_project", "titer_close_project", "titer_open_project",
    "titer_list_projects", "titer_create_project", "titer_read_job", "titer_cancel_job",
    "titer_list_tabs", "titer_rename_node",
}
PNG = b"\x89PNG\r\n\x1a\n"


def check(condition, description):
    if not condition:
        raise McpError(description)
    print(f"PASS {description}", flush=True)


@contextlib.contextmanager
def project(mcp, tool, arguments):
    existing = {item["project_id"] for item in mcp.tool("titer_list_projects")["projects"]}
    opened = mcp.tool(tool, arguments)
    ids = {"project_id": opened["project_id"]}
    check(ids["project_id"] not in existing, "test owns a separate project window")
    try:
        yield ids
    finally:
        failed = sys.exc_info()[0] is not None
        try:
            closed = mcp.tool("titer_close_project", {**ids, "save": "discard"})
            check(closed.get("closed"), f"closed test project {ids['project_id']}")
        except (McpError, OSError) as error:
            if not failed:
                raise
            print(f"FAIL cleanup for {ids['project_id']}: {error}", file=sys.stderr)


def check_means(mcp, ids, analysis):
    result = mcp.tool("titer_read_results", {**ids, "analysis_id": analysis})
    groups = result.get("result", {}).get("groups", [])
    means = {group["name"]: group["mean"] for group in groups if group.get("n") == 4}
    check(
        result.get("status") == "computed"
        and len(means) == 2
        and math.isclose(means.get("Aa", math.nan), 2.5)
        and math.isclose(means.get("Bb", math.nan), 85.0),
        "analysis returns four values per group and the reference means",
    )


def run_analysis(mcp, table):
    run = mcp.tool("titer_run_analysis", {**table, "analysis_type": "descriptive-statistics"})
    args = {"job_id": run["job_id"]}
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        job = mcp.tool("titer_read_job", args)
        if job["status"] == "done":
            print("PASS analysis job finished", flush=True)
            return run["analysis_id"]
        if job["status"] in ("error", "cancelled"):
            raise McpError(f"Analysis job {job['status']}: {job.get('error')}")
        time.sleep(0.25)
    mcp.tool("titer_cancel_job", args)
    raise McpError("Analysis job did not finish within 60 seconds")


def smoke(mcp, output, keynote):
    # Keep the app's reads and writes out of protected folders such as Documents.
    prism = output / "preview.prism"
    pzfx = output / "column.pzfx"
    shutil.copyfile(FIXTURES / "prism" / "prism2R-demo_dataset.prism", prism)
    shutil.copyfile(FIXTURES / "column.pzfx", pzfx)
    with project(mcp, "titer_import_prism", {"path": str(prism)}) as ids:
        tables = mcp.tool("titer_list_tables", ids)["tables"]
        check(any(table["rows"] > 0 for table in tables), "binary Prism fixture contains data")

    saved = output / "preview.hlx"
    with project(mcp, "titer_import_prism", {"path": str(pzfx)}) as ids:
        tables = mcp.tool("titer_list_tables", ids)["tables"]
        check(len(tables) == 1 and tables[0]["rows"] == 4
              and tables[0]["data_columns"] == 2, "Prism XML fixture preserves table dimensions")
        table = {**ids, "table_id": tables[0]["id"]}
        analysis = run_analysis(mcp, table)
        check_means(mcp, ids, analysis)
        graph = mcp.tool("titer_build_graph", {**table, "graph_type": "individual"})["graph_id"]
        image = output / "preview.png"
        mcp.tool("titer_export_graph", {**ids, "graph_id": graph, "format": "png", "path": str(image)})
        with image.open("rb") as png:
            check(png.read(8) == PNG and image.stat().st_size > 100, "graph export wrote a PNG")
        if keynote:
            presentation = output / "preview.key"
            try:
                mcp.tool("titer_export_office", {
                    **ids, "graph_id": graph, "target": "keynote", "path": str(presentation),
                })
            finally:
                jobs = mcp.tool("titer_list_jobs", ids)["jobs"]
                active = [job["job_id"] for job in jobs if job["status"] in ("queued", "running")]
                check(not active, f"no stuck jobs after Keynote export ({active})")
            check(presentation.exists(), "Keynote export wrote a presentation")
        else:
            print("NOT RUN Keynote export (enable with --keynote)", flush=True)
        result = mcp.tool("titer_save_project", {**ids, "path": str(saved), "format": "hlx"})
        check(result.get("format") == "hlx" and saved.is_file(), "saved native project")
        nodes = json.loads(saved.read_text(encoding="utf-8"))["project"]["nodes"]
        check(analysis in nodes and graph in nodes, "native file contains the analysis and graph")

    # Open into an occupied window to exercise tabbed loading. The window
    # belongs to the smoke, so cleanup never discards pre-existing tabs.
    with project(mcp, "titer_create_project", {"template": "example-two-group"}) as ids:
        table = mcp.tool("titer_list_tables", ids)["tables"][0]
        mcp.tool("titer_rename_node", {**ids, "node_id": table["id"], "name": "Unsaved smoke edit"})
        reopened = mcp.tool("titer_open_project", {"path": str(saved)})
        check(reopened["project_id"] == ids["project_id"], "reopened in the test window")
        check_means(mcp, ids, analysis)
        result = mcp.tool("titer_read_graph", {**ids, "graph_id": graph})
        check(result.get("graph_id") == graph, "graph survived closing and reopening the project")
        tabs = mcp.tool("titer_list_tabs", ids)["tabs"]
        check(any(not tab["active"] and tab["is_dirty"] for tab in tabs), "background tab has an unsaved edit")
        refused = mcp.tool("titer_close_project", ids)
        check(refused.get("needs_confirm") and refused.get("closed") is False,
              "close without a save choice refuses the dirty window")
        saved_bytes = saved.read_bytes()
    check(saved.read_bytes() == saved_bytes, "discard closed the reopened window without rewriting the project")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("discovery", type=Path)
    parser.add_argument("--version", required=True, help="Expected installed app version")
    parser.add_argument("--keynote", action="store_true", help="Also check Keynote export and job completion")
    args = parser.parse_args()
    try:
        mcp = Mcp(args.discovery)
        check(mcp.version == args.version, f"installed app version {args.version}")
        tools = set(mcp.initialize())
        required = REQUIRED_TOOLS | ({"titer_export_office", "titer_list_jobs"} if args.keynote else set())
        check(required <= tools, f"preview tools available (missing {sorted(required - tools)})")
        with tempfile.TemporaryDirectory(prefix="titer-preview-") as directory:
            smoke(mcp, Path(directory).resolve(), args.keynote)
    except (McpError, KeyError, OSError, ValueError) as error:
        print(f"FAIL {error}", file=sys.stderr)
        return 1
    print("PASS desktop project round trip")
    return 0


if __name__ == "__main__":
    sys.exit(main())

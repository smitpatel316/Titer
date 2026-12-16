# Seq 750 residual loop driver (plane14 Lane E).
#
# Alternates the two Plotly-determinism cases that were running when
# the 2.6.1 didCommitLayerTree SIGSEGV killed E2E reruns (workers
# parked in MessageDialogResult::recv while a native dialog was
# presented over export churn), N iterations, counting titer-*.ips
# crash reports before/after and verifying the app is still alive
# (MCP list_projects answers) at the end.
#
# Dialog parking: this driver does NOT synthesise keystrokes. It
# probes Accessibility trust first (AXIsProcessTrusted via ctypes,
# plus a bounded osascript System Events probe) and prints the
# verbatim result. Parking a REAL native dialog for the loop needs
# either an Accessibility-granted session driving the exported
# dialog commands, or a proof binary with a test-only park command
# (never shipped) — see the plane14 Lane E PR body for the route
# evaluation. `--park-cmd CMD` runs CMD (shell) for the duration of
# the loop if the operator supplies a parking mechanism; the driver
# then holds it parked and terminates it afterwards. Without a park
# the run is labelled NOT PARKED in the summary and exit code 2 with
# --require-park. A clean bare loop proves nothing about seq 750
# (parent proof 2026-12-16: bare loop 10/10 clean on BOTH pre-fix
# main and #233) — do not read it as the fix proof.
#
# Usage: python3 loop750.py --discovery <path/to/discovery.json>
#        --repo <repo root> [--out-dir <dir>] [--iterations 10]
#        [--ips-dir ~/Library/Logs/DiagnosticReports] [--park-cmd CMD]
#        [--require-park]
# Exit 0 iff every iteration passes, ips delta == 0, app alive at
# end, and (parked or not --require-park).
import argparse
import glob
import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from client import Mcp, McpError  # noqa: E402
from cases_plotly_determinism import (  # noqa: E402
    c_plotly_figure_svg_deterministic, c_plotly_svg_ids_deterministic)
from suite import Suite  # noqa: E402


def count_ips(ips_dir):
    return len(glob.glob(os.path.join(ips_dir, "titer-*.ips")))


def ax_probe():
    """(trusted, detail) — bounded, never hangs the driver."""
    try:
        out = subprocess.run(
            [sys.executable, "-c",
             "import ctypes; h=ctypes.CDLL('/System/Library/Frameworks/"
             "ApplicationServices.framework/ApplicationServices'); "
             "print(h.AXIsProcessTrusted())"],
            capture_output=True, text=True, timeout=8)
        trusted = out.stdout.strip() == "1"
        detail = f"AXIsProcessTrusted()={out.stdout.strip()!r}"
        if out.returncode != 0:
            detail += f" rc={out.returncode} err={out.stderr.strip()[:200]!r}"
        return trusted, detail
    except subprocess.TimeoutExpired:
        return False, "AX probe TIMEOUT after 8s"
    except Exception as e:  # noqa: BLE001 - probe must report, not crash
        return False, f"AX probe raised {type(e).__name__}: {e}"


def osascript_probe():
    try:
        out = subprocess.run(
            ["osascript", "-e",
             'tell application "System Events" to get name of first process'],
            capture_output=True, text=True, timeout=8)
        return (f"osascript rc={out.returncode} out={out.stdout.strip()[:120]!r} "
                f"err={out.stderr.strip()[:200]!r}")
    except subprocess.TimeoutExpired:
        return "osascript TIMEOUT after 8s (System Events permission prompt)"
    except Exception as e:  # noqa: BLE001
        return f"osascript raised {type(e).__name__}: {e}"


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--discovery", required=True)
    ap.add_argument("--repo", required=True)
    ap.add_argument("--out-dir", default=None)
    ap.add_argument("--iterations", type=int, default=10)
    ap.add_argument("--ips-dir",
                    default=os.path.expanduser("~/Library/Logs/DiagnosticReports"))
    ap.add_argument("--park-cmd", default=None,
                    help="shell command that parks a real native dialog "
                         "for the loop duration (operator-supplied; the "
                         "driver holds and then terminates it)")
    ap.add_argument("--require-park", action="store_true",
                    help="exit 2 unless a dialog was actually parked")
    args = ap.parse_args()

    out_dir = args.out_dir or os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "out750")
    trusted, ax_detail = ax_probe()
    print(f"[park-probe] {ax_detail}; trusted={trusted}", flush=True)
    print(f"[park-probe] {osascript_probe()}", flush=True)

    ips_before = count_ips(args.ips_dir)
    print(f"[ips] before={ips_before} ({args.ips_dir})", flush=True)

    parked = None
    if args.park_cmd:
        parked = subprocess.Popen(
            args.park_cmd, shell=True,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(2)
        still = parked.poll() is None
        print(f"[park] park-cmd pid={parked.pid} running={still}", flush=True)
        if not still:
            parked = None
    else:
        print("[park] NOT PARKED: no --park-cmd supplied and no MCP "
              "eval/dialog tool exists to present a dialog "
              "accessibility-free (see PR body route evaluation)",
              flush=True)

    exit_code = 0
    try:
        mcp = Mcp(args.discovery)
        mcp.initialize()
        suite = Suite(mcp, args.repo, out_dir)
        pid, _ = suite.import_file(
            os.path.join(args.repo, "tests/testdata/survival.pzfx"))
        # _survival_table_id reuses pid_surv for the determinism cases.
        suite.pid_surv = pid
        alt = [
            ("plotly_figure_svg_deterministic",
             lambda: c_plotly_figure_svg_deterministic(suite)),
            ("plotly_svg_ids_deterministic",
             lambda: c_plotly_svg_ids_deterministic(suite)),
        ]
        for i in range(1, args.iterations + 1):
            name, fn = alt[(i - 1) % len(alt)]
            ok = suite.case(f"iter{i}:{name}", fn)
            if not ok:
                exit_code = 1
                break
        # App-alive check through the real MCP surface.
        try:
            mcp.tool("titer_list_projects", {})
            print("[alive] titer_list_projects answered after loop", flush=True)
        except Exception as e:  # noqa: BLE001
            print(f"[alive] FAIL: {type(e).__name__}: {e}", flush=True)
            exit_code = 1
        suite.close_all()
    except McpError as e:
        print(f"[loop] McpError: {e}", flush=True)
        exit_code = 1
    finally:
        if parked is not None:
            parked.terminate()
            try:
                parked.wait(timeout=5)
            except subprocess.TimeoutExpired:
                parked.kill()
                parked.wait(timeout=5)
            print("[park] park-cmd terminated after loop", flush=True)

    ips_after = count_ips(args.ips_dir)
    delta = ips_after - ips_before
    print(f"[ips] after={ips_after} delta={delta}", flush=True)
    if delta != 0:
        exit_code = 1
    park_label = "PARKED" if parked is not None else "NOT PARKED"
    print(f"[summary] iterations={args.iterations} park={park_label} "
          f"ips {ips_before}->{ips_after} exit={exit_code}", flush=True)
    if parked is None and args.require_park:
        print("[summary] --require-park set but no dialog parked; "
              "seq750 NOT proven", flush=True)
        return 2
    report = {"iterations": args.iterations, "parked": parked is not None,
              "ax_detail": ax_detail, "ips_before": ips_before,
              "ips_after": ips_after, "exit_code": exit_code}
    with open(os.path.join(out_dir, "loop750-report.json"), "w") as f:
        json.dump(report, f, indent=2)
    return exit_code


if __name__ == "__main__":
    sys.exit(main())

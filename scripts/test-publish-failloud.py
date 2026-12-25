#!/usr/bin/env python3
"""Fail-loud pins for scripts/publish-v1.2.py (2.20.0 build-1 incident).

An unreadable / malformed current channel manifest must abort the
publish nonzero BEFORE any upload — never silently reset the build
counter or guess the force-update floor. Run:
    python3 scripts/test-publish-failloud.py
"""
import importlib.util, io, json, os, sys, tempfile
from contextlib import redirect_stdout

spec = importlib.util.spec_from_file_location(
    "pub", os.path.join(os.path.dirname(os.path.abspath(__file__)), "publish-v1.2.py"))
pub = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pub)

art = tempfile.mkdtemp()
for n in ("Titer-9.9.9.zip", "Titer-9.9.9-aarch64.dmg",
          "Titer-9.9.9-linux.AppImage", "Titer-9.9.9-linux.AppImage.sha256"):
    open(os.path.join(art, n), "wb").write(b"x" * 100)


def run(extra=()):
    sys.argv = ["pub", "--version", "9.9.9", "--artifacts", art, "--dry-run", *extra]
    buf = io.StringIO()
    with redirect_stdout(buf):
        rc = pub.main()
    return rc, buf.getvalue()


GOOD = {"version": "2.20.0", "build": 118, "startup": {"platforms": {
    "mac": {"minVersion": "2.7.3", "minBuild": 82},
    "linux": {"latestVersion": "2.20.0"}}}}
results = []


def check(name, cond):
    results.append((name, cond))
    print(("PASS" if cond else "FAIL"), name)


# 1. transport failure (2.20.0 IncompleteRead -> http returns (0, b'')) aborts
pub.http = lambda *a, **k: (0, b"")
rc, out = run()
check("fetch-fail aborts rc=2 with message", rc == 2 and "aborting BEFORE any upload" in out)
# 2. HTTP 403 aborts
pub.http = lambda *a, **k: (403, b"blocked")
check("http-403 aborts rc=2", run()[0] == 2)
# 3. HTTP 404 without the explicit escape hatch aborts (no silent build 1)
pub.http = lambda *a, **k: (404, b"")
check("http-404 aborts rc=2", run()[0] == 2)
# 4. unparseable JSON aborts
pub.http = lambda *a, **k: (200, b"<html>nope")
check("bad-json aborts rc=2", run()[0] == 2)
# 5. non-object JSON aborts
pub.http = lambda *a, **k: (200, b"[1,2]")
check("non-object-json aborts rc=2", run()[0] == 2)
# 6. manifest missing build aborts (no reset to 1)
bad = dict(GOOD); bad.pop("build")
pub.http = lambda *a, **k: (200, json.dumps(bad).encode())
check("missing-build aborts rc=2", run()[0] == 2)
# 7. manifest missing floor aborts (no guessed floor)
bad2 = json.loads(json.dumps(GOOD)); bad2["startup"]["platforms"]["mac"] = {}
pub.http = lambda *a, **k: (200, json.dumps(bad2).encode())
check("missing-floor aborts rc=2", run()[0] == 2)
# 8. good manifest dry-runs rc=0, build 119, floor carried, linux artifact
#    is the AppImage — never its .sha256 sidecar
pub.http = lambda *a, **k: (200, json.dumps(GOOD).encode())
rc, out = run()
check("good manifest dry-run rc=0 build 119", rc == 0 and "(build 119)" in out)
check("floor carried forward 2.7.3/82", "min floor carried forward: 2.7.3/82" in out)
check("linux artifact is AppImage not sidecar",
      "downloads/Titer-9.9.9-linux.AppImage " in out and ".sha256" not in out)
# 9. explicit first-publish escape hatch works
pub.http = lambda *a, **k: (404, b"")
rc, out = run(("--allow-first-publish",))
check("allow-first-publish rc=0 build 1", rc == 0 and "(build 1)" in out)
# 10. staging tolerates unreadable staging manifest (fixed build/floor 0)
check("staging tolerates rc=0", run(("--staging",))[0] == 0)
# 11. get_current_manifest raises, never returns None
try:
    pub.get_current_manifest("channel/version.json")
    check("raises", False)
except RuntimeError as e:
    check("raises RuntimeError", "404" in str(e))

print("ALL PASS" if all(c for _, c in results) else "FAILURES PRESENT")
sys.exit(0 if all(c for _, c in results) else 1)

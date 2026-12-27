#!/usr/bin/env python3
"""Fail-loud pins for scripts/publish-v1.2.py (2.20.0 build-1 incident).

An unreadable / malformed current channel manifest must abort the
publish nonzero BEFORE any upload — never silently reset the build
counter or guess the force-update floor. Run:
    python3 scripts/test-publish-failloud.py
"""
import importlib.util, io, json, os, sys, tempfile
sys.dont_write_bytecode = True  # sweep 175 E7: no scripts/__pycache__
from contextlib import redirect_stdout

# The publish script imports Hatch's dynamic_credentials helper;
# stub it where absent (Mac/XPS gate) — these pins never upload.
try:
    import dynamic_credentials  # noqa: F401
except ModuleNotFoundError:
    import types
    _stub = types.ModuleType("dynamic_credentials")
    _stub.add_surrogate_to_request = lambda *a, **k: None
    _stub.read_json_response = lambda *a, **k: {}
    sys.modules["dynamic_credentials"] = _stub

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

# 12. Sweep 173 D7: --allow-first-publish covers ONLY a genuine 404.
# A 403 / transport failure / malformed manifest aborts even with it
# (the 2.20.0 build-1 incident shape).
for name, resp in [
    ("403", (403, b"blocked")),
    ("transport", (0, b"")),
    ("malformed", (200, b"<html>nope")),
    ("non-object", (200, b"[1,2]")),
]:
    pub.http = lambda *a, _r=resp, **k: _r
    check(f"allow-first-publish does not cover {name}",
          run(("--allow-first-publish",))[0] == 2)
# 13. --version format + monotonicity: malformed and regressing
# versions abort before any upload.
def run_version(version):
    sys.argv = ["pub", "--version", version, "--artifacts", art, "--dry-run"]
    buf = io.StringIO()
    with redirect_stdout(buf):
        return pub.main(), buf.getvalue()

pub.http = lambda *a, **k: (200, json.dumps(GOOD).encode())
for bad_version in ["2.21", "v2.21.0", "2.21.0.1", "2.x.0", ""]:
    check(f"malformed --version {bad_version!r} aborts", run_version(bad_version)[0] != 0)
# GOOD is 2.20.0; artifacts on disk are 9.9.9, so stage a regressing
# pair by name: current 9.9.10 vs publishing 9.9.9.
newer = json.loads(json.dumps(GOOD)); newer["version"] = "9.9.10"
pub.http = lambda *a, **k: (200, json.dumps(newer).encode())
rc, out = run()
check("regressing --version aborts rc=2", rc == 2 and "older than" in out)
# Same version re-publish still allowed (build bumps).
same = json.loads(json.dumps(GOOD)); same["version"] = "9.9.9"
pub.http = lambda *a, **k: (200, json.dumps(same).encode())
check("same-version re-publish dry-runs rc=0", run()[0] == 0)
# 14. minVersion / current version type checks.
for name, mutate in [
    ("minVersion int", lambda m: m["startup"]["platforms"]["mac"].update(minVersion=273)),
    ("minVersion list", lambda m: m["startup"]["platforms"]["mac"].update(minVersion=["2.7.3"])),
    ("minVersion malformed", lambda m: m["startup"]["platforms"]["mac"].update(minVersion="2.7")),
    ("current version malformed", lambda m: m.update(version="latest")),
    ("current version int", lambda m: m.update(version=2200)),
]:
    bad3 = json.loads(json.dumps(GOOD)); mutate(bad3)
    pub.http = lambda *a, _m=bad3, **k: (200, json.dumps(_m).encode())
    check(f"{name} aborts rc=2", run()[0] == 2)
# 15. sweep-174: malformed floor shapes abort (bool/zero/negative minBuild,
# non-string minVersion, non-object startup/platforms/mac) — the operational
# sync had weakened the fail-loud floor check back to isinstance(int) only.
for label, mutate in [
    ("bool-minBuild", lambda m: m["startup"]["platforms"]["mac"].update(minBuild=True)),
    ("zero-minBuild", lambda m: m["startup"]["platforms"]["mac"].update(minBuild=0)),
    ("negative-minBuild", lambda m: m["startup"]["platforms"]["mac"].update(minBuild=-3)),
    ("int-minVersion", lambda m: m["startup"]["platforms"]["mac"].update(minVersion=273)),
    ("list-startup", lambda m: m.update(startup=[])),
    ("list-platforms", lambda m: m["startup"].update(platforms=[])),
    ("list-mac", lambda m: m["startup"]["platforms"].update(mac=[])),
]:
    bad3 = json.loads(json.dumps(GOOD)); mutate(bad3)
    pub.http = lambda *a, _b=bad3, **k: (200, json.dumps(_b).encode())
    check(f"sweep174 {label} aborts rc=2 (manifest-state)", run()[0] == 2)
# 16. sweep-174: --min-reason alone / staging raise flags are not silently ignored
pub.http = lambda *a, **k: (200, json.dumps(GOOD).encode())
check("sweep174 min-reason alone aborts", run(("--min-reason", "broken"))[0] == 1)
check("sweep174 staging raise aborts", run(("--staging", "--raise-min-to-latest", "--min-reason", "broken"))[0] == 1)
check("sweep174 raise with reason dry-runs", run(("--raise-min-to-latest", "--min-reason", "broken"))[0] == 0)
# 17. sweep-174: malformed signatures inputs abort cleanly, unknown field named
import tempfile as _tf
for label, payload in [("non-object", "[1]"), ("unknown-field", '{"updateARM64": "AAAA"}'), ("non-string-sig", '{"update": 3}')]:
    fd, path = _tf.mkstemp(suffix=".json"); os.write(fd, payload.encode()); os.close(fd)
    check(f"sweep174 signatures {label} aborts", run(("--signatures", path))[0] == 1)
    os.unlink(path)
check("sweep174 bad pubkey aborts", run(("--publisher-pubkey", "!!!"))[0] == 1)
check("sweep174 short pubkey aborts", run(("--publisher-pubkey", "AAAA"))[0] == 1)

# 18. token probe key must not start with "_" (worker rejects such
# keys with 400 before the head check, so a 404-only probe never passes)
import inspect as _inspect
check("token probe key is worker-legal", "__token_probe__" not in _inspect.getsource(pub.wait_token_live))

# 19. Sweep 175 E3/E4/E13: carried-Linux validation, floor-above-release,
# startup types, absent-asset signatures, zero-byte artifacts.
art_nolinux = tempfile.mkdtemp()
for n in ("Titer-9.9.9.zip", "Titer-9.9.9-aarch64.dmg"):
    open(os.path.join(art_nolinux, n), "wb").write(b"x" * 100)
def run_nolinux():
    sys.argv = ["pub", "--version", "9.9.9", "--artifacts", art_nolinux, "--dry-run"]
    buf = io.StringIO()
    with redirect_stdout(buf):
        return pub.main(), buf.getvalue()
LINUX_OK = {"latestVersion": "2.20.0", "latestBuild": 118,
            "minVersion": "2.7.3", "minBuild": 82,
            "updateUrl": "https://titer.smitpatel.net/downloads/Titer-2.20.0-linux.AppImage"}
def with_linux(entry):
    m = json.loads(json.dumps(GOOD)); m["startup"]["platforms"]["linux"] = entry
    pub.http = lambda *a, _m=m, **k: (200, json.dumps(_m).encode())
with_linux(LINUX_OK)
check("sweep175 carried linux full entry dry-runs rc=0", run_nolinux()[0] == 0)
for label, entry in [
    ("non-dict", "linux"), ("list", ["x"]), ("partial", {"latestVersion": "2.20.0"}),
    ("missing-updateUrl", {k: v for k, v in LINUX_OK.items() if k != "updateUrl"}),
    ("missing-latestBuild", {k: v for k, v in LINUX_OK.items() if k != "latestBuild"}),
    ("floor-above-latest", dict(LINUX_OK, minVersion="2.21.0")),
    ("latest-above-release", dict(LINUX_OK, latestVersion="9.9.10")),
    # Sweep 176 F3: latestBuild above the release build (119 here),
    # and updateUrl off the channel host / not https / relative.
    ("latestBuild-above-release", dict(LINUX_OK, latestBuild=999)),
    ("http-updateUrl", dict(LINUX_OK, updateUrl="http://titer.smitpatel.net/downloads/x.AppImage")),
    ("foreign-updateUrl", dict(LINUX_OK, updateUrl="https://example.com/downloads/x.AppImage")),
    ("relative-updateUrl", dict(LINUX_OK, updateUrl="downloads/x.AppImage")),
]:
    with_linux(entry)
    check(f"sweep175 carried linux {label} aborts rc=2", run_nolinux()[0] == 2)
for label, mutate in [
    ("floor version above release", lambda m: m["startup"]["platforms"]["mac"].update(minVersion="9.9.10")),
    ("floor build above release", lambda m: m["startup"]["platforms"]["mac"].update(minBuild=999)),
    ("startup enabled non-bool", lambda m: m["startup"].update(enabled="yes")),
    ("startup message non-str", lambda m: m["startup"].update(message=3)),
    ("startup schema non-int", lambda m: m["startup"].update(schema="1")),
]:
    bad4 = json.loads(json.dumps(GOOD)); mutate(bad4)
    pub.http = lambda *a, _b=bad4, **k: (200, json.dumps(_b).encode())
    check(f"sweep175 {label} aborts rc=2", run()[0] == 2)
# Signature for an asset this publish does not carry (no x64 zip in art).
pub.http = lambda *a, **k: (200, json.dumps(GOOD).encode())
fd, path = _tf.mkstemp(suffix=".json"); os.write(fd, b'{"updateX64": "AAAA"}'); os.close(fd)
check("sweep175 absent-asset signature aborts rc=1", run(("--signatures", path))[0] == 1)
os.unlink(path)
# Zero-byte artifact.
art_zero = tempfile.mkdtemp()
open(os.path.join(art_zero, "Titer-9.9.9.zip"), "wb").write(b"")
open(os.path.join(art_zero, "Titer-9.9.9-aarch64.dmg"), "wb").write(b"x" * 100)
sys.argv = ["pub", "--version", "9.9.9", "--artifacts", art_zero, "--dry-run"]
buf = io.StringIO()
with redirect_stdout(buf):
    check("sweep175 zero-byte artifact aborts rc=1", pub.main() == 1)

# 20. Sweep 176 F3: carried-Linux validation also runs on the staging
# path (manifest construction carries the entry verbatim there too);
# the latest-vs-release ceilings do not (staging build is fixed 0).
def run_nolinux_staging():
    sys.argv = ["pub", "--version", "9.9.9", "--artifacts", art_nolinux,
                "--dry-run", "--staging"]
    buf = io.StringIO()
    with redirect_stdout(buf):
        return pub.main(), buf.getvalue()
with_linux({"latestVersion": "2.20.0"})
check("sweep176 staging malformed carried linux aborts rc=2",
      run_nolinux_staging()[0] == 2)
with_linux(dict(LINUX_OK, updateUrl="https://example.com/x.AppImage"))
check("sweep176 staging foreign linux updateUrl aborts rc=2",
      run_nolinux_staging()[0] == 2)
with_linux(LINUX_OK)
check("sweep176 staging good carried linux dry-runs rc=0",
      run_nolinux_staging()[0] == 0)

# 21. Sweep 176 F1: upload/verify failures exit 3 naming the phase —
# never an uncaught traceback (rc=1 means local input error, nothing
# uploaded). A manifest-verify failure says the manifest may be live.
check("sweep176 exit-code contract documents rc=3 + fetched-before-rc1",
      "3 publish/verify failure" in pub.__doc__
      and "may already have been fetched" in pub.__doc__)
pub.http = lambda *a, **k: (200, json.dumps(GOOD).encode())
pub.cert_account_id = lambda: "acct"
pub.set_upload_token = lambda *a, **k: None
pub.wait_token_live = lambda *a, **k: None
def run_live():
    sys.argv = ["pub", "--version", "9.9.9", "--artifacts", art]
    buf = io.StringIO()
    with redirect_stdout(buf):
        return pub.main(), buf.getvalue()
def _raise_upload(*a, **k):
    raise RuntimeError("PUT failed: HTTP 500")
pub.upload_file = _raise_upload
pub.verify_stored = lambda *a, **k: None
rc, out = run_live()
check("sweep176 asset upload failure exits rc=3 naming phase",
      rc == 3 and "publish FAILED during upload/verify of update zip" in out
      and "manifest may already be live" in out)
pub.upload_file = lambda *a, **k: None
def _raise_manifest_verify(token, key, *a, **k):
    if key.endswith("version.json"):
        raise RuntimeError("VERIFY FAILED: size mismatch")
pub.verify_stored = _raise_manifest_verify
rc, out = run_live()
check("sweep176 manifest verify failure exits rc=3, may-be-live named",
      rc == 3 and "channel manifest verify" in out
      and "may already be LIVE" in out)
def _raise_token(*a, **k):
    raise RuntimeError("set-token failed")
pub.set_upload_token = _raise_token
rc, out = run_live()
check("sweep176 token rotation failure exits rc=3 naming phase",
      rc == 3 and "publish FAILED during upload-token rotation" in out)

# 22. Sweep 179 A15: cert_account_id() failing before rotation began
# exits rc=2 (nothing rotated/uploaded), not rc=3 partial-uploads.
def _raise_acct():
    raise RuntimeError("account lookup failed")
pub.cert_account_id = _raise_acct
rc, out = run_live()
check("sweep179 pre-rotation account failure exits rc=2, nothing rotated",
      rc == 2 and "before upload-token rotation" in out
      and "partial uploads may exist" not in out)

print("ALL PASS" if all(c for _, c in results) else "FAILURES PRESENT")
sys.exit(0 if all(c for _, c in results) else 1)

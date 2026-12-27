#!/usr/bin/env python3
"""Publish a Titer release to the update channel (R2 + Worker).

Uploads artifacts to the `titer-releases` R2 bucket through the titer-web
Worker's /_upload/ route, verifies each upload against the STORED object
(size via the authenticated /_upload/<key>?head=1 route), and writes the
channel manifest LAST, so a manifest that answers always names assets
that are already there.

NOTE (2026-11-19, v1.7.1): verification used to GET the public URL and
compare size + sha256, but Cloudflare's edge injects hidden anchors +
a script into every HTML response (+1417 B, per-request tokens), so an
HTML verify could never pass. The stored-object HEAD route reads the
object directly with no edge transform. The worker's head route returns
{ size } only (worker.js), so size is the check; the local sha256 is
still recorded in the log line for traceability.

    python3 publish-v1.1.py --version 1.1.0 --artifacts <dir> [--notes "..."]
    python3 publish-v1.1.py --version 99.99.99 --artifacts <dir> --staging
    python3 publish-v1.1.py --version 1.1.0 --artifacts <dir> --site ~/workspace/helix-v11-site
    python3 publish-v1.1.py --version 1.1.0 --artifacts <dir> --dry-run

Artifact dir contents (filenames are the published download names):
  Titer-<version>.zip            REQUIRED: full-asset update payload (zipped .app)
  Titer-<version>-aarch64.dmg   Mac Apple Silicon DMG (at least one DMG required)
  Titer-<version>-x64.dmg       Mac Intel DMG
  Titer-<version>-linux.*        Linux artifact, e.g. .AppImage (optional)

Manifest written (production):  channel/version.json
Manifest written (--staging):   channel/staging-version.json  (test channel
  for the E2E gate lane; production manifest untouched)

Auth: no credential is stored anywhere. Each run generates a fresh
ephemeral upload token in memory, sets it as the titer-web Worker's
UPLOAD_TOKEN secret via the registered custom.cloudflare API token
(vault surrogate, api.cloudflare.com only), uploads with it, then
discards it. The token is never printed, logged, or written to disk.
A run rotates the token, so do not run two publishes concurrently.

Exit codes: 0 published + verified; 1 local input error (usage,
artifacts, signatures, publisher pubkey — nothing uploaded, though the
live manifest may already have been fetched for the floor/signature
checks); 2 current-manifest / channel-state error (unreadable or
malformed live manifest, regressing version, carried floor/entry
invalid, or the upload-token account lookup failing before rotation
began — abort before any upload, nothing rotated); 3 publish/verify
failure after
upload-token rotation began — partial uploads may exist and the channel
manifest may already be live, so check the channel state before
re-running; never blindly re-publish over it.
"""
import argparse, base64, hashlib, json, os, re, secrets, sys, urllib.request, urllib.error

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

API = "https://api.cloudflare.com/client/v4"
WORKER = "titer-web"
CHANNEL_BASE = "https://titer.smitpatel.net"
STATE_DIR = "/home/hatch/workspace/helix-release/state"
SINGLE_PUT_MAX = 32 * 1024 * 1024   # <=32MB: one PUT; above: multipart
PART_SIZE = 16 * 1024 * 1024        # multipart part size

# Publisher signing (Lane B, Dec 16 ceremony): the pinned Ed25519 public
# key from src/lib/channel.ts. The private half never leaves Smit's Mac;
# signatures arrive via --signatures <json> ({update, updateArm64,
# updateX64} base64), produced on the Mac over canonicalAssetPayload
# bytes ("TiterUpdate1\n<version>\n<archLabel>\n<url>\n<sha256-lower>\n
# <size>", archLabel legacy/arm64/x64). Every supplied signature is
# verified here against the pinned key before anything uploads; a bad
# or missing-when-required signature aborts the publish. Once the live
# channel signs every asset, REQUIRE_MANIFEST_SIGNATURE flips true in
# the app (separate release).
PUBLISHER_PUBLIC_KEY_B64 = "QIg4pUjDLWfw2ZohSfZcNfZWeGUgLlEIGPw1CHJM9f0="


def _ed25519_verify(pubkey: bytes, msg: bytes, sig: bytes) -> bool:
    """Pure-python Ed25519 verification (RFC 8032 reference math).
    Publish-time only, a handful of assets — speed is irrelevant."""
    if len(pubkey) != 32 or len(sig) != 64:
        return False
    q = 2 ** 255 - 19
    l = 2 ** 252 + 27742317777372353535851937790883648493
    d = -121665 * pow(121666, q - 2, q) % q
    i_ = pow(2, (q - 1) // 4, q)

    def decode_point(s):
        y = int.from_bytes(s, "little") & ((1 << 255) - 1)
        sign = (s[31] >> 7) & 1
        if y >= q:
            return None
        u = (y * y - 1) % q
        v = (d * y * y + 1) % q
        x = pow(u * pow(v, q - 2, q) % q, (q + 3) // 8, q)
        if (v * x * x - u) % q != 0:
            x = x * i_ % q
        if (v * x * x - u) % q != 0:
            return None
        if x == 0 and sign:
            return None
        if (x & 1) != sign:
            x = q - x
        return (x, y)

    def add(p, r):
        x1, y1 = p; x2, y2 = r
        t = d * x1 * x2 * y1 * y2 % q
        return ((x1 * y2 + x2 * y1) * pow(1 + t, q - 2, q) % q,
                (y1 * y2 + x1 * x2) * pow(1 - t, q - 2, q) % q)

    def mul(p, e):
        r = (0, 1)
        while e > 0:
            if e & 1:
                r = add(r, p)
            p = add(p, p)
            e >>= 1
        return r

    a_pt = decode_point(pubkey)
    r_pt = decode_point(sig[:32])
    s_val = int.from_bytes(sig[32:], "little")
    if a_pt is None or r_pt is None or s_val >= l:
        return False
    # Base point B.
    by = 4 * pow(5, q - 2, q) % q
    b_pt = decode_point(by.to_bytes(32, "little"))
    h = int.from_bytes(hashlib.sha512(sig[:32] + pubkey + msg).digest(), "little") % l
    return mul(b_pt, s_val) == add(r_pt, mul(a_pt, h))


def canonical_payload(version, arch_label, asset):
    return "\n".join(["TiterUpdate1", version.lstrip("v"), arch_label,
                      asset["url"], asset["sha256"].lower(),
                      str(asset["size"])]).encode()


def cert_account_id():
    raw = open("/home/hatch/.cloudflared/cert.pem").read()
    m = re.search(r"BEGIN ARGO TUNNEL TOKEN-----\s*([A-Za-z0-9+/=\s]+?)-----END", raw)
    return json.loads(base64.b64decode(m.group(1)))["accountID"]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("redirect refused")


def cf_call(method, url, body=None):
    """Cloudflare API call with the vault-surrogate credential (memory only)."""
    req = urllib.request.Request(
        url, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json"})
    add_surrogate_to_request(req, "custom.cloudflare", allowed_hosts=["api.cloudflare.com"])
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=120) as r:
            return r.status, read_json_response(r)
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or "{}")
        except Exception:
            return e.code, {}


def http(method, url, data=None, headers=None, timeout=300, retries=3):
    """Unauthenticated public request to the channel (or the upload route,
    which carries the ephemeral token in the X-Upload-Token header).
    Connection-level failures (egress proxy drops a connection) are
    retried; after retries it returns (0, b'') instead of raising, so
    callers can decide. HTTP errors return (status, body).
    NOTE: the zone blocks the default Python-urllib User-Agent with
    Cloudflare error 1010, so every request here carries a browser UA."""
    import time
    headers = {"User-Agent": ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                              "AppleWebKit/537.36 (KHTML, like Gecko) "
                              "Chrome/120.0.0.0 Safari/537.36 TiterRelease/1.1"),
               **(headers or {})}
    last_exc = None
    for attempt in range(retries + 1):
        req = urllib.request.Request(url, method=method, data=data, headers=headers or {})
        try:
            with urllib.request.build_opener(NoRedirect()).open(req, timeout=timeout) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            try:
                return e.code, e.read()
            except Exception:
                return e.code, b""
        except Exception as e:  # URLError, RemoteDisconnected, timeout, ...
            last_exc = e
            if attempt < retries:
                time.sleep(2)
    print(f"  warning: {method} {url} failed after {retries + 1} attempts ({last_exc})")
    return 0, b""


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def sha256_url(url):
    """Download a public URL and hash it (verifies what clients will get).
    Retries transient connection drops; raises only on persistent failure.
    NOTE (2026-11-14, E2E gate lane): urllib's read loop silently ends ~5%
    short on ~100 MB downloads through the Hatch egress proxy (three
    consecutive runs: 95,075,694 / 96,874,176 / 96,978,752 of 100,574,118
    bytes, no exception, Content-Length correct) while curl downloads the
    full file with the right sha256 every time. Verification therefore
    downloads with curl; the rest of the script (uploads, manifest) still
    uses urllib."""
    import subprocess, tempfile, time
    ua = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
          "AppleWebKit/537.36 (KHTML, like Gecko) "
          "Chrome/120.0.0.0 Safari/537.36 TiterRelease/1.1")
    last_exc = None
    for attempt in range(4):
        tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(delete=False) as tmp:
                tmp_path = tmp.name
            r = subprocess.run(["curl", "-fsSL", "--retry", "3", "-A", ua,
                                "-o", tmp_path, url],
                               capture_output=True, text=True, timeout=600)
            if r.returncode != 0:
                raise RuntimeError(f"curl GET {url} -> rc={r.returncode}: {r.stderr.strip()[:200]}")
            size, sha = os.path.getsize(tmp_path), sha256_file(tmp_path)
            os.unlink(tmp_path)
            return size, sha
        except Exception as e:
            last_exc = e
            if tmp_path:
                try:
                    os.unlink(tmp_path)
                except Exception:
                    pass
            time.sleep(2)
    raise RuntimeError(f"GET {url} failed after retries: {last_exc}")


def set_upload_token(acct, token):
    st, pl = cf_call("PUT", f"{API}/accounts/{acct}/workers/scripts/{WORKER}/secrets",
                     {"name": "UPLOAD_TOKEN", "text": token, "type": "secret_text"})
    if not pl.get("success"):
        errs = [e.get("message", "?") for e in (pl.get("errors") or [])]
        raise RuntimeError(f"set UPLOAD_TOKEN secret: HTTP {st} {errs}")
    print("upload token: rotated for this run (value never printed or stored)")


def wait_token_live(token, tries=36, need=6):
    """Poll the upload route until the rotated secret takes effect
    FLEET-WIDE: a single non-403 probe only proves ONE edge node has it
    (2026-12-02: three 2.0.17 publish runs 403'd mid-upload after the
    probe passed on the first try — MPU parts hit nodes still holding
    the old secret). Require `need` consecutive non-403 probes, 10s
    apart, so the token is live across the anycast fleet before any
    upload starts."""
    import time
    good = 0
    for i in range(tries):
        st, _ = http("GET", f"{CHANNEL_BASE}/_upload/token-probe-nonexistent?head=1",
                     headers={"X-Upload-Token": token}, timeout=30)
        # Only 404 proves the rotated secret authenticated (key absent);
        # a 401/5xx from a sick edge must not count toward fleet-wide.
        if st == 404:
            good += 1
            print(f"upload token: probe {i + 1}: HTTP {st} ({good}/{need} consecutive)")
            if good >= need:
                print(f"upload token: live fleet-wide after {i + 1} probe(s)")
                return
        else:
            if good:
                print(f"upload token: probe {i + 1}: HTTP {st} — streak reset")
            good = 0
        time.sleep(10)
    raise RuntimeError("upload token did not take effect fleet-wide within ~360s; aborting (nothing uploaded)")


def upload_file(token, key, path, size, label):
    """Upload one file via the worker route; multipart above SINGLE_PUT_MAX."""
    url = f"{CHANNEL_BASE}/_upload/{key}"
    headers = {"X-Upload-Token": token}
    if size <= SINGLE_PUT_MAX:
        with open(path, "rb") as f:
            data = f.read()
        st, body = http("PUT", url, data=data, headers=headers)
        if st != 200:
            raise RuntimeError(f"PUT {key}: HTTP {st} {body[:200]!r}")
        got = json.loads(body).get("size")
        if got != size:
            raise RuntimeError(f"PUT {key}: worker reports size {got}, expected {size}")
    else:
        st, body = http("POST", url + "?mpu=create", data=b"", headers=headers)
        if st != 200:
            raise RuntimeError(f"mpu create {key}: HTTP {st} {body[:200]!r}")
        upload_id = json.loads(body)["uploadId"]
        parts = []
        try:
            with open(path, "rb") as f:
                n = 1
                while True:
                    chunk = f.read(PART_SIZE)
                    if not chunk:
                        break
                    st, body = http("PUT", f"{url}?uploadId={upload_id}&part={n}",
                                    data=chunk, headers=headers, timeout=600)
                    if st != 200:
                        raise RuntimeError(f"mpu part {n} {key}: HTTP {st} {body[:200]!r}")
                    parts.append({"partNumber": n, "etag": json.loads(body)["etag"]})
                    print(f"  {label}: part {n}/{len(parts)} uploaded")
                    n += 1
            st, body = http("POST", f"{url}?uploadId={upload_id}&complete=1",
                            data=json.dumps(parts).encode(),
                            headers={**headers, "Content-Type": "application/json"},
                            retries=0)
            if st != 200:
                # Complete is not safely retryable (a retry may report the
                # already-completed upload as missing). Check the object
                # directly: if it landed with the right size, accept it.
                st2, body2 = http("GET", f"{url}?head=1", headers=headers, retries=0)
                if st2 == 200 and json.loads(body2).get("size") == size:
                    print(f"  {label}: complete reply lost but object is in place")
                else:
                    raise RuntimeError(f"mpu complete {key}: HTTP {st} {body[:200]!r}")
            else:
                got = json.loads(body).get("size")
                if got != size:
                    raise RuntimeError(f"mpu {key}: worker reports size {got}, expected {size}")
        except Exception:
            http("POST", f"{url}?uploadId={upload_id}&abort=1", data=b"", headers=headers)
            raise
    print(f"uploaded {label}: {key} ({size} bytes)")


def verify_public(key, size, sha):
    size2, sha2 = sha256_url(f"{CHANNEL_BASE}/{key}")
    if size2 != size or sha2 != sha:
        raise RuntimeError(f"VERIFY FAILED {key}: got {size2} bytes sha256={sha2}, "
                           f"expected {size} bytes sha256={sha}")
    print(f"verified {key}: {size} bytes sha256={sha}")


def verify_stored(token, key, size, sha=None):
    """Verify an uploaded object against what the store actually holds.

    Uses the authenticated /_upload/<key>?head=1 route (same route the
    mpu-complete fallback already uses): it reads the stored object
    directly, so Cloudflare's edge HTML injection never touches it —
    the old GET-the-public-URL verify could never pass for HTML
    (1.7.1: publish died at the site-file verify step). The worker's
    head route returns { size } only (worker.js), so the check is the
    stored size; no stored sha is available to compare. `sha` is the
    local file's sha256, printed for traceability only.

    NOTE (2026-11-19): a freshly rotated UPLOAD_TOKEN takes seconds to
    reach every edge node — the first HEAD after wait_token_live can
    still 403 while a later one succeeds (observed: 403, then 200 five
    seconds later). Retry 403 briefly instead of failing the publish.
    """
    import time
    last_st, last_body = 0, b""
    for attempt in range(6):
        st, body = http("GET", f"{CHANNEL_BASE}/_upload/{key}?head=1",
                        headers={"X-Upload-Token": token}, timeout=30)
        last_st, last_body = st, body
        if st != 403:
            break
        time.sleep(5)
    st, body = last_st, last_body
    if st != 200:
        raise RuntimeError(f"VERIFY FAILED {key}: HEAD HTTP {st} {body[:200]!r}")
    try:
        got = json.loads(body).get("size")
    except Exception:
        raise RuntimeError(f"VERIFY FAILED {key}: HEAD returned unparseable body {body[:200]!r}")
    if got != size:
        raise RuntimeError(f"VERIFY FAILED {key}: stored {got} bytes, expected {size} bytes")
    print(f"verified {key}: {size} bytes (stored size via HEAD"
          + (f", local sha256={sha}" if sha else "") + ")")


class ManifestNotFound(RuntimeError):
    """The channel manifest genuinely does not exist (HTTP 404) —
    the ONLY unreadable-manifest state --allow-first-publish may
    treat as a first publish (sweep 173 D7). A 403, a transport
    failure or malformed JSON is a broken channel, not a first
    publish: treating those as first publish is exactly how the
    2.20.0 run wrote build 1 with floor = itself."""


_VERSION_RE = re.compile(r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$")


def parse_version(value):
    """(major, minor, patch) for a strict x.y.z version, else None.
    Sweep 173 D7: --version and every manifest version/floor are
    validated through here — a malformed or regressing version must
    abort before any upload, never regress latestVersion."""
    if not isinstance(value, str):
        return None
    m = _VERSION_RE.match(value)
    return tuple(int(part) for part in m.groups()) if m else None


def get_current_manifest(manifest_key):
    """Fetch + parse the live channel manifest. FAILS LOUD (raises) on
    any transport error, non-200, or unparseable body — never returns
    None. 2026-12-25 (2.20.0): this returned None on an IncompleteRead
    and main() silently published build 1 with default floor, needing
    a manual manifest repair. Callers that can tolerate a missing
    manifest (staging / explicit first publish) must catch and say so."""
    st, body = http("GET", f"{CHANNEL_BASE}/{manifest_key}", timeout=30, retries=5)
    if st == 404:
        raise ManifestNotFound(
            f"GET {CHANNEL_BASE}/{manifest_key} -> HTTP 404 "
            f"({len(body)} bytes); no current manifest")
    if st != 200:
        raise RuntimeError(
            f"GET {CHANNEL_BASE}/{manifest_key} -> HTTP {st} "
            f"({len(body)} bytes); cannot read current build/floor")
    try:
        manifest = json.loads(body)
    except Exception as e:
        raise RuntimeError(
            f"GET {CHANNEL_BASE}/{manifest_key} returned unparseable "
            f"JSON ({len(body)} bytes): {e}")
    if not isinstance(manifest, dict):
        raise RuntimeError(
            f"GET {CHANNEL_BASE}/{manifest_key} returned "
            f"{type(manifest).__name__}, expected a manifest object")
    return manifest


def main():
    ap = argparse.ArgumentParser(description="Publish a Titer release to the update channel.")
    ap.add_argument("--version", required=True, help="Release version, e.g. 1.1.0")
    ap.add_argument("--artifacts", required=True, help="Dir with Titer-<version>.zip/.dmg[/linux] files")
    ap.add_argument("--notes", default="", help="Release notes line for the manifest")
    ap.add_argument("--staging", action="store_true",
                    help="Write channel/staging-version.json instead of channel/version.json")
    ap.add_argument("--site", default=None,
                    help="Dir of download-site files to publish to the bucket root (index.html, styles.css, ...)")
    ap.add_argument("--dry-run", action="store_true", help="Print the plan; upload nothing")
    ap.add_argument("--signatures", default=None,
                    help="JSON file {update,updateArm64,updateX64: base64 Ed25519} "
                         "signed on the Mac over canonical payloads; verified "
                         "against the pinned publisher key before upload")
    ap.add_argument("--require-signatures", action="store_true",
                    help="Abort unless every update asset carries a verified signature")
    ap.add_argument("--raise-min-to-latest", action="store_true",
                    help="Raise minVersion/minBuild to this release. ONLY when "
                         "older versions are actually broken (security, data "
                         "loss/corruption, broken update path, protocol "
                         "incompatibility); requires --min-reason. Default: "
                         "carry the previous manifest floor forward "
                         "(Smit, Dec 17 2026).")
    ap.add_argument("--min-reason", default="",
                    help="Specific breakage justifying --raise-min-to-latest; "
                         "recorded in the publish log/release record")
    ap.add_argument("--publisher-pubkey", default=PUBLISHER_PUBLIC_KEY_B64,
                    help="Override pinned publisher key (TEST ONLY; prints loud)")
    ap.add_argument("--allow-first-publish", action="store_true",
                    help="Permit publishing when NO current production "
                         "manifest can be read (genuine first publish: "
                         "build 1, floor = this release). Without this, "
                         "an unreadable current manifest ABORTS the "
                         "publish before any upload — never silently "
                         "reset build/floor (2.20.0 build-1 incident).")
    args = ap.parse_args()
    if args.staging and (args.raise_min_to_latest or (args.min_reason or "").strip()):
        print("ERROR: --raise-min-to-latest/--min-reason do not apply to a staging publish (fixed floor 0); refusing to silently ignore them")
        return 1
    version = args.version
    if parse_version(version) is None:
        print(f"ERROR: --version {version!r} is not a version like 2.21.0; "
              "aborting before any upload")
        return 1
    manifest_key = "channel/staging-version.json" if args.staging else "channel/version.json"
    channel = "staging" if args.staging else "production"

    # --- collect artifacts ---
    files = []  # (local path, bucket key, label)
    art = args.artifacts
    zip_name = f"Titer-{version}.zip"
    zip_path = os.path.join(art, zip_name)
    if not os.path.isfile(zip_path):
        print(f"ERROR: missing required {zip_name} in {art}")
        return 1
    # Per-arch channel assets (Dec 16): updateArm64 = plain (aarch64)
    # zip, updateX64 = x64 zip, and the single "update" asset guard-era
    # clients read must be the UNIVERSAL (fat) zip or arm64 installs
    # refuse the x64 payload after download and loop. Universal is
    # required when both per-arch zips exist.
    x64_zip_name = f"Titer-{version}-x64.zip"
    x64_zip_path = os.path.join(art, x64_zip_name)
    uni_zip_name = f"Titer-{version}-universal.zip"
    uni_zip_path = os.path.join(art, uni_zip_name)
    if os.path.isfile(x64_zip_path) and not os.path.isfile(uni_zip_path):
        print(f"ERROR: missing required {uni_zip_name} in {art} (guard-era arm64 rescue)")
        return 1
    if os.path.isfile(uni_zip_path):
        files.append((uni_zip_path, f"downloads/{uni_zip_name}", "update zip"))
        files.append((zip_path, f"downloads/{zip_name}", "arm64 zip"))
        if os.path.isfile(x64_zip_path):
            files.append((x64_zip_path, f"downloads/{x64_zip_name}", "x64 zip"))
    elif os.path.isfile(x64_zip_path):
        files.append((x64_zip_path, f"downloads/{x64_zip_name}", "update zip"))
        files.append((zip_path, f"downloads/{zip_name}", "arm64 zip"))
    else:
        files.append((zip_path, f"downloads/{zip_name}", "update zip"))
    dmgs = []
    for arch in ("aarch64", "x64"):
        p = os.path.join(art, f"Titer-{version}-{arch}.dmg")
        if os.path.isfile(p):
            dmgs.append((arch, p))
            files.append((p, f"downloads/Titer-{version}-{arch}.dmg", f"{arch} dmg"))
    if not dmgs:
        print(f"ERROR: no DMG found (expected Titer-{version}-aarch64.dmg and/or -x64.dmg) in {art}")
        return 1
    linux = None
    for name in sorted(os.listdir(art)):
        # Skip .sha256 sidecars: the loop keeps the LAST match, and the
        # sidecar sorts after the artifact, so without this the manifest's
        # Linux updateUrl would point at the checksum file (2.0.15).
        if name.startswith(f"Titer-{version}-linux.") and not name.endswith(".sha256"):
            linux = (name, os.path.join(art, name))
            files.append((linux[1], f"downloads/{name}", "linux artifact"))
    site_files = []
    if args.site:
        for name in sorted(os.listdir(args.site)):
            p = os.path.join(args.site, name)
            if os.path.isfile(p) and not name.startswith("."):
                site_files.append((p, name, f"site {name}"))

    specs = []
    for path, key, label in files + site_files:
        size = os.path.getsize(path)
        if size == 0:
            print(f"ERROR: {label} {key} is zero bytes; refusing to publish an empty artifact")
            return 1
        specs.append({"path": path, "key": key, "label": label,
                      "size": size, "sha256": sha256_file(path)})

    # --- manifest (built before uploading; written LAST) ---
    try:
        current = get_current_manifest(manifest_key)
    except ManifestNotFound as e:
        if args.staging:
            print(f"WARNING: staging manifest unreadable ({e}); "
                  "staging build/floor are fixed 0, continuing")
            current = None
        elif args.allow_first_publish:
            print(f"WARNING: no current manifest ({e}); "
                  "--allow-first-publish set, treating as first publish "
                  "(build 1, floor = this release)")
            current = None
        else:
            print(f"ERROR: {e}")
            print("ERROR: aborting BEFORE any upload — refusing to guess "
                  "build number / min floor. Fix channel reachability "
                  "and re-run (or pass --allow-first-publish for a "
                  "genuine first publish).")
            return 2
    except RuntimeError as e:
        if args.staging:
            print(f"WARNING: staging manifest unreadable ({e}); "
                  "staging build/floor are fixed 0, continuing")
            current = None
        else:
            # Sweep 173 D7: --allow-first-publish does NOT cover this
            # branch — only a genuine 404 is a first publish. A 403 /
            # transport failure / malformed manifest aborts even with
            # the flag (the 2.20.0 build-1 incident shape).
            # Abort BEFORE anything is uploaded rather than publish a
            # manifest whose build/minVersion reset to defaults.
            print(f"ERROR: {e}")
            print("ERROR: aborting BEFORE any upload — refusing to guess "
                  "build number / min floor. Fix channel reachability "
                  "and re-run (or pass --allow-first-publish for a "
                  "genuine first publish).")
            return 2
    prev_startup = (current or {}).get("startup")
    if prev_startup is None:
        prev_startup = {}
    if not isinstance(prev_startup, dict):
        print(f"ERROR: current manifest startup is {prev_startup!r}, expected an object; aborting before any upload")
        return 2
    # Sweep 175 E13: carried startup fields are republished verbatim,
    # so their types are validated, not trusted.
    for field, typ in (("enabled", bool), ("message", str), ("disabledMessage", str)):
        if field in prev_startup and not isinstance(prev_startup[field], typ):
            print(f"ERROR: current manifest startup.{field} is {prev_startup[field]!r}, expected {typ.__name__}; aborting before any upload")
            return 2
    if "schema" in prev_startup and (not isinstance(prev_startup["schema"], int)
            or isinstance(prev_startup["schema"], bool)):
        print(f"ERROR: current manifest startup.schema is {prev_startup['schema']!r}, expected an integer; aborting before any upload")
        return 2
    prev_plats = prev_startup.get("platforms")
    if prev_plats is None:
        prev_plats = {}
    if not isinstance(prev_plats, dict):
        print(f"ERROR: current manifest startup.platforms is {prev_plats!r}, expected an object; aborting before any upload")
        return 2
    if args.staging:
        build = 0
        min_version, min_build = "0.0.0", 0
    elif current is None:
        # Only reachable via --allow-first-publish (handled above).
        build = 1
        min_version, min_build = version, build
    else:
        prev_build = current.get("build")
        if not isinstance(prev_build, int) or isinstance(prev_build, bool) \
                or prev_build < 1:
            print(f"ERROR: current manifest build is {prev_build!r}, "
                  "expected a positive integer; aborting before any "
                  "upload rather than resetting the build counter")
            return 2
        current_version = parse_version(current.get("version"))
        if current_version is None:
            print(f"ERROR: current manifest version is "
                  f"{current.get('version')!r}, expected a version like "
                  "2.21.0; aborting before any upload")
            return 2
        if parse_version(version) < current_version:
            print(f"ERROR: --version {version} is older than the "
                  f"current manifest version {current.get('version')}; "
                  "refusing to regress latestVersion, aborting before "
                  "any upload")
            return 2
        if current.get("version") == version:
            print(f"WARNING: current manifest is already {version} "
                  f"(build {prev_build}); re-publishing as build "
                  f"{prev_build + 1}")
        build = prev_build + 1
        # Force-update floor (Smit, Dec 17 2026, supersedes Dec 16
        # min=latest): routine publishes move latest only; min stays at
        # the previous manifest floor (2.7.3/82 at policy adoption) and
        # rises only when older versions are actually broken, named via
        # --raise-min-to-latest --min-reason "<breakage>".
        prev_mac = prev_plats.get("mac")
        if prev_mac is None:
            prev_mac = {}
        if not isinstance(prev_mac, dict):
            print(f"ERROR: current manifest mac platform is {prev_mac!r}, expected an object; aborting before any upload")
            return 2
        raise_reason = (args.min_reason or "").strip()
        if raise_reason and not args.raise_min_to_latest:
            print("ERROR: --min-reason without --raise-min-to-latest would be silently ignored; pass both or neither")
            return 1
        if args.raise_min_to_latest:
            if not raise_reason:
                print("ERROR: --raise-min-to-latest requires --min-reason "
                      "naming the specific breakage in older versions")
                return 1
            min_version, min_build = version, build
            print(f"min RAISED to {min_version}/{min_build}: {raise_reason}")
        else:
            # No silent floor defaults (sweep 173 D7 strict typing +
            # sweep 174 shape checks): guessing a floor could
            # force-update (or un-force) the whole fleet.
            min_version = prev_mac.get("minVersion")
            min_build = prev_mac.get("minBuild")
            if parse_version(min_version) is None or not isinstance(min_build, int) \
                    or isinstance(min_build, bool) or min_build < 1:
                print(f"ERROR: current manifest mac platform floor is "
                      f"minVersion={min_version!r} minBuild={min_build!r}; "
                      "refusing to guess the force-update floor, aborting "
                      "before any upload")
                return 2
            # Sweep 175 E4: a carried floor above the release being
            # published would force-update users past latest itself.
            if parse_version(min_version) > parse_version(version) or min_build > build:
                print(f"ERROR: carried min floor {min_version}/{min_build} is above "
                      f"the release being published {version}/{build}; aborting before any upload")
                return 2
            print(f"min floor carried forward: {min_version}/{min_build} "
                  f"(latest {version}/{build})")
    # A carried-over Linux entry is republished verbatim (manifest
    # construction below, on the staging path too); validate it on
    # every path, not just production (sweep 176 F3). The
    # latest-vs-release ceilings only apply off staging, where
    # build/version are the real release's (staging build is fixed 0).
    prev_linux = prev_plats.get("linux")
    if not linux and prev_linux:
        # Sweep 175 E3: a non-object or partial entry must abort,
        # never ride through into the manifest. Sweep 176 F3:
        # latestBuild must not sit above the release build either,
        # and updateUrl must stay on the channel host over https —
        # Linux clients follow it out of the signed-channel manifest.
        def _pos_int(v):
            return isinstance(v, int) and not isinstance(v, bool) and v >= 1
        if not isinstance(prev_linux, dict) \
                or parse_version(prev_linux.get("minVersion")) is None \
                or parse_version(prev_linux.get("latestVersion")) is None \
                or not _pos_int(prev_linux.get("minBuild")) \
                or not _pos_int(prev_linux.get("latestBuild")) \
                or not isinstance(prev_linux.get("updateUrl"), str) \
                or not prev_linux["updateUrl"].startswith(CHANNEL_BASE + "/") \
                or parse_version(prev_linux["minVersion"]) > parse_version(prev_linux["latestVersion"]) \
                or prev_linux["minBuild"] > prev_linux["latestBuild"] \
                or (not args.staging
                    and parse_version(prev_linux["latestVersion"]) > parse_version(version)) \
                or (not args.staging and prev_linux["latestBuild"] > build):
            print(f"ERROR: current manifest linux platform entry is "
                  f"{prev_linux!r}; refusing to carry a malformed "
                  "entry forward, aborting before any upload")
            return 2
    zip_spec = next(s for s in specs if s["label"] == "update zip")
    dmg_spec = next(s for s in specs if "dmg" in s["label"])  # aarch64 first
    import datetime
    manifest = {
        "version": version,
        "build": build,
        "notes": args.notes or ("STAGING TEST MANIFEST - not a real release. "
                                "Placeholder assets for channel-path verification; "
                                "the E2E gate lane replaces these with real test artifacts."
                                if args.staging else ""),
        "released": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "update": {"url": f"{CHANNEL_BASE}/{zip_spec['key']}",
                   "sha256": zip_spec["sha256"], "size": zip_spec["size"]},
        **({"updateArm64": {"url": f"{CHANNEL_BASE}/{arm_spec['key']}",
                            "sha256": arm_spec["sha256"], "size": arm_spec["size"]}}
           if (arm_spec := next((x for x in specs if x["label"] == "arm64 zip"), None)) else {}),
        **({"updateX64": {"url": f"{CHANNEL_BASE}/{x64_spec['key']}",
                          "sha256": x64_spec["sha256"], "size": x64_spec["size"]}}
           if (x64_spec := next((x for x in specs if x["label"] == "x64 zip"), None)) else {}),
        "full": {"url": f"{CHANNEL_BASE}/{dmg_spec['key']}",
                 "sha256": dmg_spec["sha256"], "size": dmg_spec["size"]},
        "fullZip": {"url": f"{CHANNEL_BASE}/{zip_spec['key']}",
                    "sha256": zip_spec["sha256"], "size": zip_spec["size"]},
        "startup": {
            "schema": 1,
            "enabled": prev_startup.get("enabled", True),
            "disabledMessage": prev_startup.get(
                "disabledMessage", "Titer updates are paused right now."),
            "message": prev_startup.get("message", ""),
            "platforms": {
                "mac": {"latestVersion": version, "latestBuild": build,
                        "minVersion": min_version, "minBuild": min_build,
                        "updateUrl": f"{CHANNEL_BASE}/{zip_spec['key']}"},
                # Mac-only publish (no Linux artifact in the dir): carry the
                # previous Linux entry over verbatim, so Linux users stay on
                # their last good version instead of being offered the new
                # version with a bare site-root updateUrl.
                "linux": ({"latestVersion": version, "latestBuild": build,
                           "minVersion": min_version, "minBuild": min_build,
                           "updateUrl": f"{CHANNEL_BASE}/downloads/{linux[0]}"}
                          if linux else
                          (prev_plats.get("linux") or
                           {"latestVersion": version, "latestBuild": build,
                            "minVersion": min_version, "minBuild": min_build,
                            "updateUrl": f"{CHANNEL_BASE}/"})),
                # Windows is the biggest user base; its block must
                # never drop. Installer lives on the GitHub release.
                "windows": {"latestVersion": version, "latestBuild": build,
                            "minVersion": min_version, "minBuild": min_build,
                            "updateUrl": f"https://github.com/smitpatel316/Titer/releases/download/v{version}/Titer-{version}-windows-x64.exe"},
            },
        },
    }
    # --- publisher signatures (verify BEFORE any upload) ---
    sigs = {}
    if args.signatures:
        try:
            with open(args.signatures) as f:
                sigs = json.load(f)
        except Exception as e:
            print(f"ERROR: --signatures file is unreadable/unparseable: {e}")
            return 1
        if not isinstance(sigs, dict):
            print("ERROR: --signatures JSON must be an object {update,updateArm64,updateX64: base64}")
            return 1
        unknown = sorted(set(sigs) - {"update", "updateArm64", "updateX64"})
        if unknown:
            print(f"ERROR: --signatures has unknown field(s) {unknown} (typo would silently leave an asset unsigned)")
            return 1
    if args.publisher_pubkey != PUBLISHER_PUBLIC_KEY_B64:
        print("WARNING: publisher pubkey OVERRIDDEN (test only) — signatures "
              "will NOT verify in production clients")
    try:
        pubkey = base64.b64decode(args.publisher_pubkey, validate=True)
    except Exception:
        print("ERROR: --publisher-pubkey is not valid base64")
        return 1
    if len(pubkey) != 32:
        print(f"ERROR: --publisher-pubkey must decode to 32 bytes, got {len(pubkey)}")
        return 1
    arch_labels = {"update": "legacy", "updateArm64": "arm64", "updateX64": "x64"}
    # Sweep 175 E13: a signature naming an asset this publish does not
    # carry is an operator error (wrong arch set signed), not a no-op.
    for field in sorted(sigs):
        if field not in manifest:
            print(f"ERROR: --signatures has {field} but this publish carries no {field} asset; refusing to silently ignore it")
            return 1
    for field, label in arch_labels.items():
        asset = manifest.get(field)
        if not asset:
            continue
        sig_b64 = sigs.get(field)
        if sig_b64 is None:
            if args.require_signatures:
                print(f"ERROR: --require-signatures but no signature for {field}")
                return 1
            print(f"signature {field}: absent (compat window)")
            continue
        if not isinstance(sig_b64, str):
            print(f"ERROR: signature {field} is not a base64 string")
            return 1
        try:
            sig = base64.b64decode(sig_b64, validate=True)
        except Exception:
            print(f"ERROR: signature {field} is not valid base64")
            return 1
        if not _ed25519_verify(pubkey, canonical_payload(version, label, asset), sig):
            print(f"ERROR: signature {field} does NOT verify against publisher key")
            return 1
        asset["signature"] = sig_b64
        print(f"signature {field}: verified ({label})")
    # Lane B clients select updateByArch only when present; mirror the
    # signed per-arch assets there so both selection paths verify.
    by_arch = {k: manifest[f] for k, f in
               (("arm64", "updateArm64"), ("x64", "updateX64")) if f in manifest}
    if by_arch:
        manifest["updateByArch"] = by_arch
    manifest_bytes = (json.dumps(manifest, indent=1) + "\n").encode()
    manifest_sha = hashlib.sha256(manifest_bytes).hexdigest()

    print(f"channel: {channel}  manifest: {CHANNEL_BASE}/{manifest_key}")
    print(f"version: {version} (build {build})")
    for s in specs:
        print(f"  {s['label']}: {s['key']} {s['size']} bytes sha256={s['sha256']}")
    print(f"  manifest: {manifest_key} {len(manifest_bytes)} bytes sha256={manifest_sha}")
    if args.dry_run:
        print("dry run: nothing uploaded, no secret rotated")
        return 0

    # --- rotate the ephemeral upload token, then upload + verify ---
    # Sweep 176 F1: failures from here on are exit 3, never an
    # uncaught traceback (rc=1, which the contract reserves for
    # local input errors with nothing uploaded). By this point
    # partial uploads may exist — and if the manifest verify is
    # what failed, the manifest may already be LIVE.
    token = secrets.token_urlsafe(32)
    phase = "upload-token rotation"
    # Sweep 179 A15: rotation only begins at set_upload_token; a
    # cert_account_id() failure before it rotated/uploaded nothing
    # and must not claim partial uploads may exist (exit 3).
    rotation_began = False
    try:
        acct = cert_account_id()
        rotation_began = True
        set_upload_token(acct, token)
        phase = "upload-token liveness check"
        wait_token_live(token)
        for s in specs:
            phase = f"upload/verify of {s['label']} ({s['key']})"
            upload_file(token, s["key"], s["path"], s["size"], s["label"])
            verify_stored(token, s["key"], s["size"], s["sha256"])
        # Manifest LAST, only after every asset verified.
        tmp = f"/tmp/titer-manifest-{version}-{channel}.json"
        with open(tmp, "wb") as f:
            f.write(manifest_bytes)
        phase = "channel manifest upload"
        upload_file(token, manifest_key, tmp, len(manifest_bytes), "channel manifest")
        os.unlink(tmp)
        phase = "channel manifest verify (the manifest may already be LIVE)"
        verify_stored(token, manifest_key, len(manifest_bytes), manifest_sha)
    except Exception as e:
        print(f"ERROR: publish FAILED during {phase}: {e}")
        if not rotation_began:
            print("ERROR: exit 2 — failed before upload-token rotation "
                  "began; nothing was rotated or uploaded, so it is "
                  "safe to fix the cause and re-run.")
            return 2
        print("ERROR: exit 3 — partial uploads may exist and the channel "
              "manifest may already be live; check the channel state "
              "before re-running, do not blindly re-publish over it.")
        return 3
    finally:
        token = None  # dropped from memory; next run rotates a fresh one

    # --- local state (manifest only; no secrets) ---
    # The publish already succeeded and verified; a local state
    # write failure must not turn it into a failure exit (F1).
    try:
        os.makedirs(STATE_DIR, exist_ok=True)
        with open(f"{STATE_DIR}/manifest-{version}-{channel}.json", "w") as f:
            f.write(json.dumps(manifest, indent=1) + "\n")
        with open(f"{STATE_DIR}/manifest-current-{channel}.json", "w") as f:
            f.write(json.dumps(manifest, indent=1) + "\n")
    except OSError as e:
        print(f"WARNING: published + verified, but local state write failed: {e}")

    print(f"\nPUBLISHED {version} (build {build}) to the {channel} channel")
    print(f"manifest: {CHANNEL_BASE}/{manifest_key}")
    print(f"update zip: {manifest['update']['url']} sha256={manifest['update']['sha256']}")
    print(f"full dmg:   {manifest['full']['url']} sha256={manifest['full']['sha256']}")
    if linux:
        print(f"linux:      {CHANNEL_BASE}/downloads/{linux[0]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

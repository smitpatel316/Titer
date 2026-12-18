# Manifest signing ceremony

Exact checklist for signing Titer's update-channel manifest with the offline
publisher key, verifying the result offline before anything publishes, and
flipping signature enforcement on. This document describes the contract the
code already enforces; it performs no ceremony itself and contains no key
material.

Status on `main`: the publisher **public** key is pinned
in both layers, `REQUIRE_MANIFEST_SIGNATURE` is still `false` in both layers
(compat window), and `scripts/publish-v1.2.py` does not yet sign or emit
per-arch assets. Section 9 lists the held steps that close those gaps.

## 1. Key contract: exactly which bytes are signed

A signature never covers the manifest file bytes, JSON formatting, or the
whole `version.json`. Each installable asset carries its own Ed25519
signature over one canonical payload string. The payload is defined
identically in `src/lib/channel.ts` (`canonicalAssetPayload`) and
`src-tauri/src/updater.rs` (`canonical_asset_payload`); the shared
test vectors in `tests/plane6/updater-hardening.ts` pin the two to the same
bytes.

Payload (UTF-8, six lines joined by `\n`, **no trailing newline**):

```
TiterUpdate1
<version, leading v/V stripped>
<archLabel>
<asset url, verbatim>
<asset sha256, lower-cased>
<asset size, decimal, no separators>
```

Worked example (the shared TEST vector shape from `updater-hardening.ts`):

```
TiterUpdate1
2.0.41
arm64
https://titer.smitpatel.net/downloads/Titer-2.0.41-arm64.zip
aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
137190059
```

Rules that are part of the contract, not implementation detail:

- Version: one leading `v` or `V` is stripped (`2.7.0` and `v2.7.0` sign the
  same payload). Anything else is signed verbatim and will fail the clients'
  version-shape check before verification.
- sha256 is lower-cased before signing, so an upper-case manifest hash
  verifies iff its lower-case form was signed.
- URL and size are signed verbatim. Changing either after signing breaks
  the signature (this is the transplant/tamper drill in §8).
- Algorithm: pure Ed25519 (no context string, no pre-hash), as in WebCrypto
  `Ed25519`, `ring::signature::ED25519`, and Node `sign(null, …)`.
- Key encoding: raw 32-byte public key, canonical padded standard base64
  (44 chars ending `=`). Signature encoding: raw 64-byte signature,
  canonical padded standard base64 (88 chars ending `==`). Unpadded,
  URL-safe, or whitespace-carrying encodings are malformed, not merely
  unusual (`isValidSignature` in `channel.ts`; the shell's
  `STANDARD` decoder in `verify_asset_signature` in `updater.rs`).

Arch labels — the third payload line — come from asset selection
(`assetForArch` in `channel.ts`; `parse_channel_manifest_for_arch`
in `updater.rs`):

| Manifest field | Payload label | Who selects it |
| --- | --- | --- |
| `updateByArch.arm64` | `arm64` | New clients on Apple Silicon |
| `updateByArch.x64` | `x64` | New clients on Intel Macs |
| `updateArm64` | `arm64` | Flat per-arch clients (Dec 16, 2026 shape) |
| `updateX64` | `x64` | Flat per-arch clients (Dec 16, 2026 shape) |
| `update` (legacy, single-arch) | `legacy` | Fallback when no `updateByArch` block applies and no flat entry names the client's arch; the only field pre-Lane-B clients read |

Selection precedence matters for what publish must emit (§3): when
`updateByArch` is present, a client resolves **only its own arch's entry** —
never the legacy zip, never the other arch. A manifest with `updateByArch`
but a missing entry for a client's arch offers that client nothing
installable. Only a manifest with no `updateByArch` block falls back —
to the flat entry for the client's arch when one is named, else to the
legacy `update` zip (which is built for one processor only, §3).

What the signature does **not** cover (read this before trusting it):

- `notes`, `build`, `released`, and the whole `startup` block — including
  `startup.enabled`, every platform's `latestVersion`/`minVersion`, and
  every `updateUrl`. A tampered floor (`minVersion`) forces an update on
  signature-valid clients; the signature gives no protection there. The
  channel host's integrity is what protects those fields today.
- `full` and `fullZip` (site-download DMG/zip). No canonical label exists
  for them in code, so they are **not signed** and must not carry a
  `signature` field. The offline verifier fails loud if one appears.
- The downloaded bytes themselves. Those are bound transitively: the
  signed payload fixes the expected sha256 and size, and the download and
  apply paths re-hash the staged zip against the manifest before any swap
  (`channel_update_asset` in `updater.rs` is the single resolver
  both paths funnel through; the signature gate runs inside it, before
  curl ever runs).

Pinned public key (the only key material in this repo, public half only):

- `src/lib/channel.ts`: `PUBLISHER_PUBLIC_KEY_B64`
- `src-tauri/src/updater.rs`: `PUBLISHER_PUBLIC_KEY_B64` (same value)
- SHA-256 fingerprint of the DER public key, printed by the verifier:
  `b6c81ee5b31fbb11b2ce8d98a0a4c0530566bbc922606205ca42758c415d5ef9`

If the two pins ever disagree, both clients are broken in different ways.
The offline verifier (§4, Phase 4) parses both pins and refuses to run on
disagreement; treat that refusal as a stop-the-ceremony defect, not a
warning to override.

## 2. Key custody rules

The private half was generated on Smit's Mac at the Dec 16, 2026 ceremony.
As recorded in both pin comments (`channel.ts`, `updater.rs`): the private half is held only there
(`~/.titer/`, directory mode 700, key file mode 600) and backed up by Smit offline; it never enters this
repo or any build. The exact private-key filename and on-disk format are
Smit's offline record — they are not in this repo, and this ceremony does
not invent or guess them.

Rules for every ceremony from now on:

1. The private key is read **only on Smit's Mac**, only for signing, only
   inside the signing step (Phase 3). It is never copied into the repo, a
   worktree, `~/Downloads`, CI, a GitHub secret, chat, or a `.ips`/log
   bundle, and never read by any script in this repository. The signer in
   Phase 3 is Smit-side tooling that loads the existing key; no script
   shipped here accepts a private-key path.
2. Before signing, confirm you are on the Mac holding the key and print
   the pinned public fingerprint (§1). If the derived fingerprint is not
   `b6c81ee5…`, stop: you are holding the wrong key (or a rotated one —
   see rule 5).
3. Sign only payloads produced by the Phase 2 draft for the exact release
   being cut, on that same Mac session. Never sign a payload fetched from
   the live channel, from CI output, or from anyone else's machine.
4. Backups stay offline and Smit-only, per the original ceremony. A backup
   copied to a cloud drive, repo, or second person's machine is a
   compromise event (rule 6), not a convenience.
5. Rotation is a new ceremony, not an edit: generate the new keypair on the
   Mac, update **both** pins (same two lines), update the fingerprint in
   both pin comments and this document, ship a release carrying the new
   pin with `REQUIRE_MANIFEST_SIGNATURE` still `false`, sign that bridge
   release's manifest with the **old** key (so clients pinned to the old
   key can install it), then sign with the new key.
   `REQUIRE_MANIFEST_SIGNATURE=false` permits a *missing* signature, never
   a signature from a different key: a client still pinned to the old key
   — with enforcement on or off — refuses a new-key-signed manifest.
   Clients that miss the bridge release therefore cannot update across
   the rotation in place; their recovery is a manual download of a
   re-keyed release (see §5 — rotation after the flip requires the same
   manual-download recovery for old-pin clients; plan it before it is
   needed).
6. Suspected compromise or loss: say so in the release record immediately.
   Loss after the flip means no in-place update path exists for flipped
   clients until a re-key release reaches them by manual download (§5).
   Compromise means every signature from the key is suspect; rotate per
   rule 5 and treat the loss window conservatively.

## 3. What publish must emit

"Publish" is `scripts/publish-v1.2.py` run from the Mac (the release
workflow, `.github/workflows/release.yml`, is build-check only: it creates
no release, writes no manifest, and must never gain signing secrets). The
script uploads assets first, verifies each stored object, and writes the
manifest **last**, so a manifest that answers always names assets already
in place. Signing (§4) happens after sha256/size are known and before that
manifest upload. Keep that order.

Required manifest fields, by consumer. "Parser requires" means: absent or
malformed rejects the manifest (loudly, in the web client) or the resolver
(shell) — see `isManifest`/`isValidAsset` in `channel.ts` and
`parse_channel_manifest_for_arch` in `updater.rs`.

| Field | Required by | Shape rules |
| --- | --- | --- |
| `version` | Both parsers | Semver shape (`2.7.0`, optionally `v`-prefixed, optional `-pre`/`+build`) |
| `build` | Recorded, not enforced | Previous live build + 1 (publish script increments; staging uses 0) |
| `update.url` / `.sha256` / `.size` | Both parsers when present | https URL, authority exactly `titer.smitpatel.net`; sha256 64 hex; size positive integer |
| `update.signature` | Signed manifests (§4) | Canonical base64, 64 bytes; Ed25519 over the `legacy` payload |
| `updateArm64` + `updateX64` **or** `updateByArch.arm64` + `updateByArch.x64` | New clients offer only own-arch assets when a per-arch block is present | Both arch entries, each complete (`url`/`sha256`/`size`/`signature`); a block with one arch strands the other arch's Macs (§1) |
| `full`, `fullZip` | Site/verifier shape checks | Same asset shape as `update`, no `signature` field (out-of-contract, §1) |
| `startup.enabled`, `startup.disabledMessage` | `decideUpdate` | Boolean / string when present; `enabled:false` pauses all offers |
| `startup.platforms.mac` | Mac verdicts | `latestVersion`/`minVersion` valid versions when present; `updateUrl` should equal the `update` URL |
| `startup.platforms.linux` | Linux verdicts | Same shape; carried over verbatim on Mac-only publishes |
| `startup.platforms.windows` | Windows verdicts | **Optional.** Absence is the healthy live shape (Windows clients fall back to top-level `version` + `0.0.0` floor). When present: `latestVersion`/`minVersion` valid versions, `updateUrl` naming the Windows version. There is no signed Windows asset field in the manifest type — the Windows installer is a manual site/GitHub download, never an in-place update |

Per-arch artifact names the publish dir must contain (filenames are the
published download names): `Titer-<version>.zip` (legacy single-arch payload,
required today), `Titer-<version>-aarch64.dmg`, `Titer-<version>-x64.dmg`
(at least one DMG required), optional `Titer-<version>-linux.*`. Per-arch
**zip** payloads for `arm64`/`x64` entries follow the same
`Titer-<version>-<arch>.zip` naming the client fixtures use; the publish
script must be taught to build/collect them (held step H2, §9). Note the
legacy `update` zip is built for one processor only: the shell's arch guard
refuses it on the other arch, which is precisely why the per-arch entries
are required once `updateByArch` exists.

Gap against today's publish script (verified on `main`): the manifest
builder emits `update`/`full`/`fullZip`/`startup{mac,linux}` only — no
per-arch fields, no signatures, no `windows` block. The signed ceremony
manifest therefore cannot be produced by the unmodified script yet; §9
holds that work explicitly instead of pretending otherwise.

## 4. Ceremony checklist

Run on Smit's Mac, from a clean checkout of the exact release commit.
Check each phase off in the release record; a failed check stops the
ceremony (fix forward in the same phase — never skip to publish).

### Phase 0 — Preconditions

- [ ] Working tree clean at the release commit; `git log -1` recorded.
- [ ] Both pins read back and equal: `channel.ts` and
      `updater.rs` print the same `PUBLISHER_PUBLIC_KEY_B64`.
- [ ] `REQUIRE_MANIFEST_SIGNATURE` state recorded in both layers (§5 says
      when it may be `true`; expect `false` until flip day).
- [ ] Private key present on this Mac under `~/.titer/` with the
      directory mode 700 and the key file mode 600 (600 on the directory
      would remove search permission and lock the signing process out);
      derived public fingerprint equals
      `b6c81ee5b31fbb11b2ce8d98a0a4c0530566bbc922606205ca42758c415d5ef9`.
      Do not print, copy, or `cat` the private key itself (§2 rule 2).

### Phase 1 — Build artifacts

- [ ] Build both Mac architectures (and the legacy single-arch zip) from the
      release commit (`scripts/build-mac-dmg.sh` for DMGs; the publish
      dir layout is in §3).
- [ ] For every installable zip, record its published URL
      (`https://titer.smitpatel.net/downloads/Titer-<version>….zip`),
      byte size, and sha256 (`shasum -a 256 <file>`). These three values
      per asset are exactly what gets signed — no other artifact property
      is bound.

### Phase 2 — Assemble the unsigned draft manifest

- [ ] Draft the full manifest locally (staging channel first):
      `version`, `build`, `notes`, `released`, `update` (legacy),
      `updateByArch.arm64` + `updateByArch.x64` (or flat
      `updateArm64`+`updateX64`), `full`, `fullZip`, `startup` with
      `mac`/`linux` (and `windows` only if intentionally emitted, §3).
      No `signature` fields yet; no signature on `full`/`fullZip` ever.
- [ ] Print every canonical payload and eyeball it against §1 (version
      stripped, sha lower-case, correct arch label per field):

      ```
      node scripts/verify-manifest-signature.mjs <draft.json> --print-payloads --allow-unsigned
      ```

      (Exit will be PASS-with-warnings in compat inspection mode; the
      printed payloads are the Phase 3 input. Any shape FAIL here stops
      the ceremony — fix the draft, do not sign around it.)

### Phase 3 — Sign each installable asset (Smit, on the Mac only)

- [ ] For each installable field, Smit's signer (Smit-side tooling loading
      the existing `~/.titer/` key — held step H1, §9) signs that field's
      exact Phase 2 payload bytes (UTF-8, no trailing newline) with pure
      Ed25519 and returns the 64-byte signature as canonical padded
      standard base64 (88 chars, `==`).
- [ ] Insert each signature into its own asset only:
      `updateByArch.arm64.signature` over the `arm64` payload,
      `updateByArch.x64.signature` over the `x64` payload,
      `update.signature` over the `legacy` payload for the same version.
      When the flat shape is emitted instead of (or alongside) the
      nested block, `updateArm64.signature` / `updateX64.signature`
      likewise carry the `arm64` / `x64` payload signatures for their
      own assets — a flat entry without its signature is not signed
      by the nested entry's. Never copy a signature across archs or
      fields (§8 transplant drill).
- [ ] Save the signed manifest as the ceremony artifact (e.g.
      `manifest-<version>-signed.json` in the release dir, outside the
      repo). Record its sha256 in the release record. The draft and the
      signed file differ only by the added `signature` fields — diff them
      to confirm nothing else moved.

### Phase 4 — Verify offline (no network, pinned key)

- [ ] Verify the signed file with the shipped verifier. It parses the
      pinned key from `channel.ts`, cross-checks `updater.rs`, prints the
      DER fingerprint, and exits non-zero on any defect:

      ```
      node scripts/verify-manifest-signature.mjs manifest-<version>-signed.json
      node scripts/verify-manifest-signature.mjs manifest-<version>-signed.json --arch arm64
      node scripts/verify-manifest-signature.mjs manifest-<version>-signed.json --arch x64
      ```

      Required output: fingerprint `b6c81ee5…`, `OK` per installable
      asset, final `verify-manifest-signature: PASS`, exit 0. **Never**
      pass `--pubkey-b64`, `--allow-unsigned`, `--allow-no-legacy`, or
      `--allow-paused` in a ceremony check: `--pubkey-b64` swaps in a
      test key (fixtures only, banner-printed), `--allow-unsigned` is
      for inspecting pre-signing legacy manifests only, and the other
      two waive coverage/pause failures a release must never carry.
- [ ] Confirm the verifier's `--print-payloads` output for the signed file
      is byte-identical to the Phase 2 payloads that were signed.
- [ ] Confirm coverage, not just signatures: the full manifest carries a
      signed entry for every asset clients select — `arm64`, `x64`, and
      the legacy flat `update` (pre-Lane-B clients read only the flat
      entry). The verifier enforces this: with `updateByArch` present,
      a missing per-arch entry FAILs in every mode (a signed flat or
      legacy entry is shadowed and does not substitute), a half-present
      flat pair (`updateArm64` without `updateX64`, or vice versa)
      FAILs, a per-arch entry whose URL names the wrong arch FAILs
      (swapped entries sign and verify clean under their field
      labels), and all-mode FAILs on a missing legacy entry. Never pass `--allow-no-legacy`
      or `--allow-paused` in a ceremony check — they exist only for an
      intentional legacy drop / emergency pause, and either one in a
      release manifest is a stop-the-ceremony defect.

### Phase 5 — Publish staging, then production (manifest last)

- [ ] Publish assets + signed manifest to **staging**
      (`channel/staging-version.json`, via the publish script's
      `--staging` path once H2 lands). Fetch the staged manifest back to a
      file and re-run Phase 4 against the fetched bytes — verify what
      clients will receive, not what you meant to send. The fetched
      file's sha256 must equal the signed Phase 3 artifact's recorded
      digest; a mismatch means staging did not receive the approved
      bytes — stop, do not proceed:

      ```
      curl -fsSL https://titer.smitpatel.net/channel/staging-version.json -o /tmp/staging-version.json
      node scripts/verify-manifest-signature.mjs /tmp/staging-version.json
      ```

- [ ] Exercise staging with real clients: Apple Silicon and Intel Macs
      (each offered its own arch), plus one pre-Lane-B client (must read
      the legacy `update` asset and ignore the rest). An unsigned-compat
      client must still install a signed manifest; a signed-bad staging
      manifest must refuse loud with nothing installed (§8). This
      requires a staging-routed setup: in-repo clients fetch the
      production URL (`CHANNEL_MANIFEST_URL` in `channel.ts`), so an
      ordinary client does not exercise staging by default. Route both
      the offer check and the native download/install path to staging
      (including for the legacy client); without that setup, the fetch
      + Phase 4 verification above proves the staged bytes only — do
      not record the rehearsal as passed on that basis.
- [ ] Publish production through the normal path (assets first, stored
      objects HEAD-verified, manifest last). Fetch
      `https://titer.smitpatel.net/channel/version.json` to a file and
      re-run Phase 4 on those exact bytes before announcing the release.
      The fetched file's sha256 must equal the digest recorded in
      Phase 3 for the approved manifest — signature validity alone does
      not prove production received that manifest (an earlier valid
      signed release, or one differing only in unsigned `startup`
      policy, would otherwise pass). A mismatch means stop and
      re-publish; do not announce.
- [ ] Record: release commit, manifest sha256, verifier output, staging
      client results, production fetch verification. No private-key
      material, paths beyond `~/.titer/`, or payload signer internals in
      the record.

## 5. Flipping `REQUIRE_MANIFEST_SIGNATURE` (both layers)

Enforcement is two independent constants that must flip together, in their
own release, only after both preconditions in the code comments hold:
(a) the pinned public key has shipped in a release users run, and
(b) the live channel is verified (Phase 4/5 on fetched production bytes)
to sign **every** installable asset. While either is unproven, both stay
`false` — flipping early bricks the update channel for unsigned-era
manifests with no upside.

Flip steps:

1. `src/lib/channel.ts`:
   `export const REQUIRE_MANIFEST_SIGNATURE = false;` → `= true;`
2. `src-tauri/src/updater.rs`:
   `const REQUIRE_MANIFEST_SIGNATURE: bool = false;` → `= true;`
3. Update the pin comments' compat-window wording in both files and the
   `REQUIRE_MANIFEST_SIGNATURE` pins in `tests/plane6/updater-hardening.ts`,
   `tests/plane17/gate185.ts`, and `tests/plane21/f.ts` (all currently
   pin `false`). The Rust
   `verify_asset_signature` tests likewise pin the compat behaviour —
   update them in the same PR, not after.
4. Ship that change as its own release. From that release on, an unsigned
   manifest is refused (`absent-required` in the web client; a hard error
   in the shell resolver), and a signed-but-unverifiable one fails loud
   with nothing installed and a manual-download path offered.
5. Keep signing every manifest from then on. There is no "unsigned
   emergency publish" for flipped clients; §6 is the rollback story.

One-way warning: clients already shipped with `true` cannot be un-flipped
remotely. Reverting the flip PR only helps future releases. A flipped
client whose channel stops signing (lost key, broken publish) gets no
in-place updates until a fixed, correctly signed manifest — or a manual
download of a re-keyed release (§2 rules 5–6) — reaches it. That is the
intended security property, taken on deliberately at flip time, with the
staging ceremony (§4 Phase 5) as the rehearsal.

## 6. Rollback: a bad manifest publishes

Three different failures hide inside "bad manifest"; keep them separate.

**Bad signature / malformed signed manifest (channel-side mistake).**
Clients refuse it before downloading: the shell gate runs inside the one
resolver (`channel_update_asset` in `updater.rs`) and the web client
maps every non-`ok`/non-`absent-compat` verdict to a loud refusal with
nothing installed and manual download as the only path. Users stay on their
previous version; nothing half-installs. This is the safe failure — the
ceremony's job is to make it rare, not to make it recoverable by weakening
verification.

Channel rollback procedure:

1. Stop the bleeding first: restore the previous production manifest bytes
   at `channel/version.json` (the publish script saves every published
   manifest at `<state>/manifest-<version>-<channel>.json` and
   `manifest-current-<channel>.json` under its `STATE_DIR`,
   `/home/hatch/workspace/helix-release/state` in
   `scripts/publish-v1.2.py`). Re-upload through the same worker route;
   assets of the bad release stay in the bucket harmlessly once no live
   manifest names them.
2. Build-number caveat: clients record `build` but do not enforce
   monotonicity (see `channel.ts`), while the next normal publish
   increments from whatever build the live manifest carries. A byte-restore
   therefore makes the next publish reuse build numbers. Acceptable in an
   emergency stop-the-offer restore; prefer instead, once diagnosed,
   republishing a corrected manifest through the normal flow (which
   increments from the bad build) and keeping rebuild numbering monotonic.
3. Confirm the restored bytes before announcing. After enforcement has
   shipped, re-run Phase 4 (strict) on the fetched restored bytes.
   Before the flip, the last-known-good predecessor may be unsigned and
   cannot pass strict Phase 4 by design: confirm that pre-enforcement
   restore instead by (a) sha256 equality with the archived manifest
   bytes the publish script saved, and (b) a `--allow-unsigned` shape
   run, and announce it plainly as a pre-enforcement restore. (After
   the flip, an unsigned restore no longer recovers in-place updates
   for enforcement clients; say so if that is the situation.)
   Announce plainly: which version was withdrawn, that no client installed
   from it (verifier/client refusal), and what to do (nothing, or manual
   download if they attempted an install).

**Emergency pause instead of restore.** A manifest with
`startup.enabled: false` (plus `disabledMessage`) pauses all offers via
`decideUpdate` without naming a new asset. Use it when the previous
manifest is also suspect or the asset itself is wrong; it protects every
client generation including pre-Lane-B ones, which ignore signatures.
The verifier FAILs a paused manifest by default (so a release draft
carrying the pause block cannot publish clean); verifying an
intentional pause manifest takes the explicit `--allow-paused` flag,
which WARNs by name.

**Correctly signed but buggy app.** That is not a manifest failure and
this ceremony does not roll it back. Installed-bundle recovery is the
crash-loop rollback watch (`src/lib/update-rollback.ts`, gate185 G8):
a bad launch loop arms rollback to the backed-up previous bundle. Channel
rollback above still applies to stop further offers of the buggy version.

## 7. Manual verification without the script (fallback)

The script is the ceremony path. If `node` is unavailable on the signing
Mac, the manual equivalent is: print each payload with `--print-payloads`
logic by hand from §1 (six lines, `printf` with `\n` separators and **no**
trailing newline), verify the signature with any Ed25519 verifier against
the raw 32-byte pinned key from `channel.ts` (`PUBLISHER_PUBLIC_KEY_B64`), and confirm the DER
fingerprint (`b6c81ee5…`) from the public key you used. If any pin cannot
be read back from both source files, stop — do not verify against a key
transcribed from this document alone.

## 8. Failure drills (gate185 matrix)

Rehearse these against **staging** before the first production signing and
before the §5 flip. "Verifier" is `scripts/verify-manifest-signature.mjs`
(offline, pinned key); "client" is the web + shell behaviour pinned in
`tests/plane6/updater-hardening.ts` and `tests/plane17/gate185.ts`. The
lane pins for this ceremony (`tests/plane21/f.ts`) automate the verifier
column with ephemeral discard keys; the client column stays with
plane6/gate185.

| Drill | Verifier (offline script) | Client (gate185/plane6) |
| --- | --- | --- |
| Signature absent | FAIL `signature absent` (default); PASS-with-WARN only under `--allow-unsigned` | `absent-compat` today; `absent-required` after flip |
| Signed, valid | OK per asset, exit 0 | `ok`, installable offer proceeds |
| Signed by foreign/wrong key | FAIL `does not verify` | `bad`: no offer, loud alert, 0 downloads, manual offered (G3) |
| arm64 signature transplanted onto x64 asset (or `legacy`↔arch copy) | FAIL `does not verify` (arch label is payload-bound) | `bad` (G2 transplant pin) |
| Size flipped after signing | FAIL `does not verify` | `bad` (G2 size-flip pin) |
| sha256 flipped after signing | FAIL `does not verify` | Download/apply hash check also fails loud (G4) |
| URL flipped after signing | FAIL `does not verify` | `bad`; off-host URL rejected earlier by shape/host gate |
| Version flipped after signing | FAIL `does not verify` | `bad`; equal/older version is `quiet`, never an offer (G5) |
| Upper-case sha256 in manifest | OK (canonical lower-casing) | OK (shared TEST vector pin) |
| `v`-prefixed version (`v2.7.0`) | OK (canonical stripping) | OK (normalised before compare) |
| Malformed signature (short, unpadded, URL-safe, whitespace) | FAIL `malformed` — never a compat pass | Whole manifest rejected at parse (`isValidSignature`); `malformed` verdict (G6) |
| Signature present, no key configured (client build defect) | n/a (script refuses unparsable pin, exit 2) | `present-no-key`, refuse loud (G2) |
| One arch entry malformed, other arch fine | FAIL whole run (all-mode checks every known field) | Web client rejects whole manifest; shell deserialises only the selected arch — ceremony standard is the stricter web behaviour: both entries valid, always |
| Per-arch manifest, an arch entry missing | FAILs `updateByArch.x64 is missing` in every mode — a signed flat `updateX64`/legacy entry is shadowed and does not substitute | No selection for that arch, manual-download text, 0 downloads (G1/G3) |
| Flat pair half-present, or per-arch entries swapped | FAILs `flat per-arch pair is incomplete` / `names an Intel (x64) asset` — swapped entries verify under their field labels, so naming is checked too | Flat-era client for the missing arch falls back to the legacy single-arch zip and is refused by the Mach-O guard |
| Legacy `update` entry missing | All-mode FAILs `legacy update entry is missing` (`--allow-no-legacy` only for an intentional drop) | Pre-per-arch clients read only the legacy entry: no offer |
| `startup.enabled: false` | FAILs `channel paused` (`--allow-paused` WARNs, emergency pause only) | No offers (`decideUpdate` pause) |
| `full`/`fullZip` carrying a signature | FAIL out-of-contract (§1) | Shape-only today; never install-verified |
| Truncated / corrupt download, checksum mismatch | n/a (post-signature download plane) | Loud failure, no apply, no quit (G4) |
| Slow quit while swap armed | n/a | Swap never races/fails (G7) |
| Crash-loop after a good install | n/a | Rollback watch arms to backed-up bundle (G8) |

Exact gate numbers for the client column on `main`: run
`node --import tsx tests/plane6/updater-hardening.ts` and
`node --import tsx tests/plane17/gate185.ts` and record their PASS/FAIL
tails in the release record. Do not paste counts from this document into a
future record — re-run and quote the live tail.

## 9. Held steps (not done by this change)

This change ships the contract, the offline verifier, and its pins. The
following ceremony actions remain held for Smit/Atlas, in order:

- **H1 (Smit, Mac only): signer tooling.** A Smit-side signer that loads
  the existing `~/.titer/` private key (format/filename per Smit's offline
  record) and signs Phase 2 payload bytes, printing only signatures. No
  signing code ships in this repo and no script here accepts key material.
- **H2 (Atlas/Smit): publish integration.** Teach
  `scripts/publish-v1.2.py` to collect per-arch zips, emit
  `updateByArch` (and optionally flat fields / `startup.platforms.windows`),
  invoke H1 after sha/size computation and before manifest upload, then
  run `scripts/verify-manifest-signature.mjs` on the exact manifest bytes
  before uploading them (fail the publish on non-zero exit). Until H2
  lands, Phase 3/5 are manual.
- **H3 (Smit): first staging ceremony.** Phases 0–5 against
  `channel/staging-version.json`, including the §8 drills on staging
  clients of both archs plus one pre-Lane-B client.
- **H4 (Smit/Atlas): first signed production publish**, fetched back and
  re-verified per Phase 5, with the release record completed.
- **H5 (Atlas): flip PR** per §5, only after H4 has soaked and the §5
  preconditions are evidenced. Includes the plane6/gate185/Rust pin
  updates listed there.

Nothing in H1–H5 may be shortcut by generating a fresh key inside CI, in
this repo's worktrees, or with the test fixtures from
`tests/plane21/f.ts` (ephemeral discard keys, private halves never leave
that process, and the pinned production key is never used there).




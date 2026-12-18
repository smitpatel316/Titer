# Titer website — https://titer.smitpatel.net/

`index.html` is the download page (Mac / Linux / Windows cards, hero, screenshots).
It is the source of truth for the live site.

## Edit + deploy

1. Edit `index.html` directly. It is a single static file (no build step).
   Since Dec 4, 2026 (Codex's "Simplify the Titer website for scientists",
   main `670bb9f6`) its two screenshots are small embedded webp images
   (hero + figure, ~105 KB together) — 190 KB total, with the footer
   AlternativeTo badge as the only external image — and it loads its
   fonts from Google Fonts. Per-file SHA-256 values
   are NOT shown on the page itself; the page links to the GitHub release
   ("Release notes and checksums") where they live.
2. Deploy from this file — do NOT deploy from the old local versioned dirs
   (`~/workspace/helix-release/site-v*`, `~/.helix-*-release/site-v*`), which
   are now just history:

   `python3 ~/workspace/helix-release/deploy-site.py --file site/index.html --key index.html`

   That rotates the ephemeral upload token, uploads to the R2 bucket root, and
   verifies the live page matches this file.
3. Never run a deploy while `publish-v1.1.py` is running — both rotate the same
   shared upload token and will 403 each other.

## Validation page (DRAFT — do not publish yet)

`validation.html` is generated from the known-answer pins in this repo
(R-backed reference cases, NIST StRD certified values, SciPy/mpmath exact
values) by `scripts/validation-report.mjs` — one command, `npm run
validation:report`, regenerates it byte-for-byte. Every number on the
page is counted from a repo file at generation time and names its source.

**Status: draft copy.** The page is marked DRAFT in its own banner and
must not be deployed without Smit's copy approval. When approved, deploy
it like the home page with `--key validation.html`; the in-app About
credits and Help ▸ Validation Results already point at
`https://titer.smitpatel.net/validation.html`.

## Live vs this file

Cloudflare injects two markers into the served HTML (a `cdn-cgi/content`
anchor after `<body>` and a `__CF$cv$params` bot-management script before
`</body>`), both with per-fetch tokens. The live page therefore never matches
this file byte-for-byte; after stripping those two injections it must match
exactly. `deploy-site.py` does that check automatically.

## History

This file was the `site-v2.0.22` build (deployed Dec 4, 2026 for the 2.0.22
release: Mac + Linux + Windows all on 2.0.22). The one-off build script that
produced it (`build-site-v222.py`) lives with that release's workdir, not here.

# Titer Extension & Plugin SDK Guide

Titer extensions add custom statistical analyses without modifying core Titer. All R execution stays sandboxed inside webR WebAssembly with static/runtime scanning and explicit user permission consent.

## 1. Plugin Manifest (`plugin.json`)

Every plugin declares `apiVersion: "3.0"`, a unique `id`, least-privilege `permissions`, and one or more `analyses`:

```json
{
  "id": "org.my-lab.assay-qc",
  "name": "Assay QC",
  "version": "1.0.0",
  "apiVersion": "3.0",
  "author": "Lab Name",
  "license": "MIT",
  "permissions": ["read-table"],
  "analyses": [
    {
      "id": "my-metric",
      "label": "My Metric",
      "tableTypes": ["column"],
      "minColumns": 2,
      "parameters": [],
      "questions": [],
      "compute": {
        "kind": "r",
        "code": "c(diff_mean = mean(g0) - mean(g1))"
      }
    }
  ]
}
```

Columns arrive in R as numeric vectors `g0`, `g1`, `g2`, … and return a **named numeric vector**.

## 2. Permissions (Least Privilege)

- Request only what your plugin needs (typically `["read-table"]`).
- Titer always prompts the user before enabling a plugin and re-prompts whenever permissions or versions change.
- Never assume `network` or `write-analysis` permissions are granted silently.

## 3. R Security Scanning

All declarative R compute blocks are checked by `scanPluginRCodeRuntime` (`src/plugins/gates.ts`). Avoid filesystem, process, network, or dynamic code-evaluation calls (`system`, `system2`, `eval`, `parse`, `readLines`, `writeLines`, `download.file`, etc.). Stick to pure vectorized arithmetic and approved statistical functions.

## 4. Packaging & Publisher Attestation

Package a plugin folder into a distributable archive using the bundled script:

```bash
npm run extension:pack -- path/to/plugin-dir
```

Managed/marketplace extensions use Ed25519 publisher attestation and SHA-256 hash pinning (`src/plugins/publisher-attestation.ts`). Unsigned local plugins still require explicit per-permission user consent.

## 5. Reference Examples

- [`src/plugins/examples/hello-analysis/`](../src/plugins/examples/hello-analysis/) — minimal R + TypeScript analyses.
- [`src/plugins/examples/qpcr-ddct/`](../src/plugins/examples/qpcr-ddct/) — Livak $2^{-\Delta\Delta C_t}$ qPCR fold-change analysis.
- [`src/plugins/examples/elisa-4pl-qc/`](../src/plugins/examples/elisa-4pl-qc/) — Zhang (1999) $Z'$-factor, S/B, S/N and %CV from the declarative `plugin.json` R compute (it returns exactly `z_prime`, `signal_to_background`, `signal_to_noise`, `cv_pos_pct` and `cv_neg_pct`); the TypeScript helper in the same folder additionally computes a verdict, which the declarative plugin does not return.
- [`src/plugins/examples/flow-qc/`](../src/plugins/examples/flow-qc/) — flow cytometry QC example.

## 6. Licensing Boundary (GPL-3.0)

Core Titer is licensed **GPL-3.0-or-later**. Standalone plugins communicating strictly via the documented JSON manifest / host API boundary may choose their own OSI-approved license (e.g., MIT, Apache-2.0, GPL-3.0). Contributions to core Titer remain GPL-3.0-or-later.

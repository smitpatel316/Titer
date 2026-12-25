// One-click academic citation generator (Roadmap M7-4).
//
// Reads the live app version from `package.json`, the pinned R / webR
// versions from `src/stats/webr.ts`, and the canonical Zenodo DOI pinned in
// `CITATION.cff`. Pure module — no DOM, no network.
import { version as APP_VERSION } from "../../package.json";
import { R_VERSION, WEBR_VERSION } from "../stats/webr";

export const TITER_DOI = "10.5281/zenodo.24569160";
export const TITER_REPO_URL = "https://github.com/smitpatel316/Titer";
export const TITER_SITE_URL = "https://titer.smitpatel.net";
export const TITER_VALIDATION_URL = "https://titer.smitpatel.net/validation.html";
export const TITER_AUTHOR_FAMILY = "Patel";
export const TITER_AUTHOR_GIVEN = "Smit";
export const TITER_LICENSE = "GPL-3.0-or-later";

export type CitationFormat = "bibtex" | "ris" | "apa" | "nature";

export const CITATION_FORMATS: { id: CitationFormat; label: string }[] = [
  { id: "apa", label: "APA" },
  { id: "nature", label: "Nature / Methods" },
  { id: "bibtex", label: "BibTeX" },
  { id: "ris", label: "RIS" },
];

export interface CitationOptions {
  version?: string;
  rVersion?: string;
  webrVersion?: string;
  year?: number;
}

const cleanVersion = (v: string): string => v.replace(/^v/i, "").trim();

export function formatCitation(format: CitationFormat, opts: CitationOptions = {}): string {
  const version = cleanVersion(opts.version ?? APP_VERSION);
  const rVersion = cleanVersion(opts.rVersion ?? R_VERSION);
  const webrVersion = cleanVersion(opts.webrVersion ?? WEBR_VERSION);
  const year = opts.year ?? 2026;
  const doiUrl = `https://doi.org/${TITER_DOI}`;

  switch (format) {
    case "bibtex": {
      const key = `titer_${version.replace(/[^a-zA-Z0-9]+/g, "_")}`;
      return [
        `@software{${key},`,
        `  author    = {${TITER_AUTHOR_FAMILY}, ${TITER_AUTHOR_GIVEN}},`,
        `  title     = {{Titer}: Open-source scientific data analysis and graphing},`,
        `  year      = {${year}},`,
        `  version   = {${version}},`,
        `  publisher = {Zenodo},`,
        `  doi       = {${TITER_DOI}},`,
        `  url       = {${TITER_REPO_URL}},`,
        `  license   = {${TITER_LICENSE}},`,
        `  note      = {Statistical engine: R ${rVersion} via webR ${webrVersion}}`,
        `}`,
      ].join("\n");
    }
    case "ris":
      return [
        "TY  - COMP",
        `AU  - ${TITER_AUTHOR_FAMILY}, ${TITER_AUTHOR_GIVEN}`,
        "TI  - Titer: Open-source scientific data analysis and graphing",
        `PY  - ${year}`,
        `VL  - ${version}`,
        "PB  - Zenodo",
        `DO  - ${TITER_DOI}`,
        `UR  - ${TITER_REPO_URL}`,
        `N1  - License: ${TITER_LICENSE}; Statistical engine: R ${rVersion} via webR ${webrVersion}`,
        "ER  -",
      ].join("\n");
    case "apa":
      return `${TITER_AUTHOR_FAMILY}, ${TITER_AUTHOR_GIVEN[0]}. (${year}). Titer (Version ${version}) [Computer software]. Zenodo. ${doiUrl}`;
    case "nature":
      return `Statistical analyses and graphs were generated using Titer v${version} (${TITER_SITE_URL}; doi:${TITER_DOI}), backed by R v${rVersion} (webR v${webrVersion}).`;
  }
}

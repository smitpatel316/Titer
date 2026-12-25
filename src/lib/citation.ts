// One-click academic citation generator (Roadmap M7-4).
//
// Reads the live app version from `package.json`, the pinned R / webR
// versions from `src/stats/webr.ts`, and the canonical Zenodo DOI pinned in
// `CITATION.cff`. Pure module — no DOM, no network.
import pkg from "../../package.json" with { type: "json" };
const APP_VERSION = pkg.version;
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

/** A version string safe to interpolate into every format (sweep 173
 *  C9): control characters, newlines and BibTeX braces/backslashes in an
 *  override would break the BibTeX entry or forge extra RIS lines, so
 *  they are stripped; an override left empty falls back to the pinned
 *  value. */
const cleanVersion = (v: string, fallback: string): string => {
  const cleaned = v
    .replace(/^v/i, "")
    // eslint-disable-next-line no-control-regex -- stripping controls is the point
    .replace(/[\u0000-\u001f\u007f{}\\]/g, "")
    .trim();
  return cleaned || fallback.replace(/^v/i, "").trim();
};

/** Escape a value for a BibTeX field body. */
const bibtexEscape = (v: string): string => v.replace(/\\/g, "\\\\").replace(/([{}])/g, "\\$1");

/** A value safe for one RIS line: no line breaks, no forged fields. */
const risSafe = (v: string): string => v.replace(/[\r\n]+/g, " ").trim();

export function formatCitation(format: CitationFormat, opts: CitationOptions = {}): string {
  const version = cleanVersion(opts.version ?? APP_VERSION, APP_VERSION);
  const rVersion = cleanVersion(opts.rVersion ?? R_VERSION, R_VERSION);
  const webrVersion = cleanVersion(opts.webrVersion ?? WEBR_VERSION, WEBR_VERSION);
  // The citation year is the year of citing (the release being cited is
  // named by its version), derived at call time — never hard-coded, so
  // it cannot go stale (sweep 173 C9). An override must be a plausible
  // integer year; anything else reads as the current year.
  const year =
    opts.year !== undefined && Number.isInteger(opts.year) && opts.year >= 1900 && opts.year <= 2100
      ? opts.year
      : new Date().getFullYear();
  const doiUrl = `https://doi.org/${TITER_DOI}`;

  switch (format) {
    case "bibtex": {
      const key = `titer_${version.replace(/[^a-zA-Z0-9]+/g, "_")}`;
      return [
        `@software{${key},`,
        `  author    = {${TITER_AUTHOR_FAMILY}, ${TITER_AUTHOR_GIVEN}},`,
        `  title     = {{Titer}: Open-source scientific data analysis and graphing},`,
        `  year      = {${year}},`,
        `  version   = {${bibtexEscape(version)}},`,
        `  publisher = {Zenodo},`,
        `  doi       = {${TITER_DOI}},`,
        `  url       = {${TITER_REPO_URL}},`,
        `  license   = {${TITER_LICENSE}},`,
        `  note      = {Statistical engine: R ${bibtexEscape(rVersion)} via webR ${bibtexEscape(webrVersion)}}`,
        `}`,
      ].join("\n");
    }
    case "ris":
      return [
        "TY  - COMP",
        `AU  - ${TITER_AUTHOR_FAMILY}, ${TITER_AUTHOR_GIVEN}`,
        "TI  - Titer: Open-source scientific data analysis and graphing",
        `PY  - ${year}`,
        `VL  - ${risSafe(version)}`,
        "PB  - Zenodo",
        `DO  - ${TITER_DOI}`,
        `UR  - ${TITER_REPO_URL}`,
        `N1  - License: ${TITER_LICENSE}; Statistical engine: R ${risSafe(rVersion)} via webR ${risSafe(webrVersion)}`,
        "ER  -",
      ].join("\n");
    case "apa":
      return `${TITER_AUTHOR_FAMILY}, ${TITER_AUTHOR_GIVEN[0]}. (${year}). Titer (Version ${version}) [Computer software]. Zenodo. ${doiUrl}`;
    case "nature":
      return `Statistical analyses and graphs were generated using Titer v${version} (${TITER_SITE_URL}; doi:${TITER_DOI}), backed by R v${rVersion} (webR v${webrVersion}).`;
  }
}

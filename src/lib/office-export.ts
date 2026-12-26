// Send to Word / PowerPoint / Keynote (v2 item 19, seq 217): one-click
// export of a graph or layout.
//
// Prism's Send-to-Office buttons place a graph straight into Word or
// PowerPoint, and on Mac its Send to Keynote (Shift-Command-H) places it
// in Keynote. Word/PowerPoint are genuine Office Open XML files — the
// graph's PNG embedded at its physical size, with its title — that the
// user opens in Word/PowerPoint. Keynote is different, and deliberately
// so: a .key is a ZIP of Snappy-framed protobuf (.iwa) files whose schema
// Apple never documented, so there is no file-side .key builder here (a
// hand-rolled .key Keynote may refuse is worse than none — seq 217 scope,
// Nov 2026). Prism itself never wrote a .key either: its Send to Keynote
// is a live-app handoff via AppleScript, and that is what the shell does
// — `send_to_keynote` builds the script itself from the values the page
// passes and runs it in Keynote on macOS, and Keynote saves the real
// .key. The page never hands the shell a script string (BUG-REPORT
// Round 2 Issue 1: a raw script from IPC was arbitrary AppleScript
// execution); `buildKeynoteScript` below remains as the suite-pinned
// shape reference for the exact script the shell builds.
import JSZip from "jszip";
import pkg from "../../package.json" with { type: "json" };
const APP_VERSION = pkg.version;
import { sha256Hex, TITER_MANIFEST_FILE, TITER_PROJECT_FILE } from "./office-relink";
import { sanitizeFileStem } from "./paths";
import type { ColorMode } from "./vector-export";

export type OfficeTarget = "word" | "powerpoint" | "keynote";

/** The file extension for a target ("docx" / "pptx" / "key"). */
export const officeExtension = (target: OfficeTarget) =>
  target === "word" ? "docx" : target === "powerpoint" ? "pptx" : "key";

/** The save-dialog title for a target. */
export const officeDialogTitle = (target: OfficeTarget) =>
  target === "word" ? "Send to Word" : target === "powerpoint" ? "Send to PowerPoint" : "Send to Keynote";

// ── Send options (seq 217 remainder) ───────────────────────────────────
// Prism's Send-to-Office dialog offers two choices Titer never had: how
// the graph goes in, and how it looks. Both ride on the builders below
// and the renderers that draw the PNG — the GUI and the MCP tool take
// the same options, so a dialog send and a headless send are the same
// document.

/** How the graph goes into the document — Prism's embed / link / picture
 *  choice. `picture` is what Titer always did: the PNG embedded in the
 *  file as a static picture. `link` references an external PNG file
 *  instead (the caller writes it next to the document under
 *  `linkName`); Word/PowerPoint load it from disk, so the picture
 *  updates when the file changes — and the document is not
 *  self-contained. `embed` embeds the picture AND the graph's data
 *  (see `embeddedData`): the object carries its source with it, so a
 *  recipient can recover the numbers from the document itself. */
export type OfficeInsert = "picture" | "embed" | "link";

export const OFFICE_INSERTS: { value: OfficeInsert; label: string }[] = [
  { value: "picture", label: "Picture" },
  { value: "embed", label: "Embedded object" },
  { value: "link", label: "Linked picture" },
];

/** The insert choice in `value`, or a plain-language refusal for anything else. */
export function parseOfficeInsert(value: string): OfficeInsert {
  if (value === "picture" || value === "embed" || value === "link") return value;
  throw new Error(`Unknown send choice “${value}” — the choices are picture, embed and link.`);
}

/** How the graph looks in the document — Prism's full color / black &
 *  white / grayscale display choice. The PNG is drawn that way before
 *  it goes in (the figure is walked first — see `grayscaleFigure` /
 *  `blackWhiteFigure`); the document itself holds an ordinary PNG. */
export type OfficeDisplay = "color" | "grayscale" | "bw";

export const OFFICE_DISPLAYS: { value: OfficeDisplay; label: string }[] = [
  { value: "color", label: "Full color" },
  { value: "grayscale", label: "Grayscale" },
  { value: "bw", label: "Black and white" },
];

/** The display choice in `value`, or a plain-language refusal for anything else. */
export function parseOfficeDisplay(value: string): OfficeDisplay {
  if (value === "color" || value === "grayscale" || value === "bw") return value;
  throw new Error(`Unknown display choice “${value}” — the choices are color, grayscale and bw (black and white).`);
}

/** The export colour mode a display choice draws as: "bw" is the
 *  `monochrome` colour mode (seq 216 remainder named the mode; the
 *  office `display` contract keeps "bw"). */
export function officeDisplayToColorMode(display: OfficeDisplay): ColorMode {
  return display === "bw" ? "monochrome" : display;
}

/** The default send — the old one-click behaviour: the PNG embedded as a
 *  picture, in colour. */
export const DEFAULT_OFFICE_SEND_OPTIONS: OfficeSendOptions = { insert: "picture", display: "color" };

/** Loose parsing for stored / pasted-in options: unknown or missing
 *  fields fall back per field, never through — a bad insert keeps a good
 *  display. Only the choices are stored; `embeddedData` is computed
 *  fresh for each send, never persisted. */
export function parseOfficeSendOptions(raw: unknown): OfficeSendOptions {
  const obj = (raw ?? {}) as Partial<OfficeSendOptions>;
  return {
    insert: obj.insert === "picture" || obj.insert === "embed" || obj.insert === "link" ? obj.insert : "picture",
    display: obj.display === "color" || obj.display === "grayscale" || obj.display === "bw" ? obj.display : "color",
  };
}

export function serializeOfficeSendOptions(options: OfficeSendOptions): string {
  return JSON.stringify(parseOfficeSendOptions(options));
}

// This Mac's preferences, never the project's: the last Send to Office
// choices — a choice made on one send is the next send's choice too.
// The localStorage access mirrors src/lib/autosave.ts: never throws (no
// localStorage in tests, private mode, or a quota error).
export const OFFICE_SEND_OPTIONS_KEY = "titer.office.send";

export function readOfficeSendOptions(): OfficeSendOptions {
  try {
    if (typeof localStorage === "undefined") return DEFAULT_OFFICE_SEND_OPTIONS;
    return parseOfficeSendOptions(JSON.parse(localStorage.getItem(OFFICE_SEND_OPTIONS_KEY) ?? "{}"));
  } catch {
    return DEFAULT_OFFICE_SEND_OPTIONS;
  }
}

export function rememberOfficeSendOptions(options: OfficeSendOptions): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(OFFICE_SEND_OPTIONS_KEY, serializeOfficeSendOptions(options));
  } catch {
    // not remembered; still works
  }
}

/** One file embedded in the document alongside the picture (`insert`
 *  `"embed"`): the graph's source data, so the object carries its
 *  numbers. `name` is the part name inside the package
 *  (`word/embeddings/<name>` / `ppt/embeddings/<name>`). */
export interface OfficeEmbeddedFile {
  name: string;
  bytes: Uint8Array;
}

/** The send options the GUI and the MCP tool share. */
export interface OfficeSendOptions {
  /** How the graph goes in (default `"picture"`). */
  insert?: OfficeInsert;
  /** How the graph looks (default `"color"`). */
  display?: OfficeDisplay;
  /** The source data to embed (`insert` `"embed"` only). */
  embeddedData?: OfficeEmbeddedFile[];
  /** Optional stable Titer graph/figure node ID for honest in-place relinking (P1-4). */
  graphId?: string;
  /** Optional `.hlx` project snapshot embedded as `titer-project.hlx` (`insert` `"embed"` only). */
  projectBytes?: Uint8Array;
}

const EMU_PER_INCH = 914400;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export interface OfficeImage {
  /** The graph/layout as PNG bytes (from the existing PNG export). */
  png: Uint8Array;
  /** The graph or figure title, shown above the image. */
  title: string;
  /** The PNG's pixel size — the physical size is pixels / DPI. */
  widthPx: number;
  heightPx: number;
  /** The DPI the PNG was rendered at. */
  dpi: number;
  /** How this image goes in (default `"picture"` — embedded as a static
   *  picture, as before). */
  insert?: OfficeInsert;
  /** The file the picture links to (`insert` `"link"` only): the name
   *  the caller writes the PNG under, next to the document. Defaults
   *  to the title as `<title>.png` (see `officeLinkName`). */
  linkName?: string;
  /** The source data to embed (`insert` `"embed"` only). */
  embeddedData?: OfficeEmbeddedFile[];
  /** Optional stable Titer graph/figure node ID for honest in-place relinking (P1-4). */
  graphId?: string;
  /** Optional `.hlx` project snapshot embedded as `titer-project.hlx` (`insert` `"embed"` only). */
  projectBytes?: Uint8Array;
}

/** The file a linked picture lives in: the caller's `linkName`, or the
 *  image title as `<title>.png`. `taken` holds the names already used
 *  in this document — a second image with the same title gets `-2`,
 *  `-3`, … so two linked pictures never collide on one file. */
export function officeLinkName(image: OfficeImage, taken: Set<string> = new Set()): string {
  const base = image.linkName ? sanitizeFileStem(image.linkName.replace(/\.png$/i, ""), "Graph") : sanitizeFileStem(image.title, "Graph");
  let name = `${base}.png`;
  let n = 2;
  while (taken.has(name)) name = `${base}-${n++}.png`;
  taken.add(name);
  return name;
}

/** The linked-picture file names for a batch of images, in order — the
 *  names the caller must write the PNGs under, next to the document.
 *  Only images with `insert` `"link"` get one (the rest get `null`). */
export function officeLinkedNames(images: OfficeImage[]): (string | null)[] {
  const taken = new Set<string>();
  return images.map((image) => (image.insert === "link" ? officeLinkName(image, taken) : null));
}

/** The content type for an embedded file's extension — the
 *  `[Content_Types].xml` Default the package needs for the part. */
function embeddedContentType(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "csv") return "text/csv";
  if (ext === "txt") return "text/plain";
  if (ext === "json") return "application/json";
  return "application/octet-stream";
}

/** Drop characters XML 1.0 cannot hold (C0 controls other than tab/LF/CR,
 *  U+FFFE/U+FFFF, lone surrogates): written raw they make the package invalid
 *  XML and Word/PowerPoint refuse or repair it. Mirrors
 *  `stripInvalidXmlChars` in store/mcp-export.ts — keep the two in step. */
const stripInvalidXmlChars = (text: string): string => {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdfff) {
      const next = text.charCodeAt(i + 1);
      if (code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
        out += text[i] + text[i + 1];
        i++;
      }
      continue;
    }
    if (code === 0xfffe || code === 0xffff) continue;
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) continue;
    out += text[i];
  }
  return out;
};

const escapeXml = (text: string) =>
  stripInvalidXmlChars(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The image's size in inches, fitted inside `maxW`×`maxH` without cropping. */
function fittedInches(image: OfficeImage, maxW: number, maxH: number) {
  // Finite as well as positive (sweep 136, the keynoteSizePoints rule):
  // an infinite pixel size passed `> 0`, scaled by 0, and wrote
  // cx="NaN" into the OOXML; an infinite DPI silently sized the image
  // to 0. Finite inputs can still overflow/underflow the division
  // (1e308 px at 1e-308 dpi), so the inches — and the fitted result —
  // are checked too.
  if (!(image.widthPx > 0 && image.heightPx > 0) || !Number.isFinite(image.widthPx) || !Number.isFinite(image.heightPx))
    throw new Error("Office export needs a positive image size.");
  if (!(image.dpi > 0) || !Number.isFinite(image.dpi)) throw new Error("Office export needs a positive DPI.");
  const widthIn = image.widthPx / image.dpi;
  const heightIn = image.heightPx / image.dpi;
  if (!(widthIn > 0 && heightIn > 0) || !Number.isFinite(widthIn) || !Number.isFinite(heightIn))
    throw new Error("Office export needs a positive image size.");
  const scale = Math.min(1, maxW / widthIn, maxH / heightIn);
  const fitted = { widthIn: widthIn * scale, heightIn: heightIn * scale };
  if (!(fitted.widthIn > 0 && fitted.heightIn > 0) || !Number.isFinite(fitted.widthIn) || !Number.isFinite(fitted.heightIn))
    throw new Error("Office export needs a positive image size.");
  return fitted;
}

function checkPng(png: Uint8Array) {
  if (png.length < PNG_MAGIC.length || !PNG_MAGIC.every((b, i) => png[i] === b))
    throw new Error("Office export needs a PNG image.");
}

/** A PNG's pixel size, read from its IHDR chunk — exact, whatever drew it. */
export function pngSize(png: Uint8Array): { widthPx: number; heightPx: number } | null {
  if (png.length < 24 || !PNG_MAGIC.every((b, i) => png[i] === b)) return null;
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { widthPx: view.getUint32(16), heightPx: view.getUint32(20) };
}

const emu = (inches: number) => Math.round(inches * EMU_PER_INCH);

/** A .docx: each image gets its title as a heading paragraph and the
 *  image centred in the 6.5×9 in text area of a letter page, one image
 *  per page (a page break between images, never after the last). A
 *  `picture` / `embed` image is embedded as `word/media/imageN.png`;
 *  a `link` image is referenced by its external file instead (no media
 *  part — the caller writes the PNG next to the document). An `embed`
 *  image's `embeddedData` rides along as `word/embeddings/<name>` with a
 *  `package` relationship, so the data travels with the document. */
async function collectOfficeEmbeddings(
  images: OfficeImage[],
  format: "docx" | "pptx",
): Promise<OfficeEmbeddedFile[]> {
  const sameBytes = (a: Uint8Array, b: Uint8Array) =>
    a.length === b.length && a.every((v, i) => v === b[i]);
  const embeddedByName = new Map<string, OfficeEmbeddedFile>();
  // Duplicate graphIds would produce a manifest our own relink rejects
  // (sweep 175 D5): refuse at export.
  const seenGraphIds = new Set<string>();
  for (const image of images) {
    if (image.insert !== "link" && image.graphId) {
      if (seenGraphIds.has(image.graphId))
        throw new Error(`Two graphs share graphId "${image.graphId}"; refusing to write a manifest relink would reject.`);
      seenGraphIds.add(image.graphId);
    }
  }
  for (const image of images) {
    // embeddedData rides ONLY an embed send: collecting it regardless
    // let a plain picture smuggle the source data (sweep 175 D4).
    if (image.insert !== "embed") continue;
    for (const f of image.embeddedData ?? []) {
      // Bare filename only: "../../document.xml" traversed out of
      // embeddings/ and overwrote package parts, and
      // "../titer-manifest.json" bypassed the reserved-name check.
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(f.name) || f.name.includes(".."))
        throw new Error(`Embedded file name "${f.name}" is not a bare filename; refusing to embed it.`);
      if (f.name === TITER_PROJECT_FILE || f.name === TITER_MANIFEST_FILE)
        throw new Error(
          `Embedded data already contains "${f.name}", which the generated Titer manifest owns; refusing to overwrite or be overwritten.`,
        );
      const prior = embeddedByName.get(f.name);
      // Same name, different bytes: first-wins silently embedded the wrong
      // data (sweep 173 B8). Identical bytes dedupe, as before.
      if (prior && !sameBytes(prior.bytes, f.bytes)) {
        throw new Error(`Two different embedded files are both named "${f.name}"; refusing to pick one silently.`);
      }
      if (!prior) embeddedByName.set(f.name, f);
    }
  }
  // The relink manifest rides picture and embed sends alike (sweep 173
  // B1): a plain picture is exactly what a later relink updates in
  // place. A linked picture has no media part to update, so it carries
  // no entry; the embedded project snapshot stays embed-only (a picture
  // send must not smuggle the whole project into the document).
  const hasEmbedMeta = images.some(
    (img) => img.insert !== "link" && (img.graphId !== undefined || (img.insert === "embed" && img.projectBytes !== undefined)),
  );
  if (hasEmbedMeta) {
    // A caller-supplied titer-project.hlx / titer-manifest.json would win
    // the embeddings slot while the generated manifest claimed it (B8).
    for (const reserved of [TITER_PROJECT_FILE, TITER_MANIFEST_FILE]) {
      if (embeddedByName.has(reserved)) {
        throw new Error(
          `Embedded data already contains "${reserved}", which the generated Titer manifest owns; refusing to overwrite or be overwritten.`,
        );
      }
    }
    const projectImages = images.filter(
      (img) => img.insert === "embed" && img.projectBytes !== undefined,
    );
    const projectBytes = projectImages[0]?.projectBytes;
    for (const img of projectImages) {
      if (projectBytes && img.projectBytes && !sameBytes(projectBytes, img.projectBytes)) {
        throw new Error("Embed images carry different project snapshots; refusing to embed only the first silently.");
      }
    }
    const projectFile = projectBytes ? TITER_PROJECT_FILE : undefined;
    if (projectBytes) {
      embeddedByName.set(TITER_PROJECT_FILE, { name: TITER_PROJECT_FILE, bytes: projectBytes });
    }
    const root = format === "docx" ? "word" : "ppt";
    const graphs = [];
    for (const [i, img] of images.entries()) {
      if (img.insert === "link") continue;
      graphs.push({
        imageIndex: i + 1,
        mediaPath: `${root}/media/image${i + 1}.png`,
        ...(img.graphId ? { graphId: img.graphId } : {}),
        title: img.title,
        ...(projectFile ? { projectFile } : {}),
        imageSha256: await sha256Hex(img.png),
      });
    }
    const manifest = {
      schema: 1 as const,
      titerVersion: APP_VERSION,
      format,
      ...(projectFile ? { projectFile } : {}),
      ...(projectBytes ? { projectSha256: await sha256Hex(projectBytes) } : {}),
      graphs,
    };
    embeddedByName.set(TITER_MANIFEST_FILE, {
      name: TITER_MANIFEST_FILE,
      bytes: new TextEncoder().encode(JSON.stringify(manifest, null, 2)),
    });
  }
  return [...embeddedByName.values()];
}

async function buildWord(images: OfficeImage[]): Promise<Uint8Array> {
  if (images.length === 0) throw new Error("Office export needs at least one graph.");
  const linked = officeLinkedNames(images);
  // Two images can carry the same table (a figure's panels, two graphs
  // off one table): one embedded part per name, the first one wins.
  const embedded = await collectOfficeEmbeddings(images, "docx");
  const embeddedExts = [...new Set(embedded.map((f) => f.name.split(".").pop()?.toLowerCase() ?? ""))].filter(Boolean);
  // rIds: one per image in order, then one per embedded file.
  const imageRIds = images.map((_, i) => `rId${i + 1}`);
  const embeddedRIds = embedded.map((_, i) => `rId${images.length + i + 1}`);
  const body = images
    .map((image, i) => {
      checkPng(image.png);
      const { widthIn, heightIn } = fittedInches(image, 6.5, 9);
      const cx = emu(widthIn);
      const cy = emu(heightIn);
      const title = escapeXml(image.title);
      const blip = image.insert === "link" ? `<a:blip r:link="${imageRIds[i]}"/>` : `<a:blip r:embed="${imageRIds[i]}"/>`;
      const pageBreak = i > 0 ? `<w:p><w:r><w:br w:type="page"/></w:r></w:p>` : "";
      return `${pageBreak}<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t xml:space="preserve">${title}</w:t></w:r></w:p><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${i + 1}" name="Graph"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${i + 1}" name="Graph"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill>${blip}<a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"/></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
    })
    .join("");
  const imageOverrides = images
    .map((image, i) =>
      image.insert === "link" ? "" : `<Override PartName="/word/media/image${i + 1}.png" ContentType="image/png"/>`,
    )
    .join("");
  const embeddedDefaults = embeddedExts
    .map((ext) => `<Default Extension="${escapeXml(ext)}" ContentType="${embeddedContentType(`x.${ext}`)}"/>`)
    .join("");
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${embeddedDefaults}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${imageOverrides}</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`,
  );
  const imageRels = images
    .map((image, i) =>
      image.insert === "link"
        ? `<Relationship Id="${imageRIds[i]}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${escapeXml(linked[i]!)}" TargetMode="External"/>`
        : `<Relationship Id="${imageRIds[i]}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${i + 1}.png"/>`,
    )
    .join("");
  const embeddedRels = embedded
    .map(
      (f, i) =>
        `<Relationship Id="${embeddedRIds[i]}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/package" Target="embeddings/${escapeXml(f.name)}"/>`,
    )
    .join("");
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${imageRels}${embeddedRels}</Relationships>`,
  );
  images.forEach((image, i) => {
    if (image.insert !== "link") zip.file(`word/media/image${i + 1}.png`, image.png);
  });
  embedded.forEach((f) => zip.file(`word/embeddings/${f.name}`, f.bytes));
  return zip.generateAsync({ type: "uint8array" });
}

/** A .pptx: one 13.333×7.5 in slide per image, the title in a textbox
 *  at the top and the image centred in the 12.333×6 in area below it.
 *  PowerPoint insists on a slide master, a layout and a theme, so the
 *  deck carries minimal versions of all three — a slide alone is not a
 *  deck it will open. A `picture` / `embed` image is embedded as
 *  `ppt/media/imageN.png`; a `link` image is referenced by its external
 *  file instead. An `embed` image's `embeddedData` rides along as
 *  `ppt/embeddings/<name>` with a `package` relationship on the
 *  presentation. */
async function buildPowerPoint(images: OfficeImage[]): Promise<Uint8Array> {
  if (images.length === 0) throw new Error("Office export needs at least one graph.");
  const linked = officeLinkedNames(images);
  const embedded = await collectOfficeEmbeddings(images, "pptx");
  const embeddedExts = [...new Set(embedded.map((f) => f.name.split(".").pop()?.toLowerCase() ?? ""))].filter(Boolean);
  // presentation.xml.rels rIds: rId1 is the slide master, rId2.. are the
  // slides, then one per embedded file.
  const slideRIds = images.map((_, i) => `rId${i + 2}`);
  const embeddedRIds = embedded.map((_, i) => `rId${images.length + i + 2}`);
  const slideXml = (image: OfficeImage): string => {
    checkPng(image.png);
    const { widthIn, heightIn } = fittedInches(image, 12.333, 6);
    const cx = emu(widthIn);
    const cy = emu(heightIn);
    const x = emu((13.333 - widthIn) / 2);
    const y = emu(1 + (6 - heightIn) / 2);
    const title = escapeXml(image.title);
    const blip = image.insert === "link" ? `<a:blip r:link="rId1"/>` : `<a:blip r:embed="rId1"/>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="6858000"/><a:chOff x="0" y="0"/><a:chExt cx="12192000" cy="6858000"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="228600"/><a:ext cx="11277600" cy="457200"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="2400" b="1"/><a:t>${title}</a:t></a:r></a:p></p:txBody></p:sp><p:pic><p:nvPicPr><p:cNvPr id="3" name="Graph"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill>${blip}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr></p:pic></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
  };
  const slideRelsXml = (image: OfficeImage, i: number): string => {
    const imageRel =
      image.insert === "link"
        ? `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${escapeXml(linked[i]!)}" TargetMode="External"/>`
        : `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image${i + 1}.png"/>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${imageRel}<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>`;
  };
  const slideOverrides = images
    .map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`)
    .join("");
  const imageOverrides = images
    .map((image, i) =>
      image.insert === "link" ? "" : `<Override PartName="/ppt/media/image${i + 1}.png" ContentType="image/png"/>`,
    )
    .join("");
  const embeddedDefaults = embeddedExts
    .map((ext) => `<Default Extension="${escapeXml(ext)}" ContentType="${embeddedContentType(`x.${ext}`)}"/>`)
    .join("");
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${embeddedDefaults}<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slideOverrides}${imageOverrides}</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
  );
  const sldIdLst = images.map((_, i) => `<p:sldId id="${256 + i}" r:id="${slideRIds[i]}"/>`).join("");
  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${sldIdLst}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
  );
  const slideRels = images
    .map((_, i) => `<Relationship Id="${slideRIds[i]}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`)
    .join("");
  const embeddedRels = embedded
    .map(
      (f, i) =>
        `<Relationship Id="${embeddedRIds[i]}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/package" Target="embeddings/${escapeXml(f.name)}"/>`,
    )
    .join("");
  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>${slideRels}${embeddedRels}</Relationships>`,
  );
  zip.file(
    "ppt/slideMasters/slideMaster1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="6858000"/><a:chOff x="0" y="0"/><a:chExt cx="12192000" cy="6858000"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="3200"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr algn="l"><a:defRPr sz="1800"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr algn="l"><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`,
  );
  zip.file(
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`,
  );
  zip.file(
    "ppt/slideLayouts/slideLayout1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="6858000"/><a:chOff x="0" y="0"/><a:chExt cx="12192000" cy="6858000"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
  );
  zip.file(
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`,
  );
  zip.file(
    "ppt/theme/theme1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F497D"/></a:dk2><a:lt2><a:srgbClr val="EEECE1"/></a:lt2><a:accent1><a:srgbClr val="4F81BD"/></a:accent1><a:accent2><a:srgbClr val="C0504D"/></a:accent2><a:accent3><a:srgbClr val="9BBB59"/></a:accent3><a:accent4><a:srgbClr val="8064A2"/></a:accent4><a:accent5><a:srgbClr val="4BACC6"/></a:accent5><a:accent6><a:srgbClr val="F79646"/></a:accent6><a:hlink><a:srgbClr val="0000FF"/></a:hlink><a:folHlink><a:srgbClr val="800080"/></a:folHlink></a:clrScheme><a:fontScheme name="Office"><a:majorFont><a:latin typeface="Calibri"/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`,
  );
  images.forEach((image, i) => {
    zip.file(`ppt/slides/slide${i + 1}.xml`, slideXml(image));
    zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`, slideRelsXml(image, i));
    if (image.insert !== "link") zip.file(`ppt/media/image${i + 1}.png`, image.png);
  });
  embedded.forEach((f) => zip.file(`ppt/embeddings/${f.name}`, f.bytes));
  return zip.generateAsync({ type: "uint8array" });
}

/** The graph/layout as a real Word document or PowerPoint deck. Keynote
 *  has no file builder — a .key is written by Keynote itself, from the
 *  script the shell builds (see above); calling this with "keynote" is a
 *  caller bug, and it says so. */
export function buildOfficeDocument(target: OfficeTarget, image: OfficeImage): Promise<Uint8Array> {
  return buildOfficeDocumentMulti(target, [image]);
}

/** Several graphs/figures as one Word document (one image per page) or
 *  one PowerPoint deck (one slide per image) — the Gallery's
 *  multi-select send (seq 217). The images keep their order; each
 *  keeps its own title, insert choice and embedded data. */
export function buildOfficeDocumentMulti(target: OfficeTarget, images: OfficeImage[]): Promise<Uint8Array> {
  if (target === "keynote")
    throw new Error("Send to Keynote builds the presentation in Keynote itself (macOS), not as a file — use handoffPngToKeynote.");
  return target === "word" ? buildWord(images) : buildPowerPoint(images);
}

// ── Send to Keynote (seq 217) ───────────────────────────────────────────
// Prism's mechanism, not a file format: AppleScript tells Keynote to make
// a presentation, add a slide with the title and the graph image, and save
// it as a .key. The script is pure text — the suite pins its shape — and
// the shell builds the same text itself from the values the page passes
// (src-tauri/src/main.rs, `build_keynote_script` + `send_to_keynote`)
// only on macOS, where osascript and Keynote exist. The page never hands
// the shell a script string (BUG-REPORT Round 2 Issue 1). Unverified on
// a real Mac in this lane: the Linux container cannot run Keynote, so the
// Mac proof batch owns the end-to-end check (script text, image
// placement, save).

/** Points per inch — Keynote sizes and positions are in points. */
const PT_PER_INCH = 72;

/** An image's size in points at its physical size (pixels / DPI × 72). */
export function keynoteSizePoints(widthPx: number, heightPx: number, dpi: number): { widthPt: number; heightPt: number } {
  // Finite as well as positive (sweep 138): Infinity passed `> 0` and
  // reached the AppleScript as a literal "Infinity" slide size, and an
  // infinite DPI silently sized the slide to 0 pt.
  if (!(widthPx > 0 && heightPx > 0) || !Number.isFinite(widthPx) || !Number.isFinite(heightPx)) throw new Error("Send to Keynote needs a positive image size.");
  if (!(dpi > 0) || !Number.isFinite(dpi)) throw new Error("Send to Keynote needs a positive DPI.");
  const size = { widthPt: (widthPx / dpi) * PT_PER_INCH, heightPt: (heightPx / dpi) * PT_PER_INCH };
  // Finite inputs can still overflow (1e308 px at 1e-308 dpi) or
  // underflow to 0 — the result is what reaches the script (sweep 136).
  if (!(size.widthPt > 0 && size.heightPt > 0) || !Number.isFinite(size.widthPt) || !Number.isFinite(size.heightPt))
    throw new Error("Send to Keynote needs a positive image size.");
  return size;
}

export interface KeynoteScriptInput {
  /** Absolute path of the PNG file Keynote should place (a temp file the caller wrote). */
  pngPath: string;
  /** Absolute path the .key presentation should be saved to. */
  outPath: string;
  /** The graph or figure title, shown above the image. */
  title: string;
  /** The image's physical size in points (see `keynoteSizePoints`). */
  widthPt: number;
  heightPt: number;
}

/** An AppleScript string literal: backslashes and quotes escaped, line
 *  breaks flattened — a literal line break inside "..." is a syntax
 *  error in AppleScript, and a title is one line on the slide anyway. */
function appleScriptString(text: string): string {
  return `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ")}"`;
}

/** A script number: integers bare, fractions to two decimals — never
 *  locale-formatted, never scientific. */
function appleScriptNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0$/, "");
}

/** The AppleScript that makes the Keynote presentation: a new document,
 *  its first slide carrying the title as a text item at the top and the
 *  PNG centred below it at its physical size (fitted inside the slide,
 *  never cropped), saved to `outPath`. The slide size is read from the
 *  document itself, so any theme — widescreen or 4:3 — lays out right.
 *  Keynote stays open on the new presentation, as Prism leaves it: the
 *  user continues there. This is the suite-pinned shape reference for
 *  the identical script the shell builds itself
 *  (`build_keynote_script` in src-tauri/src/main.rs) — the page never
 *  sends this text to the shell (BUG-REPORT Round 2 Issue 1). No font
 *  styling is set — Keynote's default text item — because the script
 *  dictionary's text styling was not verified against a real Keynote in
 *  this lane; the Mac proof batch may add it. */
export function buildKeynoteScript(input: KeynoteScriptInput): string {
  const { pngPath, outPath, title, widthPt, heightPt } = input;
  // Finite as well as positive: Infinity passed `> 0` and rendered as a
  // literal "Infinity" slide size in the script (sweep 136).
  if (!(widthPt > 0 && heightPt > 0) || !Number.isFinite(widthPt) || !Number.isFinite(heightPt))
    throw new Error("Send to Keynote needs a positive image size.");
  return [
    'tell application "Keynote"',
    "\tactivate",
    `\tset pngFile to POSIX file ${appleScriptString(pngPath)}`,
    `\tset outFile to POSIX file ${appleScriptString(outPath)}`,
    "\tset doc to make new document",
    "\tset slideW to width of doc",
    "\tset slideH to height of doc",
    "\tset mySlide to slide 1 of doc",
    `\tset imgW to ${appleScriptNumber(widthPt)}`,
    `\tset imgH to ${appleScriptNumber(heightPt)}`,
    "\tset maxW to slideW - 72",
    "\tset maxH to slideH - 108",
    "\tif imgW > maxW then",
    "\t\tset imgH to imgH * maxW / imgW",
    "\t\tset imgW to maxW",
    "\tend if",
    "\tif imgH > maxH then",
    "\t\tset imgW to imgW * maxH / imgH",
    "\t\tset imgH to maxH",
    "\tend if",
    "\ttell mySlide",
    `\t\tset titleBox to make new text item with properties {object text: ${appleScriptString(title)}}`,
    "\t\tset position of titleBox to {36, 18}",
    "\t\tset width of titleBox to slideW - 72",
    "\t\tset height of titleBox to 36",
    "\t\tset newImage to make new image with properties {file: pngFile}",
    "\t\tset position of newImage to {(slideW - imgW) / 2, 72 + (maxH - imgH) / 2}",
    "\t\tset width of newImage to imgW",
    "\t\tset height of newImage to imgH",
    "\tend tell",
    "\tsave doc in outFile",
    "end tell",
  ].join("\n");
}

/** The AppleScript for several graphs in one Keynote presentation (the
 *  Gallery's multi-select send, seq 217): one slide per image, each
 *  with its title and its PNG at its physical size, in order. The
 *  shape is the single-image script above with one block per image
 *  (`pngFile1`, `pngFile2`, …; slide 1 for the first, `make new slide`
 *  for the rest) — and the shell's `build_keynote_script_multi`
 *  (src-tauri/src/main.rs) builds the same text. Like the single
 *  script, the multi-slide form is unverified on a real Mac in this
 *  lane; the Mac proof batch owns the end-to-end check. */
export function buildKeynoteScriptMulti(images: Omit<KeynoteScriptInput, "outPath">[], outPath: string): string {
  if (images.length === 0) throw new Error("Send to Keynote needs at least one graph.");
  for (const image of images)
    if (!(image.widthPt > 0 && image.heightPt > 0) || !Number.isFinite(image.widthPt) || !Number.isFinite(image.heightPt))
      throw new Error("Send to Keynote needs a positive image size.");
  const lines: string[] = [
    'tell application "Keynote"',
    "\tactivate",
    `\tset outFile to POSIX file ${appleScriptString(outPath)}`,
    "\tset doc to make new document",
    "\tset slideW to width of doc",
    "\tset slideH to height of doc",
    "\tset maxW to slideW - 72",
    "\tset maxH to slideH - 108",
  ];
  images.forEach((image, i) => {
    const n = i + 1;
    lines.push(
      `\tset pngFile${n} to POSIX file ${appleScriptString(image.pngPath)}`,
      `\tset imgW to ${appleScriptNumber(image.widthPt)}`,
      `\tset imgH to ${appleScriptNumber(image.heightPt)}`,
      "\tif imgW > maxW then",
      "\t\tset imgH to imgH * maxW / imgW",
      "\t\tset imgW to maxW",
      "\tend if",
      "\tif imgH > maxH then",
      "\t\tset imgW to imgW * maxH / imgH",
      "\t\tset imgH to maxH",
      "\tend if",
      i === 0 ? "\tset mySlide to slide 1 of doc" : "\tset mySlide to make new slide",
      "\ttell mySlide",
      `\t\tset titleBox to make new text item with properties {object text: ${appleScriptString(image.title)}}`,
      "\t\tset position of titleBox to {36, 18}",
      "\t\tset width of titleBox to slideW - 72",
      "\t\tset height of titleBox to 36",
      `\t\tset newImage to make new image with properties {file: pngFile${n}}`,
      "\t\tset position of newImage to {(slideW - imgW) / 2, 72 + (maxH - imgH) / 2}",
      "\t\tset width of newImage to imgW",
      "\t\tset height of newImage to imgH",
      "\tend tell",
    );
  });
  lines.push("\tsave doc in outFile", "end tell");
  return lines.join("\n");
}

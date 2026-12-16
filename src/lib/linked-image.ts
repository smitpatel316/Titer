// Path-referenced figure images (seq 725): a figure panel may link an
// image file instead of embedding it — for the large blot/micrograph
// that would bloat the project. The stored path is relative to the
// project file's folder whenever it can be (the project and its images
// move together); an absolute path is the fallback and is flagged,
// because it names a place on one person's disk. Embedded stays the
// default for everything that fits the embed cap.
//
// Pure helpers only: resolving/deriving/rebasing paths, validating an
// image's contents, and decoding a baseline TIFF (the one common
// figure format a webview can't draw itself) to RGBA. Reading the file
// is the native shell's `read_image_bytes`.
import type { ProjectNode } from "../store/types";

export interface LinkedImageRef {
  path: string;
  relative?: boolean;
  width?: number;
  height?: number;
  /** True only when the user picked this (absolute) file in Titer's own
   *  Link/Locate dialog — their consent to read it. A project-supplied
   *  absolute ref never carries it, and the native read refuses those
   *  outside the project folder (the containment boundary). */
  approvedAbsolute?: boolean;
}

/** A path split into its root and the segments under it. The root is
 *  kept apart from the segments so it can ride into a resolved path
 *  exactly once: `/` (POSIX), `C:\` (a Windows drive), or
 *  `\\server\share\` (a UNC share — the share is part of the root, so
 *  `..` can never climb into another share). A relative path's root is
 *  "". `windows` marks the roots whose segment comparison folds case. */
interface ParsedPath {
  root: string;
  segments: string[];
  sep: string;
  absolute: boolean;
  windows: boolean;
}

/** Split into segments, dropping "" and ".", and folding ".." lexically
 *  against the segment before it (a leading ".." on a relative path is
 *  kept — it climbs whatever it later resolves against). Folding here
 *  means a destination spelled `/lab/stage/../copy.hlx` counts as `/lab`
 *  when links rebase to it, instead of the spurious extra folder level
 *  the raw spelling gave. Windows paths split on either separator; a
 *  POSIX path splits on "/" only — on POSIX a backslash is a literal
 *  filename character (`/lab/gel\x.png` is one file, not a folder), and
 *  splitting it would link a different file (Low #50). */
const segments = (path: string, windows = true): string[] => {
  const out: string[] = [];
  for (const seg of path.split(windows ? /[\\/]+/ : /\/+/)) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (out.length && out[out.length - 1] !== "..") out.pop();
      else out.push("..");
    } else out.push(seg);
  }
  return out;
};

/** An absolute path's segments with any leading ".." (which survived the
 *  relative fold) clamped at the root: `/../a.png` is `/a.png`. */
const rootedSegments = (path: string, windows = true): string[] => {
  const segs = segments(path, windows);
  let i = 0;
  while (i < segs.length && segs[i] === "..") i++;
  return segs.slice(i);
};

function parsePath(path: string): ParsedPath {
  const sep = path.includes("\\") && !path.includes("/") ? "\\" : "/";
  // UNC: \\server\share\… (always), or //server/share/… with a segment
  // under the share (a bare //lab/a.hlx is a POSIX path, not a share).
  const unc = /^(\\\\|\/\/)([^\\/]+)[\\/]+([^\\/]+)(?:[\\/]+(.*))?$/.exec(path);
  if (unc && (unc[1] === "\\\\" || unc[4] !== undefined)) {
    const root = `${unc[1]}${unc[2]}${sep}${unc[3]}${sep}`;
    return { root, segments: rootedSegments(unc[4] ?? ""), sep, absolute: true, windows: true };
  }
  const drive = /^([A-Za-z]:)([\\/]+)(.*)$/.exec(path);
  if (drive)
    return {
      root: `${drive[1]}${drive[2].includes("\\") ? "\\" : "/"}`,
      segments: rootedSegments(drive[3]),
      sep,
      absolute: true,
      windows: true,
    };
  // Drive-relative (C:work\a.hlx): the root is the drive, the rest
  // resolves under it. A bare UNC server names its root alone.
  const driveRelative = /^([A-Za-z]:)(.*)$/.exec(path);
  if (driveRelative)
    return { root: driveRelative[1], segments: segments(driveRelative[2]), sep, absolute: true, windows: true };
  if (path.startsWith("\\\\"))
    return { root: path.endsWith("\\") ? path : `${path}\\`, segments: [], sep, absolute: true, windows: true };
  if (path.startsWith("/")) return { root: "/", segments: rootedSegments(path, false), sep: "/", absolute: true, windows: false };
  return { root: "", segments: segments(path), sep, absolute: false, windows: false };
}

const isAbsolute = (path: string): boolean => parsePath(path).absolute;

/** Whether `path` is absolute under the same root rules the linked-image
 *  algebra uses (POSIX `/`, a Windows drive, a UNC share). */
export const isAbsolutePath = (path: string): boolean => parsePath(path).absolute;

/** The path with its spelling folded: "." dropped, ".." resolved
 *  lexically against the segment before it (clamped at the root of an
 *  absolute path, kept leading on a relative one). A save target spelled
 *  `/lab/stage/../copy.hlx` normalizes to `/lab/copy.hlx`, so the folder
 *  links rebase against and the live project path are the folder the
 *  writer actually uses. */
export function normalizePath(path: string): string {
  const parsed = parsePath(path);
  if (!parsed.segments.length) return parsed.root || ".";
  return parsed.root + parsed.segments.join(parsed.sep);
}

/** Roots compared for "same place": Windows roots fold case. */
const rootKey = (parsed: ParsedPath): string => (parsed.windows ? parsed.root.toLowerCase() : parsed.root);

const segmentEqual = (a: string, b: string, windows: boolean): boolean =>
  windows ? a.toLowerCase() === b.toLowerCase() : a === b;

/** A path's last segment. A POSIX-absolute path basenames on "/" alone
 *  (a backslash there is filename text, Low #50); other spellings keep
 *  the either-separator rule. */
export const pathBasename = (path: string): string =>
  path.startsWith("/") && !path.startsWith("//")
    ? path.slice(path.lastIndexOf("/") + 1)
    : path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);

/**
 * The file a linked image names: an absolute path as stored, a relative
 * one against the project file's folder. Null when the path is relative
 * and the project has never been saved (nothing to resolve against) —
 * the panel shows its missing placeholder until the project is saved
 * or the image is located again. `..` stops at the root: a relative
 * link can never climb past `/`, its drive, or its UNC share.
 */
export function resolveLinkedPath(projectPath: string | null | undefined, image: LinkedImageRef): string | null {
  if (isAbsolute(image.path)) return image.path;
  if (!projectPath) return null;
  const project = parsePath(projectPath);
  const parts = project.segments.slice(0, -1);
  // The ref's segments split by the project's own path kind (Low #50):
  // a POSIX project's relative ref keeps a literal backslash in a name.
  for (const seg of segments(image.path, project.windows)) {
    if (seg === "..") {
      if (parts.length && parts[parts.length - 1] !== "..") parts.pop();
      else if (!project.absolute) parts.push("..");
      // At an absolute root, `..` stays at the root.
    } else parts.push(seg);
  }
  if (!parts.length) return project.root || ".";
  return project.root + parts.join(project.sep);
}

/**
 * How to store `imagePath` in a project at `projectPath`: relative when
 * both are absolute on the same root (the common case — images beside
 * the project), else absolute. `absolute: true` in the result is the
 * caller's cue to warn: the stored path names this disk.
 */
export function linkedRefFor(
  projectPath: string | null | undefined,
  imagePath: string,
): { ref: LinkedImageRef; absolute: boolean } {
  if (!projectPath || !isAbsolute(projectPath) || !isAbsolute(imagePath))
    return { ref: { path: imagePath }, absolute: isAbsolute(imagePath) };
  const project = parsePath(projectPath);
  const target = parsePath(imagePath);
  if (rootKey(project) !== rootKey(target)) return { ref: { path: imagePath }, absolute: true };
  const folder = project.segments.slice(0, -1);
  let common = 0;
  while (
    common < folder.length &&
    common < target.segments.length - 1 &&
    segmentEqual(folder[common], target.segments[common], project.windows)
  )
    common++;
  const rel = [
    ...Array.from({ length: folder.length - common }, () => ".."),
    ...target.segments.slice(common),
  ];
  return { ref: { path: rel.join(project.sep), relative: true }, absolute: false };
}

/**
 * A linked ref carried across a project move (Save As, Move To): the
 * ref is rebased against the destination folder so it keeps naming
 * the same file. An absolute ref never moves; a relative ref in the
 * same folder (a rename) is returned byte-identical; a relative ref
 * with no saved origin (first save) is left to resolve beside the
 * newly saved project. A move across roots (another drive or share)
 * stores the absolute target — the file it names does not change.
 */
export function rebaseLinkedRef(
  oldProjectPath: string | null | undefined,
  newProjectPath: string | null | undefined,
  ref: LinkedImageRef,
): LinkedImageRef {
  if (isAbsolute(ref.path) || !oldProjectPath || !newProjectPath) return ref;
  const from = parsePath(oldProjectPath);
  const to = parsePath(newProjectPath);
  if (!from.absolute || !to.absolute) return ref;
  const fromFolder = from.segments.slice(0, -1);
  const toFolder = to.segments.slice(0, -1);
  if (
    rootKey(from) === rootKey(to) &&
    fromFolder.length === toFolder.length &&
    fromFolder.every((seg, i) => segmentEqual(seg, toFolder[i], from.windows))
  )
    return ref;
  const target = resolveLinkedPath(oldProjectPath, ref);
  if (!target) return ref;
  const { ref: rebased } = linkedRefFor(newProjectPath, target);
  if (rebased.path === ref.path && Boolean(rebased.relative) === Boolean(ref.relative)) return ref;
  const next: LinkedImageRef = { ...ref, path: rebased.path };
  if (rebased.relative) next.relative = true;
  else delete next.relative;
  return next;
}

/** Every figure panel's linked ref in `nodes`, rebased for a project
 *  move. Returns `nodes` itself when nothing changes (a same-folder
 *  rename, no linked panels), so callers can tell a real rebase from
 *  a no-op — the store marks a rebasing move unsaved, a rename not. */
export function rebaseLinkedImageNodes(
  nodes: Record<string, ProjectNode>,
  oldProjectPath: string | null | undefined,
  newProjectPath: string | null | undefined,
): Record<string, ProjectNode> {
  if (!oldProjectPath || !newProjectPath) return nodes;
  let next: Record<string, ProjectNode> | null = null;
  for (const [id, node] of Object.entries(nodes)) {
    if (!node.panels?.some((p) => p.image)) continue;
    let panels: typeof node.panels | null = null;
    node.panels.forEach((panel, i) => {
      if (!panel.image) return;
      const image = rebaseLinkedRef(oldProjectPath, newProjectPath, panel.image);
      if (image === panel.image) return;
      panels ??= [...node.panels!];
      panels[i] = { ...panel, image };
    });
    if (panels) {
      next ??= { ...nodes };
      next[id] = { ...node, panels };
    }
  }
  return next ?? nodes;
}

/** Whether the bytes carry a TIFF header (either byte order), whatever
 *  the file is named — the loader decodes by contents, not extension. */
export const isTiffBytes = (bytes: Uint8Array): boolean =>
  bytes.length >= 4 &&
  ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 42 && bytes[3] === 0) ||
    (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0 && bytes[3] === 42));

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

const crc32 = (bytes: Uint8Array, from: number, to: number): number => {
  let c = 0xffffffff;
  for (let i = from; i < to; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** Whether `text` scans as one balanced XML document rooted at <svg>:
 *  tags nest and close in order, comments/CDATA/PIs terminate, quotes
 *  close, and nothing but whitespace sits outside the root. Linear scan;
 *  attribute grammar beyond quote/tag termination is not judged. */
const isWellFormedSvg = (text: string): boolean => {
  const stack: string[] = [];
  let rootSeen = false;
  let rootClosed = false;
  let i = 0;
  const nameRe = /[A-Za-z_][^\s/>]*/y;
  const nameAt = (at: number): string | null => {
    nameRe.lastIndex = at;
    const m = nameRe.exec(text);
    return m ? m[0] : null;
  };
  while (i < text.length) {
    const lt = text.indexOf("<", i);
    const chunk = lt < 0 ? text.slice(i) : text.slice(i, lt);
    if (/\S/.test(chunk) && (!rootSeen || rootClosed)) return false;
    if (lt < 0) break;
    if (text.startsWith("<!--", lt)) {
      const end = text.indexOf("-->", lt + 4);
      if (end < 0) return false;
      i = end + 3;
      continue;
    }
    if (text.startsWith("<![CDATA[", lt)) {
      if (!stack.length) return false;
      const end = text.indexOf("]]>", lt + 9);
      if (end < 0) return false;
      i = end + 3;
      continue;
    }
    if (text.startsWith("<?", lt)) {
      const end = text.indexOf("?>", lt + 2);
      if (end < 0) return false;
      i = end + 2;
      continue;
    }
    if (text.startsWith("<!", lt)) {
      if (rootSeen) return false;
      let depth = 0;
      let quote = "";
      let j = lt + 2;
      let closed = false;
      while (j < text.length) {
        const ch = text[j];
        if (quote) {
          if (ch === quote) quote = "";
        } else if (ch === '"' || ch === "'") quote = ch;
        else if (ch === "[") depth++;
        else if (ch === "]") depth--;
        else if (ch === ">" && depth <= 0) {
          closed = true;
          break;
        }
        j++;
      }
      if (!closed) return false;
      i = j + 1;
      continue;
    }
    if (text.startsWith("</", lt)) {
      const name = nameAt(lt + 2);
      if (!name) return false;
      let j = lt + 2 + name.length;
      while (j < text.length && /\s/.test(text[j])) j++;
      if (text[j] !== ">") return false;
      if (stack.pop() !== name) return false;
      if (!stack.length) rootClosed = true;
      i = j + 1;
      continue;
    }
    const name = nameAt(lt + 1);
    if (!name) return false;
    let j = lt + 1 + name.length;
    let quote = "";
    let selfClose = false;
    let closed = false;
    while (j < text.length) {
      const ch = text[j];
      if (quote) {
        if (ch === quote) quote = "";
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === "<") return false;
      else if (ch === "/" && text[j + 1] === ">") {
        selfClose = true;
        closed = true;
        j += 2;
        break;
      } else if (ch === ">") {
        closed = true;
        j++;
        break;
      }
      j++;
    }
    if (!closed) return false;
    if (!stack.length) {
      if (rootSeen || name !== "svg") return false;
      rootSeen = true;
      if (selfClose) rootClosed = true;
      else stack.push(name);
    } else if (!selfClose) stack.push(name);
    i = j;
  }
  return rootSeen && rootClosed && !stack.length;
};

/**
 * The mime of a linked image's CONTENTS, validated structurally — the
 * extension is never trusted. A file that is not a readable picture
 * (text renamed `.png`, a truncated download, HTML renamed `.svg`)
 * throws a sentence naming it, so display shows the placeholder's
 * reason and every export fails loudly instead of embedding a blank
 * cell. The caller additionally proves raster contents decode in the
 * webview before embedding them (linked-panel-image.ts).
 */
export function linkedImageMimeForBytes(name: string, bytes: Uint8Array): string {
  const fail = (): never => {
    throw new Error(
      `“${name}” isn't a readable image — the file is damaged or isn't the picture its name claims. Locate the image again, or replace the file.`,
    );
  };
  const u32be = (at: number) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
  const u32le = (at: number) => (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0;
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

  // PNG: signature, then CRC-checked chunks — IHDR first with a real
  // size, at least one IDAT, and a complete IEND.
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) {
    let at = 8;
    let sawData = false;
    let first = true;
    for (;;) {
      if (at + 12 > bytes.length) fail();
      const length = u32be(at);
      const type = ascii(at + 4, at + 8);
      if (!/^[A-Za-z]{4}$/.test(type) || at + 12 + length > bytes.length) fail();
      // A critical chunk's CRC must match; an ancillary chunk's bad
      // CRC is tolerated, as browsers tolerate it.
      if (type[0] === type[0].toUpperCase() && crc32(bytes, at + 4, at + 8 + length) !== u32be(at + 8 + length))
        fail();
      if (first && (type !== "IHDR" || length !== 13 || !u32be(at + 8) || !u32be(at + 12))) fail();
      first = false;
      if (type === "IDAT") sawData = true;
      at += 12 + length;
      if (type === "IEND") {
        if (!sawData || length !== 0) fail();
        return "image/png";
      }
    }
  }
  // JPEG: SOI, well-formed segments with a frame header, then scan
  // data ending at EOI (stuffed FF00 and restart markers ride along).
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let at = 2;
    let sawFrame = false;
    for (;;) {
      if (at + 2 > bytes.length || bytes[at] !== 0xff) fail();
      let marker = bytes[at + 1];
      while (marker === 0xff) {
        at++;
        if (at + 2 > bytes.length) fail();
        marker = bytes[at + 1];
      }
      if (marker === 0xd9 || marker === 0x00) fail();
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        at += 2;
        continue;
      }
      if (at + 4 > bytes.length) fail();
      const length = (bytes[at + 2] << 8) | bytes[at + 3];
      if (length < 2 || at + 2 + length > bytes.length) fail();
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        if (length < 7 || !((bytes[at + 5] << 8) | bytes[at + 6]) || !((bytes[at + 7] << 8) | bytes[at + 8])) fail();
        sawFrame = true;
      }
      at += 2 + length;
      if (marker === 0xda) {
        if (!sawFrame) fail();
        // Scan data: stuffed FF00 and restart markers ride along; any
        // other marker ends the scan — EOI finishes the picture, a
        // further segment (a progressive JPEG's next scan) resumes
        // the segment walk above.
        let resumed = false;
        for (let i = at; i + 1 < bytes.length; i++) {
          if (bytes[i] !== 0xff) continue;
          const next = bytes[i + 1];
          if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) i++;
          else if (next === 0xd9) return "image/jpeg";
          else if (next !== 0xff) {
            at = i;
            resumed = true;
            break;
          }
        }
        if (!resumed) fail();
      }
    }
  }
  // GIF: header, a real logical size, and the trailer byte.
  if (bytes.length >= 14 && (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a")) {
    const width = bytes[6] | (bytes[7] << 8);
    const height = bytes[8] | (bytes[9] << 8);
    let end = bytes.length;
    while (end > 0 && (bytes[end - 1] === 0x0a || bytes[end - 1] === 0x0d || bytes[end - 1] === 0x20)) end--;
    if (!width || !height || bytes[end - 1] !== 0x3b) fail();
    return "image/gif";
  }
  // WebP: a RIFF container whose declared size fits the file, holding
  // a VP8/VP8L/VP8X chunk that fits too.
  if (bytes.length >= 21 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
    const riffEnd = 8 + u32le(4);
    const chunk = ascii(12, 16);
    if (riffEnd > bytes.length + 1 || !["VP8 ", "VP8L", "VP8X"].includes(chunk)) fail();
    if (20 + u32le(16) > bytes.length + 1) fail();
    return "image/webp";
  }
  // BMP: the BM magic, a declared size that fits, a DIB header with a
  // real size, and pixel data inside the file.
  if (bytes.length >= 26 && ascii(0, 2) === "BM") {
    const declared = u32le(2);
    const dataAt = u32le(10);
    const dib = u32le(14);
    if ((declared && declared > bytes.length) || dataAt >= bytes.length || dib < 12 || 14 + dib > bytes.length) fail();
    const width = dib >= 40 ? u32le(18) | 0 : bytes[18] | (bytes[19] << 8);
    const height = dib >= 40 ? u32le(22) | 0 : bytes[20] | (bytes[21] << 8);
    if (!width || !height) fail();
    return "image/bmp";
  }
  // SVG: XML text whose root element is <svg> (an HTML page renamed
  // .svg, or a script-only fragment, is not a picture). Marker checks
  // alone pass mismatched markup (`<svg><rect></svg>`), which the loader
  // then embeds unreadable — the whole document must scan as balanced
  // XML with an <svg> root (Low #51). No intrinsic-size requirement.
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(0, 1_000_000));
  const head = text.replace(/^\uFEFF/, "").trimStart();
  if (
    (head.startsWith("<svg") || head.startsWith("<?xml") || /^<!DOCTYPE\s+svg/i.test(head)) &&
    /<svg[\s>]/.test(head) &&
    !/<html[\s>]/i.test(head)
  ) {
    const whole = bytes.length <= 1_000_000 ? text : new TextDecoder().decode(bytes);
    if (isWellFormedSvg(whole)) return "image/svg+xml";
  }
  return fail();
}

export interface DecodedImage {
  width: number;
  height: number;
  /** RGBA, row-major, 8 bits a channel. */
  rgba: Uint8ClampedArray;
}

/** TIFF metadata bounds (seq 725 fix): a crafted directory must not
 *  expand unboundedly in the webview. Only the tags the decoder reads
 *  are expanded at all; entries, each array tag, and the aggregate of
 *  expanded values are all capped, and dimensions are checked before
 *  any array tag is read. The caps sit far above real files: a palette
 *  is at most 3×65536 values, and half a million strips is a strip per
 *  row of a half-million-row image. */
const MAX_TIFF_ENTRIES = 1024;
const MAX_TIFF_METADATA_VALUES = 1_048_576;
const MAX_TIFF_STRIPS = 524_288;
const TIFF_TAGS_READ = new Set([256, 257, 258, 259, 262, 273, 277, 278, 279, 284, 320]);

/**
 * A baseline TIFF decoded to RGBA: uncompressed or PackBits, gray /
 * RGB / palette, 8 or 16 bits a sample, chunky or planar, either byte
 * order, white- or black-is-zero. Anything else (LZW/JPEG compression,
 * CMYK, 1-bit scans…) is a named error, not a blank panel — the caller
 * shows it in the placeholder. Only the first page is read.
 */
export function decodeTiff(bytes: Uint8Array): DecodedImage {
  const fail = (why: string): never => {
    throw new Error(`This TIFF can't be shown: ${why}.`);
  };
  if (bytes.length < 8) fail("the file is too short");
  const order = String.fromCharCode(bytes[0], bytes[1]);
  if (order !== "II" && order !== "MM") fail("it isn't a TIFF");
  const le = order === "II";
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number) => view.getUint16(at, le);
  const u32 = (at: number) => view.getUint32(at, le);
  if (u16(2) !== 42) fail("it isn't a TIFF (BigTIFF isn't supported)");
  const ifd = u32(4);
  if (ifd + 2 > bytes.length) fail("its directory is missing");
  const count = u16(ifd);
  if (count > MAX_TIFF_ENTRIES) fail(`its metadata has too many entries (${count})`);
  if (ifd + 2 + count * 12 > bytes.length) fail("its metadata is truncated");

  // First pass: descriptors for the tags read, nothing expanded. A
  // repeated tag is malformed metadata — refused, never re-expanded.
  const typeSize: Record<number, number> = { 1: 1, 3: 2, 4: 4 };
  interface TagValue {
    type: number;
    count: number;
    from: number;
  }
  const descriptors = new Map<number, TagValue>();
  for (let i = 0; i < count; i++) {
    const at = ifd + 2 + i * 12;
    const tag = u16(at);
    if (!TIFF_TAGS_READ.has(tag)) continue;
    if (descriptors.has(tag)) fail(`its metadata repeats tag ${tag}`);
    const type = u16(at + 2);
    if (!(type in typeSize)) fail(`its metadata tag ${tag} has an unsupported type`);
    const n = u32(at + 4);
    const size = typeSize[type] * n;
    const from = size <= 4 ? at + 8 : u32(at + 8);
    if (from + size > bytes.length) fail("its metadata is truncated");
    descriptors.set(tag, { type, count: n, from });
  }
  let expanded = 0;
  const readValues = (tag: number, cap: number): number[] => {
    const d = descriptors.get(tag)!;
    if (d.count > cap || expanded + d.count > MAX_TIFF_METADATA_VALUES)
      fail(`its metadata tag ${tag} claims ${d.count} values, past the limit`);
    expanded += d.count;
    const values: number[] = [];
    for (let k = 0; k < d.count; k++) {
      const p = d.from + k * typeSize[d.type];
      values.push(d.type === 3 ? u16(p) : d.type === 4 ? u32(p) : bytes[p]);
    }
    return values;
  };
  const scalar = (tag: number, fallback: number): number => {
    const d = descriptors.get(tag);
    if (!d) return fallback;
    if (d.count !== 1) fail(`its metadata tag ${tag} claims ${d.count} values, expected one`);
    return readValues(tag, 1)[0];
  };

  // Scalars and the dimension guard first — no array tag expands for
  // an image that will be refused for its size.
  const width = scalar(256, 0);
  const height = scalar(257, 0);
  if (!width || !height) fail("it has no size");
  if (width * height > 80_000_000) fail("it is over 80 megapixels");
  const compression = scalar(259, 1);
  if (compression !== 1 && compression !== 32773)
    fail(`its compression (${compression === 5 ? "LZW" : compression}) isn't supported — re-save it uncompressed or PackBits`);
  const photometric = scalar(262, 1);
  const samples = scalar(277, 1);
  const planar = scalar(284, 1);
  if (![0, 1, 2, 3].includes(photometric)) fail("its color model isn't supported");
  if (planar !== 1 && planar !== 2) fail("its sample layout isn't supported");
  // The sample count sizes the decode buffer, so it is bounded by the
  // color model before anything allocates: gray (+alpha), RGB
  // (+alpha), or one palette index.
  const maxSamples = photometric === 2 ? 4 : photometric === 3 ? 1 : 2;
  if (samples < 1 || samples > maxSamples || (photometric === 2 && samples < 3))
    fail(`its ${samples} samples per pixel aren't supported`);
  const bits = descriptors.has(258) ? readValues(258, samples) : [1];
  if (!bits.length || ![8, 16].includes(bits[0]) || bits.some((b) => b !== bits[0]))
    fail(`its ${bits[0]}-bit samples aren't supported`);
  let palette: number[] | undefined;
  if (photometric === 3) {
    if (!descriptors.has(320)) fail("its palette is missing");
    palette = readValues(320, 3 * 65536);
    if (palette.length < 3 * (1 << bits[0])) fail("its palette is incomplete");
  }
  const rowsPerStripRaw = scalar(278, height);
  if (!descriptors.has(273)) fail("it has no image data");
  const stripOffsets = readValues(273, MAX_TIFF_STRIPS);
  const stripCounts = descriptors.has(279) ? readValues(279, MAX_TIFF_STRIPS) : [];
  if (stripCounts.length && stripCounts.length !== stripOffsets.length)
    fail("its metadata strip counts don't match its strip offsets");
  if (!rowsPerStripRaw) fail("its metadata rows-per-strip is zero");
  const rowsPerStrip = Math.min(rowsPerStripRaw, height);
  const stripsPerPlane = Math.ceil(height / rowsPerStrip);
  const expectedStrips = stripsPerPlane * (planar === 2 ? samples : 1);
  if (stripOffsets.length < expectedStrips) fail("its image data is truncated (strips are missing)");

  // Gather the strips' samples, de-planarized to chunky rows. A strip
  // that runs past the file, or decodes short, is truncated data — a
  // named error, never invented black pixels.
  const bytesPerSample = bits[0] / 8;
  const raw = new Uint8Array(width * height * samples * bytesPerSample);
  for (let s = 0; s < expectedStrips; s++) {
    const plane = planar === 2 ? Math.floor(s / stripsPerPlane) : 0;
    const strip = planar === 2 ? s % stripsPerPlane : s;
    const rows = Math.min(rowsPerStrip, height - strip * rowsPerStrip);
    const want = width * rows * (planar === 2 ? 1 : samples) * bytesPerSample;
    const offset = stripOffsets[s];
    const available = stripCounts[s] ?? want;
    if (offset > bytes.length || available > bytes.length - offset)
      fail("its image data is truncated");
    let data: Uint8Array;
    if (compression === 32773) {
      data = unpackBits(bytes.subarray(offset, offset + available), want);
    } else {
      if (available < want) fail("its image data is truncated");
      data = bytes.subarray(offset, offset + want);
    }
    if (planar === 1) {
      raw.set(data, strip * rowsPerStrip * width * samples * bytesPerSample);
    } else {
      for (let i = 0; i < width * rows; i++) {
        const from = i * bytesPerSample;
        const to = ((strip * rowsPerStrip + Math.floor(i / width)) * width + (i % width)) * samples * bytesPerSample
          + plane * bytesPerSample;
        raw.set(data.subarray(from, from + bytesPerSample), to);
      }
    }
  }

  const rawSample = (index: number): number =>
    bits[0] === 16 ? (le ? raw[index * 2] | (raw[index * 2 + 1] << 8) : (raw[index * 2] << 8) | raw[index * 2 + 1]) : raw[index];
  const sample = (index: number): number => (bits[0] === 16 ? rawSample(index) >> 8 : raw[index]);
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let px = 0; px < width * height; px++) {
    const at = px * samples;
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 255;
    if (photometric === 3) {
      // The palette index is the full sample: sample() keeps only the
      // high byte, which would read entry 256 for index 0x0101.
      const idx = rawSample(at);
      const entries = (palette!.length / 3) | 0;
      const pick = (channel: number) => (palette![channel * entries + Math.min(idx, entries - 1)] ?? 0) >> 8;
      r = pick(0);
      g = pick(1);
      b = pick(2);
    } else if (photometric === 2) {
      r = sample(at);
      g = sample(at + 1);
      b = sample(at + 2);
      if (samples > 3) a = sample(at + 3);
    } else {
      const gray = sample(at);
      const v = photometric === 0 ? 255 - gray : gray;
      r = v;
      g = v;
      b = v;
      if (samples > 1) a = sample(at + 1);
    }
    rgba.set([r, g, b, a], px * 4);
  }
  return { width, height, rgba };
}

/** PackBits: a header byte n copies the next n+1 literals (0–127),
 *  repeats the next byte 257−n times (129–255), or skips (128). A
 *  stream that ends before `want` bytes is truncated data. */
function unpackBits(data: Uint8Array, want: number): Uint8Array {
  const out = new Uint8Array(want);
  let from = 0;
  let to = 0;
  while (from < data.length && to < want) {
    const head = data[from++];
    if (head < 128) {
      const n = Math.min(head + 1, want - to);
      if (from + n > data.length) break;
      out.set(data.subarray(from, from + n), to);
      from += head + 1;
      to += n;
    } else if (head > 128) {
      if (from >= data.length) break;
      const n = Math.min(257 - head, want - to);
      out.fill(data[from++] ?? 0, to, to + n);
      to += n;
    }
  }
  if (to < want) throw new Error("This TIFF can't be shown: its image data is truncated.");
  return out;
}

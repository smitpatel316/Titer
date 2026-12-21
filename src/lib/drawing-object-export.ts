// Drawing objects in exported images (seq 418): the text/shape/picture
// objects on a graph or figure sheet (seq 238) are a DOM layer over the
// sheet, and the exporters render the Plotly figure / the figure
// composition — never that layer — so objects used to vanish silently
// from every exported file while print kept them. This module is the
// one place that turns the objects into export content, in the sheet's
// own px (a graph sheet's px are its graph size; a figure sheet's are
// points, inches × 72 — see the views):
//
// - A graph's objects merge into the export layout as Plotly paper
//   shapes/annotations/images (`withDrawingObjects`), so every format
//   derived from that figure carries them: PNG/JPEG/SVG directly,
//   TIFF/BMP from the PNG, PDF/EPS from the SVG (a picture makes the
//   vector converters refuse — PDF falls back to raster, EPS surfaces
//   the error — never a silent drop), and the clipboard, Office, MCP,
//   script and Export All paths that reuse those renders. Grayscale
//   walks the merged layout's colours like the graph's own
//   (`recolorFigure`); a picture's pixels stay as they are, as an image
//   panel's do.
// - A figure's objects draw on the raster canvas (`drawDrawingObjects`)
//   and into the composed SVG (`drawingObjectsSvg`), over the panels,
//   where the DOM layer sits.
//
// Stacking: array order is kept within each kind. On a graph, Plotly
// layers images under shapes under annotations, so interleaving across
// kinds is not preserved there; on a figure the order is exact.
import { DEFAULT_GRAPH_OPTIONS, type DrawingObject, type ProjectNode } from "../store/types";
import { normalizeRotationDeg, objectCenter, rotatePoint, rotatedCorners } from "./layout-objects";
import { defaultFontFamily, loadDefaultFont } from "./preferences";
import { grayString, parseColor } from "./vector-export";

type Size = { width: number; height: number };

/** A sheet's drawing objects with the sheet size their px are measured
 *  against — what an exporter needs to place them. */
export interface DrawingObjectsExport {
  objects: DrawingObject[];
  sheet: Size;
}

/** A graph node's objects for export: its sheet is the graph's own size
 *  (the sheet the view draws, `options.width` × `options.height`). */
export function graphDrawingObjectsExport(node: ProjectNode): DrawingObjectsExport {
  return {
    objects: node.drawingObjects ?? [],
    sheet: {
      width: node.graphOptions?.width ?? DEFAULT_GRAPH_OPTIONS.width,
      height: node.graphOptions?.height ?? DEFAULT_GRAPH_OPTIONS.height,
    },
  };
}

const ink = (o: DrawingObject) => o.color ?? "#000000";
const stroke = (o: DrawingObject) => o.strokeWidth ?? 1.5;
const fontSize = (o: DrawingObject) => o.fontSize ?? 14;
const fill = (o: DrawingObject) => (o.fill && o.fill !== "none" ? o.fill : "rgba(0,0,0,0)");

/** A line/arrow's ends in sheet px, as the DOM layer draws them: inset
 *  2 px from the box, rising (bottom-left to top-right) unless flipped.
 *  A rotated object's ends rotate with it (seq 417), so every renderer
 *  that draws from these ends agrees with the sheet. */
function lineEnds(o: DrawingObject): { tail: { x: number; y: number }; head: { x: number; y: number } } {
  const tail = { x: o.x + 2, y: o.y + (o.flip ? 2 : o.height - 2) };
  const head = { x: o.x + o.width - 2, y: o.y + (o.flip ? o.height - 2 : 2) };
  const deg = normalizeRotationDeg(o.rotation);
  if (!deg) return { tail, head };
  const c = objectCenter(o);
  return { tail: rotatePoint(tail, c, deg), head: rotatePoint(head, c, deg) };
}

/** A paper-fraction SVG path through sheet-px points (a rotated rect's
 *  corners, a rotated ellipse's rim): Plotly has no rotated rect/circle
 *  shape, so the path is the exact outline the sheet draws. */
function paperPath(points: { x: number; y: number }[], px: (x: number) => number, py: (y: number) => number): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"}${px(p.x)},${py(p.y)}`).join("") + "Z";
}

/** A rotated ellipse's rim: 64 points on the ellipse, turned with it. */
function ellipseRim(o: DrawingObject): { x: number; y: number }[] {
  const c = objectCenter(o);
  const deg = normalizeRotationDeg(o.rotation);
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const p = { x: c.x + Math.cos(a) * (o.width / 2), y: c.y + Math.sin(a) * (o.height / 2) };
    points.push(deg ? rotatePoint(p, c, deg) : p);
  }
  return points;
}

/** The export layout with the sheet's drawing objects merged in, drawn
 *  at `draw` px: positions as paper fractions (so they hold at any
 *  export size/resolution), font and stroke px scaled by the draw
 *  size against the sheet. No objects: the layout itself, untouched. */
export function withDrawingObjects<T extends object>(
  layout: T,
  objects: DrawingObjectsExport | undefined,
  draw: Size,
): T {
  if (!objects?.objects.length) return layout;
  const { sheet } = objects;
  const scale = draw.width / sheet.width;
  const px = (x: number) => x / sheet.width;
  const py = (y: number) => 1 - y / sheet.height;
  const shapes: unknown[] = [];
  const annotations: unknown[] = [];
  const images: unknown[] = [];
  for (const o of objects.objects) {
    const name = `drawing-object:${o.id}`;
    switch (o.kind) {
      case "text":
        if (!o.text) break;
        annotations.push({
          name,
          xref: "paper",
          yref: "paper",
          x: px(o.x),
          y: py(o.y),
          xanchor: "left",
          yanchor: "top",
          align: o.textAlign ?? "left", // seq 960
          // The box the DOM layer wraps in, at the draw size.
          width: o.width * scale,
          showarrow: false,
          // Plotly reads annotation text as HTML: escape the literal
          // text (a "p < 0.05" must not become a tag), then break lines.
          text: o.text
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/\n/g, "<br>"),
          font: {
            family: defaultFontFamily(loadDefaultFont()),
            size: fontSize(o) * scale,
            color: ink(o),
          },
          // Plotly applies textangle directly as an SVG rotate (clockwise
          // on screen, y down — verified against the bundled 4.1.2), the
          // sheet's own CSS rotation direction, so the angle passes through
          // unchanged. Rotated text anchors at the box centre, the pivot
          // the sheet rotates about; unrotated placement is untouched.
          // The sheet's text stands at its box's top-left, so the
          // annotation box takes the sheet box's height with the text
          // at its top (sweep 132 L7): without a height, Plotly centred
          // the text's own height on the centre, displacing a short
          // label in a tall box from where the sheet puts it.
          ...(() => {
            const deg = normalizeRotationDeg(o.rotation);
            return deg
              ? {
                  x: px(o.x + o.width / 2),
                  y: py(o.y + o.height / 2),
                  xanchor: "center",
                  yanchor: "middle",
                  height: o.height * scale,
                  valign: "top",
                  textangle: deg,
                }
              : {};
          })(),
        });
        break;
      case "rect":
      case "ellipse":
        if (normalizeRotationDeg(o.rotation)) {
          // No rotated rect/circle shape exists: the outline as a path
          // (exact corners; the ellipse's rim to 64 points).
          shapes.push({
            type: "path",
            name,
            xref: "paper",
            yref: "paper",
            layer: "above",
            path: paperPath(o.kind === "rect" ? rotatedCorners(o) : ellipseRim(o), px, py),
            line: { color: ink(o), width: stroke(o) * scale },
            fillcolor: fill(o),
          });
        } else
          shapes.push({
            type: o.kind === "rect" ? "rect" : "circle",
            name,
            xref: "paper",
            yref: "paper",
            layer: "above",
            x0: px(o.x),
            x1: px(o.x + o.width),
            y0: py(o.y + o.height),
            y1: py(o.y),
            line: { color: ink(o), width: stroke(o) * scale },
            fillcolor: fill(o),
          });
        break;
      case "line": {
        const { tail, head } = lineEnds(o);
        shapes.push({
          type: "line",
          name,
          xref: "paper",
          yref: "paper",
          layer: "above",
          x0: px(tail.x),
          y0: py(tail.y),
          x1: px(head.x),
          y1: py(head.y),
          line: { color: ink(o), width: stroke(o) * scale },
        });
        break;
      }
      case "arrow": {
        const { tail, head } = lineEnds(o);
        annotations.push({
          name,
          xref: "paper",
          yref: "paper",
          axref: "paper",
          ayref: "paper",
          x: px(head.x),
          y: py(head.y),
          ax: px(tail.x),
          ay: py(tail.y),
          showarrow: true,
          arrowhead: 2,
          arrowsize: 1,
          arrowwidth: stroke(o) * scale,
          arrowcolor: ink(o),
          // No text, the smallest box: the arrow starts where its tail is
          // (as the hand-drawn arrows do — drawings.ts).
          text: "",
          font: { size: 1 },
          borderpad: 0,
        });
        break;
      }
      case "picture": {
        if (!o.src) break;
        // Plotly layout images cannot rotate or crop, so exporters run
        // `prepareDrawingObjects` first: it bakes the crop/rotation into
        // the pixels (and the rotated bounding box into the geometry)
        // when the platform can decode the picture, and leaves the
        // object whole/unrotated when it cannot — never dropped. The
        // figure export (SVG/canvas below) honours both directly.
        images.push({
          name,
          xref: "paper",
          yref: "paper",
          layer: "above",
          x: px(o.x),
          y: py(o.y),
          xanchor: "left",
          yanchor: "top",
          sizex: o.width / sheet.width,
          sizey: o.height / sheet.height,
          // The DOM layer stretches the picture to its box (object-fill).
          sizing: "stretch",
          source: o.src,
        });
        // A picture's border (seq 425) is a transparent-filled rect over
        // it — shapes layer above images in Plotly.
        if (o.strokeWidth !== undefined)
          shapes.push({
            type: "rect",
            name: `${name}:border`,
            xref: "paper",
            yref: "paper",
            layer: "above",
            x0: px(o.x),
            x1: px(o.x + o.width),
            y0: py(o.y + o.height),
            y1: py(o.y),
            line: { color: ink(o), width: stroke(o) * scale },
            fillcolor: "rgba(0,0,0,0)",
          });
        break;
      }
    }
  }
  const own = layout as { shapes?: unknown[]; annotations?: unknown[]; images?: unknown[] };
  return {
    ...layout,
    ...(shapes.length ? { shapes: [...(own.shapes ?? []), ...shapes] } : {}),
    ...(annotations.length ? { annotations: [...(own.annotations ?? []), ...annotations] } : {}),
    ...(images.length ? { images: [...(own.images ?? []), ...images] } : {}),
  };
}

/** A picture's export placement after baking its crop/rotation (plane5
 *  lane B): the crop alone keeps the box; a rotation grows it to the
 *  turned rectangle's bounding box about the same centre — the box the
 *  baked pixels occupy. Pure, so the geometry pins without a canvas. */
export function pictureExportPlacement(o: DrawingObject): { x: number; y: number; width: number; height: number; transformed: boolean } {
  const deg = normalizeRotationDeg(o.rotation);
  const crop = o.crop && !(o.crop.left === 0 && o.crop.top === 0 && o.crop.width === 1 && o.crop.height === 1) ? o.crop : undefined;
  if (!deg && !crop) return { x: o.x, y: o.y, width: o.width, height: o.height, transformed: false };
  if (!deg) return { x: o.x, y: o.y, width: o.width, height: o.height, transformed: true };
  const rad = (deg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const width = o.width * cos + o.height * sin;
  const height = o.width * sin + o.height * cos;
  const c = objectCenter(o);
  return { x: c.x - width / 2, y: c.y - height / 2, width, height, transformed: true };
}

/** Bakes a picture's crop/rotation into its pixels for the graph export
 *  layout (plane5 lane B, closing seq 417/425's graph-export limit):
 *  Plotly images can neither crop nor turn, so the exporter decodes the
 *  picture, draws the cropped region turned exactly as the sheet shows
 *  it (canvas rotate is clockwise-positive, like the sheet's CSS), and
 *  hands the layout the re-encoded pixels in their rotated bounding
 *  box. A border on a turned picture is stroked into the canvas before
 *  the turn (an axis-aligned border over turned pixels would lie);
 *  a crop-only picture keeps its border for the layout's rect-over-
 *  image. Anything that cannot be decoded here (no canvas — a headless
 *  test runner — or a format the browser cannot read, like TIFF) keeps
 *  the original object whole and unrotated: exported, never dropped,
 *  exactly the behavior before this pass existed. */
export async function prepareDrawingObjects(
  objects: DrawingObjectsExport | undefined,
): Promise<DrawingObjectsExport | undefined> {
  if (!objects?.objects.length || typeof createImageBitmap !== "function" || typeof document === "undefined") return objects;
  const prepared: DrawingObject[] = [];
  for (const o of objects.objects) {
    const place = o.kind === "picture" && o.src ? pictureExportPlacement(o) : null;
    if (!place?.transformed || !o.src) {
      prepared.push(o);
      continue;
    }
    try {
      const blob = await (await fetch(o.src)).blob();
      const bitmap = await createImageBitmap(blob);
      // A decode-size guard: past ~64MP the canvas bake risks seconds of
      // jank and hundreds of MB for a sheet picture — keep the object
      // whole/unrotated instead (the documented fallback).
      if (bitmap.width * bitmap.height > 64_000_000) throw new Error("picture too large to bake");
      const crop = o.crop;
      const sx = crop ? Math.min(Math.max(crop.left, 0), 1) * bitmap.width : 0;
      const sy = crop ? Math.min(Math.max(crop.top, 0), 1) * bitmap.height : 0;
      const sw = crop ? Math.min(Math.max(crop.width, 0.01), 1) * bitmap.width : bitmap.width;
      const sh = crop ? Math.min(Math.max(crop.height, 0.01), 1) * bitmap.height : bitmap.height;
      if (!(sw > 0 && sh > 0 && bitmap.width > 0)) throw new Error("empty picture");
      const deg = normalizeRotationDeg(o.rotation);
      const rad = (deg * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rad));
      const sin = Math.abs(Math.sin(rad));
      // Epsilon inside the ceil (plane6 pixel proof): at exact right
      // angles cos is ~6e-17, not 0, so a 200x100 turn baked to 101px
      // wide — a transparent sliver column stretched into the box.
      const outW = Math.ceil(sw * cos + sh * sin - 1e-9);
      const outH = Math.ceil(sw * sin + sh * cos - 1e-9);
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.translate(outW / 2, outH / 2);
      if (deg) ctx.rotate(rad);
      ctx.drawImage(bitmap, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
      // A turned picture's border rides inside the turn (see above).
      if (deg && o.strokeWidth !== undefined) {
        ctx.strokeStyle = ink(o);
        ctx.lineWidth = Math.max(stroke(o) * (sw / Math.max(o.width, 1)), 0.5);
        ctx.strokeRect(-sw / 2, -sh / 2, sw, sh);
      }
      prepared.push({
        ...o,
        src: canvas.toDataURL("image/png"),
        x: place.x,
        y: place.y,
        width: place.width,
        height: place.height,
        rotation: 0,
        crop: undefined,
        ...(deg && o.strokeWidth !== undefined ? { strokeWidth: undefined } : {}),
      });
    } catch {
      prepared.push(o);
    }
  }
  return { ...objects, objects: prepared };
}

/** Text wrapped to a box width, as the DOM layer wraps it
 *  (whitespace-pre-wrap, break-words): explicit lines kept, words
 *  packed, a word wider than the box broken by character. `measure`
 *  is the caller's text width at the object's font size. */
export function wrapDrawingText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    const push = () => {
      lines.push(line);
      line = "";
    };
    for (const word of paragraph.split(/(\s+)/)) {
      if (!word) continue;
      // Whitespace at a line's start is the wrap point, not content.
      if (!line && !word.trim()) continue;
      if (line && measure(line + word) > maxWidth) {
        push();
        if (!word.trim()) continue;
      }
      if (!line && measure(word) > maxWidth && word.trim()) {
        // A word wider than the box breaks by character.
        let rest = word;
        while (rest && measure(rest) > maxWidth) {
          let take = 1;
          while (take < rest.length && measure(rest.slice(0, take + 1)) <= maxWidth) take++;
          lines.push(rest.slice(0, take));
          rest = rest.slice(take);
        }
        line = rest;
      } else {
        line += word;
      }
    }
    push();
  }
  return lines;
}

/** Drop characters XML 1.0 cannot hold (C0 controls other than tab/LF/CR,
 *  U+FFFE/U+FFFF, lone surrogates): written raw they make the SVG invalid
 *  XML. Mirrors `stripInvalidXmlChars` in store/mcp-export.ts — keep the
 *  two in step. */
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

const escapeXml = (s: string) =>
  stripInvalidXmlChars(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Where the objects land in the target: sheet px × `scale`, shifted by
 *  the offset (a figure's title strip). `grayscale` turns the inks gray
 *  (a picture's pixels stay, as an image panel's do). */
export interface DrawingObjectsPlace {
  scale: number;
  offsetX: number;
  offsetY: number;
  fontFamily: string;
  grayscale?: boolean;
}

const placedInk = (o: DrawingObject, place: DrawingObjectsPlace) => {
  const color = ink(o);
  if (!place.grayscale) return color;
  const parsed = parseColor(color);
  return parsed ? grayString(parsed) : color;
};
const placedFill = (o: DrawingObject, place: DrawingObjectsPlace) => {
  const color = fill(o);
  if (!place.grayscale || color === "rgba(0,0,0,0)") return color;
  const parsed = parseColor(color);
  return parsed ? grayString(parsed) : color;
};

/** An arrow head's three points in sheet px: the DOM layer's marker
 *  (8 × 8 marker units at the stroke width, tip at the line's end). */
function arrowHead(o: DrawingObject): { x: number; y: number }[] {
  const { tail, head } = lineEnds(o);
  const dx = head.x - tail.x;
  const dy = head.y - tail.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const headLen = 8 * stroke(o);
  const half = 4 * stroke(o);
  const base = { x: head.x - ux * headLen, y: head.y - uy * headLen };
  return [head, { x: base.x - uy * half, y: base.y + ux * half }, { x: base.x + uy * half, y: base.y - ux * half }];
}

/** The objects as SVG elements (a figure's composed SVG): sheet
 *  coordinates scaled/offset into the page, in stacking order. Text
 *  wraps by the same 0.6 × font-size estimate the figure legend uses
 *  and clips to its box height, as the DOM layer does. A picture is an
 *  `<image>` — the vector converters refuse it, so a PDF falls back to
 *  raster and EPS errors, never a silent drop. */
export function drawingObjectsSvg(objects: DrawingObject[], place: DrawingObjectsPlace): string {
  const { scale, offsetX, offsetY } = place;
  const X = (x: number) => x * scale + offsetX;
  const Y = (y: number) => y * scale + offsetY;
  const parts: string[] = [];
  for (const [index, o] of objects.entries()) {
    const color = escapeXml(placedInk(o, place));
    // A rotated object (seq 417) turns about its centre: one SVG
    // transform wraps whatever the object draws, in page coordinates.
    // Line/arrow ends already rotate in `lineEnds`, so they draw flat
    // here and the group carries no transform for them.
    const deg = normalizeRotationDeg(o.rotation);
    const wrap = (el: string) =>
      deg && o.kind !== "line" && o.kind !== "arrow"
        ? `<g transform="rotate(${deg} ${X(o.x + o.width / 2)} ${Y(o.y + o.height / 2)})">${el}</g>`
        : el;
    switch (o.kind) {
      case "text": {
        if (!o.text) break;
        const size = fontSize(o) * scale;
        const lines = wrapDrawingText(o.text, o.width, (s) => s.length * fontSize(o) * 0.6);
        const lineHeight = size * 1.2;
        const shown = lines.slice(0, Math.max(1, Math.floor((o.height * scale) / lineHeight)));
        // Seq 960 / CodeRabbit #463: the SVG renderer honors alignment too.
        const anchor = o.textAlign === "center" ? "middle" : o.textAlign === "right" ? "end" : "start";
        const tx = o.textAlign === "center" ? X(o.x + o.width / 2) : o.textAlign === "right" ? X(o.x + o.width) : X(o.x);
        const tspans = shown
          .map((line, i) => `<tspan x="${tx}" dy="${i === 0 ? size : lineHeight}">${escapeXml(line)}</tspan>`)
          .join("");
        parts.push(
          wrap(
            `<text x="${tx}" y="${Y(o.y)}" text-anchor="${anchor}" font-family="${escapeXml(place.fontFamily)}" font-size="${size}" fill="${color}">${tspans}</text>`,
          ),
        );
        break;
      }
      case "rect":
        parts.push(
          wrap(
            `<rect x="${X(o.x)}" y="${Y(o.y)}" width="${o.width * scale}" height="${o.height * scale}" fill="${escapeXml(placedFill(o, place))}" stroke="${color}" stroke-width="${stroke(o) * scale}"/>`,
          ),
        );
        break;
      case "ellipse":
        parts.push(
          wrap(
            `<ellipse cx="${X(o.x + o.width / 2)}" cy="${Y(o.y + o.height / 2)}" rx="${(o.width / 2) * scale}" ry="${(o.height / 2) * scale}" fill="${escapeXml(placedFill(o, place))}" stroke="${color}" stroke-width="${stroke(o) * scale}"/>`,
          ),
        );
        break;
      case "line":
      case "arrow": {
        const { tail, head } = lineEnds(o);
        parts.push(
          `<line x1="${X(tail.x)}" y1="${Y(tail.y)}" x2="${X(head.x)}" y2="${Y(head.y)}" stroke="${color}" stroke-width="${stroke(o) * scale}"/>`,
        );
        if (o.kind === "arrow")
          parts.push(
            `<polygon points="${arrowHead(o)
              .map((p) => `${X(p.x)},${Y(p.y)}`)
              .join(" ")}" fill="${color}"/>`,
          );
        break;
      }
      case "picture": {
        if (!o.src) break;
        const crop = o.crop;
        const boxW = o.width * scale;
        const boxH = o.height * scale;
        // A crop (seq 425): the whole picture drawn at its full-frame
        // size, clipped to the box — the visible part is exactly the
        // cropped region, stretched to the box as the sheet shows it.
        const fullW = crop ? boxW / crop.width : boxW;
        const fullH = crop ? boxH / crop.height : boxH;
        const imgX = crop ? X(o.x) - crop.left * fullW : X(o.x);
        const imgY = crop ? Y(o.y) - crop.top * fullH : Y(o.y);
        const img = `<image href="${escapeXml(o.src)}" x="${imgX}" y="${imgY}" width="${fullW}" height="${fullH}" preserveAspectRatio="none"/>`;
        // The export index uniquifies the clip id (sweep 129): ids
        // `a/b` and `a-b` sanitize to the same string, and the second
        // picture clipped to the first's rect.
        const clipId = `drawing-clip-${index}-${o.id.replace(/[^A-Za-z0-9_-]/g, "-")}`;
        const clipped = crop
          ? `<clipPath id="${escapeXml(clipId)}"><rect x="${X(o.x)}" y="${Y(o.y)}" width="${boxW}" height="${boxH}"/></clipPath><g clip-path="url(#${escapeXml(clipId)})">${img}</g>`
          : img;
        const border =
          o.strokeWidth !== undefined
            ? `<rect x="${X(o.x)}" y="${Y(o.y)}" width="${boxW}" height="${boxH}" fill="none" stroke="${color}" stroke-width="${stroke(o) * scale}"/>`
            : "";
        parts.push(wrap(clipped + border));
        break;
      }
    }
  }
  return parts.join("");
}

/** The objects drawn on a canvas (a figure's raster): sheet coordinates
 *  scaled/offset into the canvas, in stacking order, over whatever the
 *  caller already drew. A picture that can't be read leaves its box
 *  blank, like a broken image panel. */
export async function drawDrawingObjects(
  ctx: CanvasRenderingContext2D,
  objects: DrawingObject[],
  place: DrawingObjectsPlace,
): Promise<void> {
  const { scale, offsetX, offsetY } = place;
  const X = (x: number) => x * scale + offsetX;
  const Y = (y: number) => y * scale + offsetY;
  for (const o of objects) {
    ctx.save();
    try {
      // A rotated object (seq 417) renders rotated about its centre, as
      // the sheet draws it; line/arrow ends already carry the rotation.
      const deg = normalizeRotationDeg(o.rotation);
      if (deg && o.kind !== "line" && o.kind !== "arrow") {
        const cx = X(o.x + o.width / 2);
        const cy = Y(o.y + o.height / 2);
        ctx.translate(cx, cy);
        ctx.rotate((deg * Math.PI) / 180);
        ctx.translate(-cx, -cy);
      }
      const color = placedInk(o, place);
      switch (o.kind) {
        case "text": {
          if (!o.text) break;
          const size = fontSize(o) * scale;
          ctx.font = `${size}px ${place.fontFamily}`;
          ctx.fillStyle = color;
          // Seq 960: honor the text's alignment inside its box.
          ctx.textAlign = o.textAlign ?? "left";
          ctx.textBaseline = "alphabetic";
          const lines = wrapDrawingText(o.text, o.width * scale, (s) => ctx.measureText(s).width);
          const lineHeight = size * 1.2;
          const shown = lines.slice(0, Math.max(1, Math.floor((o.height * scale) / lineHeight)));
          const tx =
            o.textAlign === "center"
              ? X(o.x + o.width / 2)
              : o.textAlign === "right"
                ? X(o.x + o.width)
                : X(o.x);
          shown.forEach((line, i) => ctx.fillText(line, tx, Y(o.y) + size + i * lineHeight));
          break;
        }
        case "rect":
        case "ellipse": {
          ctx.beginPath();
          if (o.kind === "rect") ctx.rect(X(o.x), Y(o.y), o.width * scale, o.height * scale);
          else
            ctx.ellipse(
              X(o.x + o.width / 2),
              Y(o.y + o.height / 2),
              (o.width / 2) * scale,
              (o.height / 2) * scale,
              0,
              0,
              Math.PI * 2,
            );
          const filled = placedFill(o, place);
          if (filled !== "rgba(0,0,0,0)") {
            ctx.fillStyle = filled;
            ctx.fill();
          }
          ctx.strokeStyle = color;
          ctx.lineWidth = stroke(o) * scale;
          ctx.stroke();
          break;
        }
        case "line":
        case "arrow": {
          const { tail, head } = lineEnds(o);
          ctx.beginPath();
          ctx.moveTo(X(tail.x), Y(tail.y));
          ctx.lineTo(X(head.x), Y(head.y));
          ctx.strokeStyle = color;
          ctx.lineWidth = stroke(o) * scale;
          ctx.stroke();
          if (o.kind === "arrow") {
            const [tip, left, right] = arrowHead(o);
            ctx.beginPath();
            ctx.moveTo(X(tip.x), Y(tip.y));
            ctx.lineTo(X(left.x), Y(left.y));
            ctx.lineTo(X(right.x), Y(right.y));
            ctx.closePath();
            ctx.fillStyle = color;
            ctx.fill();
          }
          break;
        }
        case "picture": {
          if (!o.src) break;
          try {
            const blob = await (await fetch(o.src)).blob();
            const bitmap = await createImageBitmap(blob);
            if (o.crop) {
              // The cropped region stretched to the box (seq 425), as
              // the sheet shows it.
              const sw = o.crop.width * bitmap.width;
              const sh = o.crop.height * bitmap.height;
              ctx.drawImage(
                bitmap,
                o.crop.left * bitmap.width,
                o.crop.top * bitmap.height,
                sw,
                sh,
                X(o.x),
                Y(o.y),
                o.width * scale,
                o.height * scale,
              );
            } else ctx.drawImage(bitmap, X(o.x), Y(o.y), o.width * scale, o.height * scale);
            bitmap.close();
          } catch {
            // A broken picture leaves its box blank.
          }
          if (o.strokeWidth !== undefined) {
            ctx.beginPath();
            ctx.rect(X(o.x), Y(o.y), o.width * scale, o.height * scale);
            ctx.strokeStyle = color;
            ctx.lineWidth = stroke(o) * scale;
            ctx.stroke();
          }
          break;
        }
      }
    } finally {
      ctx.restore();
    }
  }
}

// One ZIP entry as text, read with a hard cap on the decompressed bytes —
// shared by the .xlsx reader (tabular-import.ts) and the .prism reader
// (prism.ts), which both import ZIP parts the same way. The plugin loader
// (plugins/loader.ts) carries its own equivalent copy (Bug #7 remainder)
// with BOM kept; this one keeps the import readers' decoding exactly as
// `new TextDecoder().decode(bytes)` did, so a leading BOM is still
// stripped.
//
// Why streaming: a ZIP entry's declared uncompressed size
// (`_data.uncompressedSize`) can lie — a forged header claiming 1 KiB
// can hide hundreds of MiB. The old code awaited `file.async("uint8array")`
// — full decompression into one buffer — and only then compared against
// the cap, so a bomb OOM'd the webview before any refusal fired (F3,
// seq 689: a 257 MiB entry behind a forged `uncompressedSize: 1024`
// took process RSS 120 MiB → 383 MiB before JSZip threw). The declared
// size is still checked first as a fast path, but the real bound is the
// running byte count while the entry streams: the stream is paused and
// abandoned the moment the budget is passed, so decompression never runs
// past the cap plus one in-flight chunk.

import type JSZip from "jszip";

/** Thrown by {@link readZipEntryTextBounded} when an entry decompresses
 *  past its byte budget — carries how many bytes were seen so the caller
 *  can report the size. */
export class ZipEntryTooLargeError extends Error {
  readonly bytesSeen: number;
  constructor(bytesSeen: number) {
    super(`zip entry exceeds its byte budget (${bytesSeen} bytes)`);
    this.name = "ZipEntryTooLargeError";
    this.bytesSeen = bytesSeen;
  }
}

/** Minimal shape of JSZip's streaming helper — `entry.internalStream(type)` —
 *  which its bundled typings do not declare. It is the only streaming
 *  read that works in both Node and the browser webview (`nodeStream` is
 *  Node-only), and `pause()` propagates upstream so the inflate worker
 *  stops producing chunks. */
interface ZipEntryStreamHelper {
  on(event: "data" | "error" | "end", fn: (chunk: Uint8Array | Error) => void): ZipEntryStreamHelper;
  pause(): ZipEntryStreamHelper;
  resume(): ZipEntryStreamHelper;
}

/** The entry's streaming helper (`internalStream`), reached through a
 *  narrow structural cast — JSZip 3.10.1 ships it at runtime but not in
 *  its bundled typings. */
function zipEntryStream(entry: JSZip.JSZipObject): ZipEntryStreamHelper {
  const internalStream = (entry as unknown as { internalStream?: (type: "uint8array") => ZipEntryStreamHelper })
    .internalStream;
  if (typeof internalStream !== "function") {
    throw new Error("this JSZip build does not expose entry streaming (internalStream)");
  }
  return internalStream.call(entry, "uint8array");
}

/** Declared uncompressed size of a zip entry from its central-directory
 *  record, when JSZip carries one — `entry._data.uncompressedSize`
 *  (CompressedObject). A header can lie low, so this is only a fast
 *  path; the streaming cap in {@link readZipEntryTextBounded} is the
 *  real bound. */
export function declaredUncompressedSize(entry: JSZip.JSZipObject): number | undefined {
  const size = (entry as unknown as { _data?: { uncompressedSize?: unknown } })._data?.uncompressedSize;
  return typeof size === "number" && Number.isFinite(size) && size >= 0 ? size : undefined;
}

/** Read one zip entry as text, never holding more than `maxBytes` of
 *  decompressed data in memory: chunks are decoded incrementally (a
 *  streaming TextDecoder, so a multi-byte character split across chunks
 *  still decodes) and only up to the budget, and the stream is paused
 *  and abandoned the moment the budget is passed — so a zip bomb cannot
 *  grow the heap past the cap. A corrupt deflate stream surfaces as an
 *  ordinary error when pako rejects it (JSZip performs no CRC check on
 *  read — pre-existing). Returns the text and its UTF-8 byte
 *  length (the honest unit for the byte caps). */
export async function readZipEntryTextBounded(
  entry: JSZip.JSZipObject,
  maxBytes: number,
): Promise<{ text: string; byteLength: number }> {
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let seen = 0;
  let settled = false;
  await new Promise<void>((resolve, reject) => {
    const stream = zipEntryStream(entry);
    stream
      .on("data", (chunk) => {
        if (settled || !(chunk instanceof Uint8Array)) return;
        seen += chunk.byteLength;
        if (seen > maxBytes) {
          settled = true;
          stream.pause();
          reject(new ZipEntryTooLargeError(seen));
          return;
        }
        parts.push(decoder.decode(chunk, { stream: true }));
      })
      .on("error", (err) => {
        if (settled) return;
        settled = true;
        reject(err instanceof Error ? err : new Error(String(err)));
      })
      .on("end", () => {
        if (settled) return;
        settled = true;
        parts.push(decoder.decode());
        resolve();
      })
      .resume();
  });
  return { text: parts.join(""), byteLength: seen };
}

/** One ZIP entry as text, or null when absent. Throws
 *  {@link ZipEntryTooLargeError} when the entry's declared size, or its
 *  actual streamed size, passes `maxBytes` — the declared size is only a
 *  fast path, the stream enforces the cap even when the header lies. */
export async function readZipEntryTextCapped(zip: JSZip, path: string, maxBytes: number): Promise<string | null> {
  const file = zip.file(path);
  if (!file) return null;
  const declared = declaredUncompressedSize(file);
  if (declared !== undefined && declared > maxBytes) throw new ZipEntryTooLargeError(declared);
  return (await readZipEntryTextBounded(file, maxBytes)).text;
}

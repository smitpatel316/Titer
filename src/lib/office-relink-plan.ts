// Pure relink planner over OfficeDocumentInspection (Roadmap P1-4b).
// Matches embedded Word/PowerPoint graphs against open local Titer graphs
// without mutating files or guessing over manually edited images.
import type { OfficeDocumentInspection, OfficeManifestEntry } from "./office-relink";

export interface LocalGraphCandidate {
  id: string;
  title: string;
  /** Optional lowercase hex SHA-256 of the local graph's rendered PNG. */
  pngSha256?: string;
}

export type OfficeRelinkRowStatus = "matched" | "changed" | "unmatched" | "hash-mismatch";

export interface OfficeRelinkRow {
  imageIndex: number;
  mediaPath: string;
  embeddedTitle: string;
  graphId?: string;
  localGraphId?: string;
  localTitle?: string;
  status: OfficeRelinkRowStatus;
  selectable: boolean;
  reason?: string;
}

export interface OfficeRelinkPlan {
  format: "docx" | "pptx";
  hasEmbeddedProject: boolean;
  manifestError?: string;
  rows: OfficeRelinkRow[];
  counts: Record<OfficeRelinkRowStatus, number>;
  selectableCount: number;
}

function findLocalCandidate(
  entry: OfficeManifestEntry,
  localGraphs: readonly LocalGraphCandidate[],
  entries: readonly OfficeManifestEntry[],
): { local?: LocalGraphCandidate; ambiguous?: string } {
  // Match by stable graphId first (exact). Duplicate local ids are
  // ambiguous, never first-wins (E11).
  if (entry.graphId !== undefined) {
    const matches = localGraphs.filter((g) => g.id === entry.graphId);
    if (matches.length > 1)
      return { ambiguous: `Multiple open local graphs share id "${entry.graphId}"; refusing to guess.` };
    return { local: matches[0] };
  }
  // Fall back to exact unique title match ONLY when graphId is absent.
  const norm = entry.title.trim();
  if (!norm) return {};
  const byTitle = localGraphs.filter((g) => g.title.trim() === norm);
  if (byTitle.length > 1)
    return { ambiguous: `Multiple open local graphs match title "${entry.title}"; refusing to guess.` };
  if (byTitle.length === 0) return {};
  // Two embedded entries sharing a title would both claim the single
  // local graph, overwriting two distinct slots with one PNG (E11).
  const sharing = entries.filter((e) => e.graphId === undefined && e.title.trim() === norm);
  if (sharing.length > 1)
    return {
      ambiguous: `${sharing.length} embedded graphs share title "${entry.title}"; refusing to relink all of them to one local graph.`,
    };
  return { local: byTitle[0] };
}

export function planOfficeRelink(
  inspection: OfficeDocumentInspection,
  localGraphs: readonly LocalGraphCandidate[],
): OfficeRelinkPlan {
  const mismatchSet = new Set(inspection.hashMismatches);
  const counts: Record<OfficeRelinkRowStatus, number> = {
    matched: 0,
    changed: 0,
    unmatched: 0,
    "hash-mismatch": 0,
  };

  const rows: OfficeRelinkRow[] = inspection.graphs.map((entry) => {
    const { local, ambiguous } = findLocalCandidate(entry, localGraphs, inspection.graphs);

    if (mismatchSet.has(entry.mediaPath)) {
      counts["hash-mismatch"]++;
      return {
        imageIndex: entry.imageIndex,
        mediaPath: entry.mediaPath,
        embeddedTitle: entry.title,
        ...(entry.graphId !== undefined ? { graphId: entry.graphId } : {}),
        ...(local ? { localGraphId: local.id, localTitle: local.title } : {}),
        status: "hash-mismatch",
        selectable: false,
        reason: "Image bytes inside document no longer match the export SHA-256 hash.",
      };
    }

    if (!local) {
      counts.unmatched++;
      return {
        imageIndex: entry.imageIndex,
        mediaPath: entry.mediaPath,
        embeddedTitle: entry.title,
        ...(entry.graphId !== undefined ? { graphId: entry.graphId } : {}),
        status: "unmatched",
        selectable: false,
        reason:
          ambiguous ??
          (entry.graphId
            ? `No open local graph matches id "${entry.graphId}".`
            : `No unique open local graph matches title "${entry.title}".`),
      };
    }

    if (entry.imageSha256 && local.pngSha256) {
      if (entry.imageSha256 === local.pngSha256) {
        counts.matched++;
        return {
          imageIndex: entry.imageIndex,
          mediaPath: entry.mediaPath,
          embeddedTitle: entry.title,
          ...(entry.graphId !== undefined ? { graphId: entry.graphId } : {}),
          localGraphId: local.id,
          localTitle: local.title,
          status: "matched",
          selectable: true,
          reason: "Local graph matches embedded image hash.",
        };
      }
      counts.changed++;
      return {
        imageIndex: entry.imageIndex,
        mediaPath: entry.mediaPath,
        embeddedTitle: entry.title,
        ...(entry.graphId !== undefined ? { graphId: entry.graphId } : {}),
        localGraphId: local.id,
        localTitle: local.title,
        status: "changed",
        selectable: true,
        reason: "Local graph PNG differs from embedded image; update available.",
      };
    }

    // Either embedded or local hash is absent: allow explicit relink as update available.
    counts.changed++;
    return {
      imageIndex: entry.imageIndex,
      mediaPath: entry.mediaPath,
      embeddedTitle: entry.title,
      ...(entry.graphId !== undefined ? { graphId: entry.graphId } : {}),
      localGraphId: local.id,
      localTitle: local.title,
      status: "changed",
      selectable: true,
      reason: "Ready to refresh embedded PNG from local graph.",
    };
  });

  const selectableCount = rows.filter((r) => r.selectable).length;
  return {
    format: inspection.format,
    hasEmbeddedProject: inspection.hasEmbeddedProject,
    ...(inspection.manifestError ? { manifestError: inspection.manifestError } : {}),
    rows,
    counts,
    selectableCount,
  };
}

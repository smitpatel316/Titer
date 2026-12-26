// Compact accessible card summarizing nodes changed by one AI turn with a single-click revert (Roadmap A5-2).
import { Button } from "../ui/controls";
import type { AiTurnDiff } from "../lib/ai-chat-context";

export interface AiTurnCardProps {
  diff: AiTurnDiff;
  onFocusNode: (nodeId: string) => void;
  onRevert: () => void;
  reverted?: boolean;
}

export function AiTurnCard({ diff, onFocusNode, onRevert, reverted = false }: AiTurnCardProps) {
  const hasChanges = diff.totalChanges > 0;
  return (
    <section
      aria-label="AI turn changes"
      className="flex flex-col gap-2 rounded-md border border-separator bg-control/40 p-2.5 text-small"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">
          {reverted
            ? "AI turn reverted"
            : hasChanges
              ? `${diff.totalChanges} project change${diff.totalChanges === 1 ? "" : "s"}`
              : "No project changes"}
        </span>
        <Button
          size="small"
          disabled={!hasChanges || reverted}
          onClick={onRevert}
          aria-label="Revert AI turn"
        >
          Revert AI turn
        </Button>
      </div>

      {hasChanges && (
        <div className="flex flex-wrap gap-1.5">
          {diff.added.map((n) => (
            <button
              key={`add-${n.id}`}
              type="button"
              onClick={() => onFocusNode(n.id)}
              disabled={reverted}
              className="rounded border border-separator bg-surface px-2 py-0.5 text-small hover:bg-control disabled:opacity-50"
              aria-label={`Focus added ${n.type} ${n.name}`}
            >
              + {n.name}
            </button>
          ))}
          {diff.modified.map((n) => (
            <button
              key={`mod-${n.id}`}
              type="button"
              onClick={() => onFocusNode(n.id)}
              disabled={reverted}
              className="rounded border border-separator bg-surface px-2 py-0.5 text-small hover:bg-control disabled:opacity-50"
              aria-label={`Focus updated ${n.type} ${n.name}`}
            >
              ~ {n.name}
            </button>
          ))}
          {diff.removed.map((n) => (
            <span
              key={`rem-${n.id}`}
              className="rounded border border-separator px-2 py-0.5 text-small text-secondary line-through"
              aria-label={`Removed ${n.type} ${n.name}`}
            >
              − {n.name}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

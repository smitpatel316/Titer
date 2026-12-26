import { useEffect, useRef, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import { copyTextToClipboard } from "../lib/clipboard-text";
import {
  CITATION_FORMATS,
  formatCitation,
  TITER_DOI,
  TITER_VALIDATION_URL,
  type CitationFormat,
} from "../lib/citation";

export function CiteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [format, setFormat] = useState<CitationFormat>("apa");
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const text = formatCitation(format);

  // Sweep 175 E14: a copy resolving after the format/dialog changed
  // must not mark the NEW text copied (or failed) — token per attempt,
  // invalidated on format/open change.
  const copyToken = useRef(0);
  useEffect(() => {
    copyToken.current += 1;
    setCopied(false);
    setCopyFailed(false);
  }, [format, open]);

  const copy = async () => {
    const token = ++copyToken.current;
    // Surface a clipboard failure instead of silently doing nothing
    // (sweep 173 C12): the text above stays selectable to copy by hand.
    const ok = await copyTextToClipboard(text);
    if (token !== copyToken.current) return;
    setCopied(ok);
    setCopyFailed(!ok);
  };

  return (
    <Dialog open={open} onClose={onClose} title="Cite Titer" size="wide">
      <div className="flex flex-col gap-4">
        <p className="text-regular text-secondary">
          Include Titer and its pinned R engine in your Methods section or references. DOI:{" "}
          <span className="font-mono text-primary">{TITER_DOI}</span>
        </p>

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Citation format">
          {CITATION_FORMATS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={format === f.id}
              data-testid={`cite-tab-${f.id}`}
              onClick={() => setFormat(f.id)}
              className={`rounded-md px-3 py-1.5 text-small-strong transition-colors ${
                format === f.id
                  ? "bg-accent text-white"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <pre
          data-testid="cite-output"
          className="overflow-x-auto rounded-md border border-separator bg-control p-3 font-mono text-small whitespace-pre-wrap text-primary select-text"
        >
          {text}
        </pre>

        <div className="flex items-center justify-between gap-2">
          <span className="text-small text-secondary">
            Validation report:{" "}
            <span className="font-mono">{TITER_VALIDATION_URL}</span>
          </span>
          <div className="flex items-center gap-2">
            {copyFailed && (
              <span className="text-small text-support-red">
                Copying failed — select the citation above and copy it manually.
              </span>
            )}
            <Button data-testid="cite-copy" onClick={() => void copy()}>
              {copied ? "Copied" : "Copy citation"}
            </Button>
            <Button onClick={onClose}>Close</Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

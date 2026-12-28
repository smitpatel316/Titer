// Accessible script drafter & live dry-run preview panel (Roadmap A5-3b).
//
// Never auto-executes: edits and drafted scripts run only against a deep clone
// via `previewScriptExecution`. Users must explicitly click "Apply Script" or
// "Save Script".
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "../ui/controls";
import type { ScriptDoc } from "../lib/prism-script";
import { previewScriptExecution } from "../lib/script-preview";
import type { ScriptEffect } from "../lib/prism-script";
import {
  draftScriptFromPrompt,
  draftScriptFromTemplate,
  SCRIPT_WORKFLOW_TEMPLATES,
  type ScriptTemplateId,
} from "../lib/script-draft";

export interface ScriptPreviewPanelProps {
  doc: ScriptDoc;
  files?: Record<string, string>;
  initialScript?: string;
  /** Apply the previewed document. `effects` are the script's pending
   *  side effects (exports, saves, print) — applying the document
   *  alone does not perform them; the caller must execute or
   *  explicitly decline them (sweep 175 C12). */
  onApply: (nextDoc: ScriptDoc, scriptText: string, effects: ScriptEffect[]) => void;
  onSaveScript?: (scriptText: string) => void;
  /** Confirm replacing an edited script. The host routes this through
   *  the native dialog gate (seq 750); window.confirm presented
   *  unserialized (sweep 183 E). Absent: replace without asking. */
  onConfirmReplace?: () => Promise<boolean>;
}

export function ScriptPreviewPanel({
  doc,
  files,
  initialScript = "",
  onApply,
  onSaveScript,
  onConfirmReplace,
}: ScriptPreviewPanelProps) {
  const [templateId, setTemplateId] = useState<ScriptTemplateId>("duplicate-and-export-table");
  const [prompt, setPrompt] = useState("");
  const [scriptText, setScriptText] = useState(initialScript);
  // Unique ids per panel instance (hardcoded ids collided when two
  // panels mounted — sweep 175 D15).
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const templateSelectId = `script-template-select-${uid}`;
  const promptInputId = `script-prompt-input-${uid}`;
  const editorId = `script-editor-textarea-${uid}`;
  // Follow a changed initialScript until the user edits: the panel
  // used to keep showing the first script forever (D15).
  const prevInitialRef = useRef(initialScript);
  const dirtyRef = useRef(false);
  useEffect(() => {
    if (initialScript !== prevInitialRef.current) {
      prevInitialRef.current = initialScript;
      if (!dirtyRef.current) setScriptText(initialScript);
    }
  }, [initialScript]);

  const preview = useMemo(
    () => (scriptText.trim() ? previewScriptExecution(doc, scriptText, files) : null),
    [doc, scriptText, files],
  );

  // Replacing a non-empty edited script asks first (D15), through the
  // host's gated confirmation when one is supplied.
  const replaceScript = async (next: string) => {
    if (scriptText.trim() && next !== scriptText && onConfirmReplace) {
      if (!(await onConfirmReplace())) return;
    }
    dirtyRef.current = false;
    prevInitialRef.current = next;
    setScriptText(next);
  };

  const handleUseTemplate = () => {
    void replaceScript(draftScriptFromTemplate(templateId));
  };

  const handleDraftPrompt = () => {
    void replaceScript(draftScriptFromPrompt(prompt, doc));
  };

  return (
    <section aria-label="Script drafter and preview" className="flex flex-col gap-3 text-small">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1" htmlFor={templateSelectId}>
          <span className="font-medium">Workflow template</span>
          <select
            id={templateSelectId}
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value as ScriptTemplateId)}
            className="h-7 rounded border border-separator bg-control px-2"
          >
            {SCRIPT_WORKFLOW_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <Button onClick={handleUseTemplate}>Use template</Button>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-60 flex-1 flex-col gap-1" htmlFor={promptInputId}>
          <span className="font-medium">Describe workflow</span>
          <input
            id={promptInputId}
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder='e.g. Retitle graph to "Dose Curve" and export PDF'
            className="h-7 rounded border border-separator bg-control px-2 outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
        <Button onClick={handleDraftPrompt}>Draft Script</Button>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={editorId} className="font-medium">
          Script (live dry-run preview below)
        </label>
        <textarea
          id={editorId}
          rows={6}
          value={scriptText}
          onChange={(e) => {
            dirtyRef.current = true;
            setScriptText(e.target.value);
          }}
          placeholder="Draft a workflow above or paste Titer/Prism script commands…"
          className="rounded border border-separator bg-control p-2 font-mono text-small outline-none focus:ring-2 focus:ring-accent"
        />
      </div>

      {preview && !preview.ok && (
        <p role="alert" className="rounded border border-support-red bg-support-red/10 p-2 text-support-red">
          {preview.errorLine ? `Line ${preview.errorLine}: ` : ""}
          {preview.errorMessage ?? preview.summary}
        </p>
      )}

      {preview && preview.ok && (
        <div
          aria-label="Dry-run preview"
          className="flex flex-col gap-1.5 rounded border border-separator bg-control/40 p-2.5"
        >
          <p className="font-medium">{preview.summary}</p>
          {preview.created.length > 0 && (
            <p>Created: {preview.created.map((n) => `${n.nodeType} “${n.name}”`).join(", ")}</p>
          )}
          {preview.modified.length > 0 && (
            <p>Modified: {preview.modified.map((n) => `${n.nodeType} “${n.name}”`).join(", ")}</p>
          )}
          {preview.deleted.length > 0 && (
            <p>Deleted: {preview.deleted.map((n) => `${n.nodeType} “${n.name}”`).join(", ")}</p>
          )}
          {preview.effects.length > 0 && (
            <p>
              Pending effects: {preview.effects.length} (
              {preview.effects.map((e) => e.type).join(", ")}) — Apply hands them to the
              caller; they are not performed by applying the document alone.
            </p>
          )}
        </div>
      )}

      <div className="flex items-center justify-end gap-2">
        {onSaveScript && (
          <Button disabled={!scriptText.trim()} onClick={() => onSaveScript(scriptText)}>
            Save Script
          </Button>
        )}
        <Button
          variant="accent"
          disabled={!preview?.ok || !preview.previewDoc}
          onClick={() => preview?.ok && preview.previewDoc && onApply(preview.previewDoc, scriptText, preview.effects)}
        >
          Apply Script
        </Button>
      </div>
    </section>
  );
}

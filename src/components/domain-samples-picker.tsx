// Accessible domain starter project picker and Prism drop-zone CTA (Roadmap M7-2b).
import { useState } from "react";
import { Button } from "../ui/controls";
import {
  DOMAIN_SAMPLES,
  isPrismExtension,
  SAMPLE_DOMAIN_LABELS,
  type DomainSampleMeta,
  type SampleDomain,
} from "../lib/domain-samples";

export interface DomainSamplesPickerProps {
  onOpenSample: (sample: DomainSampleMeta) => void;
  onImportPrismFile?: (file: File) => void;
}

export function DomainSamplesPicker({ onOpenSample, onImportPrismFile }: DomainSamplesPickerProps) {
  const [filter, setFilter] = useState<SampleDomain | "all">("all");
  const [dropError, setDropError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const visible = filter === "all" ? DOMAIN_SAMPLES : DOMAIN_SAMPLES.filter((s) => s.domain === filter);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    if (!isPrismExtension(file.name)) {
      setDropError(`Unsupported file “${file.name}” — choose a .prism, .pzfx, .pzt, .prismt, or .pzm file.`);
      return;
    }
    setDropError(null);
    onImportPrismFile?.(file);
  };

  return (
    <section aria-label="Domain starter projects" className="flex flex-col gap-3 text-small">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter samples by domain">
        <Button size="small" variant={filter === "all" ? "accent" : "default"} onClick={() => setFilter("all")}>
          All ({DOMAIN_SAMPLES.length})
        </Button>
        {(Object.keys(SAMPLE_DOMAIN_LABELS) as SampleDomain[]).map((domain) => (
          <Button
            key={domain}
            size="small"
            variant={filter === domain ? "accent" : "default"}
            onClick={() => setFilter(domain)}
          >
            {SAMPLE_DOMAIN_LABELS[domain]}
          </Button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {visible.map((sample) => (
          <article key={sample.id} className="flex flex-col justify-between gap-2 rounded border border-separator p-2.5">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium">{sample.title}</h3>
                <span className="rounded bg-control px-1.5 py-0.5 text-secondary">
                  {SAMPLE_DOMAIN_LABELS[sample.domain]}
                </span>
              </div>
              <p className="text-secondary">{sample.summary}</p>
              <p className="text-secondary">Analyses: {sample.analyses.join(", ")}</p>
            </div>
            <div className="flex justify-end">
              <Button size="small" onClick={() => onOpenSample(sample)}>
                Open {sample.title}
              </Button>
            </div>
          </article>
        ))}
      </div>

      {onImportPrismFile && (
        <div
          role="region"
          aria-label="Prism file drop zone"
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            handleFile(e.dataTransfer.files[0]);
          }}
          className={`flex flex-col items-center gap-1.5 rounded border border-dashed p-3 text-center ${
            dragActive ? "border-accent bg-accent/10" : "border-separator bg-control/30"
          }`}
        >
          <p className="font-medium">Coming from GraphPad Prism?</p>
          <p className="text-secondary">Drop a .prism or .pzfx file here to preview it in Titer.</p>
          <label className="cursor-pointer rounded bg-control px-2.5 py-1 hover:bg-separator">
            <span>Browse Prism file…</span>
            <input
              type="file"
              accept=".prism,.pzfx,.pzt,.prismt,.pzm"
              className="sr-only"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
          </label>
          {dropError && (
            <p role="alert" className="text-support-red">
              {dropError}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

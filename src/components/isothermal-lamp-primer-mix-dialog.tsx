// Isothermal LAMP Primer Mastermix, Bst Setup & Colorimetric LOD Dialog (Roadmap D4-240).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLampBstReactionSetup,
  computeLampColorimetricLod,
  computeLampPrimerMastermix,
  parseStrictFinite,
} from "../lib/isothermal-lamp-primer-mix-calc";

type Tab = "lamp-primer-mastermix" | "lamp-bst-reaction-setup" | "lamp-colorimetric-lod";

export function IsothermalLampPrimerMixDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("lamp-primer-mastermix");
  const [nRxn, setNRxn] = useState("10");
  const [lod, setLod] = useState("100");
  const [stock, setStock] = useState("1e6");

  const pmRes = useMemo(() => {
    const n = parseStrictFinite(nRxn);
    return n === null
      ? { ok: false as const, error: "Reactions count must be finite." }
      : computeLampPrimerMastermix({ nReactions: n });
  }, [nRxn]);

  const bstRes = useMemo(() => {
    const n = parseStrictFinite(nRxn);
    return n === null
      ? { ok: false as const, error: "Reactions count must be finite." }
      : computeLampBstReactionSetup({ nReactions: n });
  }, [nRxn]);

  const lodRes = useMemo(() => {
    const t = parseStrictFinite(lod);
    const s = parseStrictFinite(stock);
    return t === null || s === null
      ? { ok: false as const, error: "Target and stock copies must be finite." }
      : computeLampColorimetricLod({ targetCopiesPerRxn: t, stockCopiesPerUl: s });
  }, [lod, stock]);

  const active = tab === "lamp-primer-mastermix" ? pmRes : tab === "lamp-bst-reaction-setup" ? bstRes : lodRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Isothermal LAMP Primer Mix & Bst Setup"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="lamp-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="LAMP modes">
          {(
            [
              ["lamp-primer-mastermix", "Primer Mix"],
              ["lamp-bst-reaction-setup", "Bst Setup"],
              ["lamp-colorimetric-lod", "LOD Dilution"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`lamp-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {(tab === "lamp-primer-mastermix" || tab === "lamp-bst-reaction-setup") && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Number of Reactions</span>
            <input data-testid="lamp-n" value={nRxn} onChange={(e) => setNRxn(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "lamp-colorimetric-lod" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target Copies / Rxn</span>
              <input value={lod} onChange={(e) => setLod(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stock (copies/µL)</span>
              <input value={stock} onChange={(e) => setStock(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="lamp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lamp-output">
            {tab === "lamp-primer-mastermix" && pmRes.ok && <span>FIP/BIP={pmRes.fipBipUl.toFixed(1)} µL</span>}
            {tab === "lamp-bst-reaction-setup" && bstRes.ok && <span>Total={bstRes.totalUl.toFixed(1)} µL</span>}
            {tab === "lamp-colorimetric-lod" && lodRes.ok && <span>Dil={lodRes.stockDilutionFactor.toExponential(1)}×</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}

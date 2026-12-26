import { useState } from "react";
import { createRoot } from "react-dom/client";
import { FigureHarmonizeBar } from "../../src/components/figure-harmonize-bar";
import type { ExtendedJournalId } from "../../src/lib/journal-presets";

function Fixture() {
  const [journalId, setJournalId] = useState<ExtendedJournalId>("cell");
  const [out, setOut] = useState("none");
  return (
    <main>
      <FigureHarmonizeBar
        journalId={journalId}
        span="full"
        onSelectJournal={setJournalId}
        onHarmonize={(info) => setOut(`${info.journalId}:${info.widthMm}:${info.widthPt}`)}
      />
      <p id="out">{out}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);

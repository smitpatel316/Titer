import { useState } from "react";
import { createRoot } from "react-dom/client";
import { RnaSeqTpmFpkmDialog } from "../../src/components/rna-seq-tpm-fpkm-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><RnaSeqTpmFpkmDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);

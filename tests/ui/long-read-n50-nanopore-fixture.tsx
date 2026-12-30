import { useState } from "react"; import { createRoot } from "react-dom/client"; import { LongReadN50NanoporeDialog } from "../../src/components/long-read-n50-nanopore-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><LongReadN50NanoporeDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);

import { useState } from "react"; import { createRoot } from "react-dom/client"; import { RibosomeProfilingRpkmDialog } from "../../src/components/ribosome-profiling-rpkm-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><RibosomeProfilingRpkmDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);

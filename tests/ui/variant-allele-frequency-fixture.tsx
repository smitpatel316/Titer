import { useState } from "react"; import { createRoot } from "react-dom/client"; import { VariantAlleleFrequencyPanel } from "../../src/components/variant-allele-frequency-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><VariantAlleleFrequencyPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);

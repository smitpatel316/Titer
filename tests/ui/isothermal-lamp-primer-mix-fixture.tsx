import { useState } from "react"; import { createRoot } from "react-dom/client"; import { IsothermalLampPrimerMixDialog } from "../../src/components/isothermal-lamp-primer-mix-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><IsothermalLampPrimerMixDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);

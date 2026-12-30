import { useState } from "react"; import { createRoot } from "react-dom/client"; import { CryostatSectionSlidePlanDialog } from "../../src/components/cryostat-section-slide-plan-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><CryostatSectionSlidePlanDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);

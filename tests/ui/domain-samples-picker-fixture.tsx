import { useState } from "react";
import { createRoot } from "react-dom/client";
import { DomainSamplesPicker } from "../../src/components/domain-samples-picker";

function Fixture() {
  const [opened, setOpened] = useState("none");
  return (
    <main>
      <DomainSamplesPicker
        onOpenSample={(s) => setOpened(s.filename)}
        onImportPrismFile={() => {}}
      />
      <p id="opened">{opened}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);

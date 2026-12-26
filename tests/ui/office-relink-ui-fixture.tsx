import { useState } from "react";
import { createRoot } from "react-dom/client";
import { OfficeRelinkDialog } from "../../src/components/office-relink-dialog";
import type { OfficeDocumentInspection } from "../../src/lib/office-relink";
import type { LocalGraphCandidate } from "../../src/lib/office-relink-plan";

const INSPECTION: OfficeDocumentInspection = {
  format: "docx",
  hasEmbeddedProject: true,
  manifest: {
    schema: 1,
    format: "docx",
    projectFile: "titer-project.hlx",
    graphs: [],
  },
  hashMismatches: ["word/media/image2.png"],
  graphs: [
    {
      imageIndex: 1,
      mediaPath: "word/media/image1.png",
      graphId: "g-1",
      title: "Dose Response",
      imageSha256: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    },
    {
      imageIndex: 2,
      mediaPath: "word/media/image2.png",
      graphId: "g-2",
      title: "Edited Externally",
      imageSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    },
    {
      imageIndex: 3,
      mediaPath: "word/media/image3.png",
      graphId: "g-3",
      title: "Missing Locally",
      imageSha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
    },
  ],
};

const LOCAL_GRAPHS: LocalGraphCandidate[] = [
  {
    id: "g-1",
    title: "Dose Response (Rev 2)",
    pngSha256: "1111111111111111111111111111111111111111111111111111111111111111",
  },
  {
    id: "g-2",
    title: "Edited Externally",
    pngSha256: "2222222222222222222222222222222222222222222222222222222222222222",
  },
];

function Fixture() {
  const [extracted, setExtracted] = useState(0);
  const [relinked, setRelinked] = useState("none");
  return (
    <main>
      <OfficeRelinkDialog
        open
        onClose={() => undefined}
        inspection={INSPECTION}
        localGraphs={LOCAL_GRAPHS}
        onExtractProject={() => setExtracted((n) => n + 1)}
        onRelinkSelected={(rows) => setRelinked(rows.map((r) => r.graphId ?? r.mediaPath).join(","))}
      />
      <p id="extracted">{String(extracted)}</p>
      <p id="relinked">{relinked}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);

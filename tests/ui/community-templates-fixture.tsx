import supportMd from "../../SUPPORT.md?raw";

document.getElementById("result")!.textContent = JSON.stringify({
  hasMigration: supportMd.includes("docs/migrating-from-prism.md"),
  hasRedacted: supportMd.includes("sanitized error log"),
  hasDiscussions: supportMd.includes("github.com/smitpatel316/Titer/discussions"),
});

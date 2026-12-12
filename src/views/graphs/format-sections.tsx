// What the Statistics, Data and Style sections of the Format panel hold for each
// graph (the other sections are the same for every graph, see format-panel.tsx).
// Each returns null when it has nothing for this graph, and the section is left out.
export { GROUPED_SOURCES, type SectionContext } from "./format-sections-shared";
export { LettersFormatControls, statisticsControls } from "./format-sections-stats";
export { dataControls } from "./format-sections-data";
export { styleControls } from "./format-sections-style";

// The v12.3 diagram-type catalog: every diagram type the pinned mermaid build
// documents, with the first-line keyword(s) that identify it.
//
// The keywords are the case-sensitive triggers verified against the real
// mermaid 12.3.0 detector registry (`mermaid.detectType`). `interactive`
// marks types with canvas editing; the rest render read-only.
// `builtin: false` (zenuml) means the 12.3 core no longer parses it, so the
// app treats such text as unknown even though the docs still list it.

export const DEFAULT_TYPE_ID = "flowchart";
const FOUR_DIRECTIONS = ["TB", "BT", "LR", "RL"];
const GITGRAPH_DIRECTIONS = ["TB", "LR"];

export const TYPES = [
  // ── Interactive on the canvas ───────────────────────────────────────
  {
    id: "flowchart",
    label: "Flowchart",
    keywords: ["flowchart", "graph"],
    interactive: true,
    directions: FOUR_DIRECTIONS,
    defaultDirection: "TB",
    directionAliases: { TD: "TB" },
    stub: "flowchart TD\n",
  },
  {
    id: "sequence",
    label: "Sequence",
    keywords: ["sequenceDiagram"],
    interactive: true,
    stub: "sequenceDiagram\n",
  },
  {
    id: "class",
    label: "Class",
    keywords: ["classDiagram", "classDiagram-v2"],
    interactive: true,
    directions: FOUR_DIRECTIONS,
    defaultDirection: "TB",
    stub: "classDiagram\n",
  },
  {
    id: "state",
    label: "State",
    keywords: ["stateDiagram", "stateDiagram-v2"],
    interactive: true,
    directions: FOUR_DIRECTIONS,
    defaultDirection: "TB",
    stub: "stateDiagram-v2\n",
  },
  {
    id: "er",
    label: "Entity-Relationship",
    keywords: ["erDiagram"],
    interactive: true,
    directions: FOUR_DIRECTIONS,
    defaultDirection: "TB",
    stub: "erDiagram\n",
  },
  {
    id: "block",
    label: "Block",
    keywords: ["block-beta", "block"],
    interactive: true,
    stub: "block-beta\n",
  },
  {
    id: "gitgraph",
    label: "Git Graph",
    keywords: ["gitGraph"],
    interactive: false,
    directions: GITGRAPH_DIRECTIONS,
    defaultDirection: "LR",
  },
  {
    id: "swimlane",
    label: "Swimlanes",
    keywords: ["swimlane-beta"],
    interactive: false,
  },
  {
    id: "journey",
    label: "User Journey",
    keywords: ["journey"],
    interactive: false,
  },
  { id: "gantt", label: "Gantt", keywords: ["gantt"], interactive: false },
  { id: "pie", label: "Pie", keywords: ["pie"], interactive: false },
  {
    id: "quadrant",
    label: "Quadrant",
    keywords: ["quadrantChart"],
    interactive: false,
  },
  {
    id: "requirement",
    label: "Requirement",
    keywords: ["requirementDiagram"],
    interactive: false,
  },
  {
    id: "usecase",
    label: "Use Case",
    keywords: ["usecase-beta"],
    interactive: false,
  },
  {
    id: "c4",
    label: "C4",
    keywords: [
      "C4Context",
      "C4Container",
      "C4Component",
      "C4Dynamic",
      "C4Deployment",
    ],
    interactive: false,
  },
  {
    id: "mindmap",
    label: "Mindmap",
    keywords: ["mindmap"],
    interactive: false,
  },
  {
    id: "timeline",
    label: "Timeline",
    keywords: ["timeline"],
    interactive: false,
  },
  {
    id: "zenuml",
    label: "ZenUML",
    keywords: ["zenuml"],
    interactive: false,
    builtin: false,
  },
  {
    id: "sankey",
    label: "Sankey",
    keywords: ["sankey-beta", "sankey"],
    interactive: false,
  },
  {
    id: "xychart",
    label: "XY Chart",
    keywords: ["xychart-beta", "xychart"],
    interactive: false,
  },
  { id: "packet", label: "Packet", keywords: ["packet"], interactive: false },
  { id: "kanban", label: "Kanban", keywords: ["kanban"], interactive: false },
  {
    id: "architecture",
    label: "Architecture",
    keywords: ["architecture"],
    interactive: false,
  },
  { id: "radar", label: "Radar", keywords: ["radar-beta"], interactive: false },
  {
    id: "eventmodeling",
    label: "Event Modeling",
    keywords: ["eventmodeling"],
    interactive: false,
  },
  {
    id: "treemap",
    label: "Treemap",
    keywords: ["treemap-beta", "treemap"],
    interactive: false,
  },
  { id: "venn", label: "Venn", keywords: ["venn-beta"], interactive: false },
  {
    id: "ishikawa",
    label: "Ishikawa",
    keywords: ["ishikawa"],
    interactive: false,
  },
  {
    id: "wardley",
    label: "Wardley Map",
    keywords: ["wardley-beta"],
    interactive: false,
  },
  {
    id: "cynefin",
    label: "Cynefin",
    keywords: ["cynefin-beta"],
    interactive: false,
  },
  {
    id: "treeview",
    label: "Tree View",
    keywords: ["treeView-beta"],
    interactive: false,
  },
  {
    id: "agentflow",
    label: "Agentflow",
    keywords: ["agentflow-beta"],
    interactive: false,
  },
];

const UNKNOWN_TYPE = Object.freeze({
  id: "unknown",
  label: "Unknown",
  keywords: [],
  interactive: false,
});

/** @returns {object} the catalog entry for a type id, or the frozen unknown entry. */
export function getType(id) {
  return TYPES.find((t) => t.id === id) ?? UNKNOWN_TYPE;
}

/**
 * Detect the diagram type from its text (first significant line), mirroring
 * the keyword rules of the pinned mermaid build.
 *
 * Blank lines, `%%` comment/directive lines, and a YAML frontmatter block
 * (`--- … ---`) are skipped before the first real line is inspected. Empty
 * text yields the default type (a new diagram is a flowchart).
 *
 * @param {string} text
 * @returns {{ id: string, label: string, interactive: boolean, builtin: boolean }}
 */
export function detectType(text) {
  const lines = String(text ?? "").split(/\r?\n/);
  let index = 0;

  // Skip a leading YAML frontmatter block.
  if (lines[0]?.trim() === "---") {
    const close = lines.slice(1).findIndex((line) => line.trim() === "---");
    index = close === -1 ? lines.length : 1 + close + 1;
  }

  for (; index < lines.length; index++) {
    const trimmed = lines[index].trim();
    if (trimmed === "" || trimmed.startsWith("%%")) continue;
    const keyword = trimmed.match(/^[^\s:]+/)?.[0] ?? "";
    const match = TYPES.find(
      (t) => t.builtin !== false && t.keywords.includes(keyword),
    );
    return match ?? UNKNOWN_TYPE;
  }

  return getType(DEFAULT_TYPE_ID);
}

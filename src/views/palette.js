// The palette panel: one draggable chip per palette item the current type's
// adapter offers. The drag side of the drop gesture lives here — the chip's
// dragstart writes the op to the dataTransfer, and the overlay (drop) reads
// it back.

export const OP_MIME = "application/x-mermaid-op";

const SVG_NS = "http://www.w3.org/2000/svg";

const GLYPHS = {
  rect: [["rect", { x: 3, y: 5, width: 18, height: 14, rx: 2 }]],
  rounded: [["rect", { x: 3, y: 5, width: 18, height: 14, rx: 6 }]],
  stadium: [["rect", { x: 2, y: 6, width: 20, height: 12, rx: 6 }]],
  circle: [["circle", { cx: 12, cy: 12, r: 8 }]],
  doublecircle: [
    ["circle", { cx: 12, cy: 12, r: 9 }],
    ["circle", { cx: 12, cy: 12, r: 6 }],
  ],
  diamond: [["polygon", { points: "12,2 22,12 12,22 2,12" }]],
  hexagon: [["polygon", { points: "6,3 18,3 22,12 18,21 6,21 2,12" }]],
  parallelogram: [["polygon", { points: "7,4 22,4 17,20 2,20" }]],
  trapezoid: [["polygon", { points: "6,4 18,4 22,20 2,20" }]],
  subroutine: [
    ["rect", { x: 3, y: 5, width: 18, height: 14, rx: 1 }],
    ["path", { d: "M7 5v14M17 5v14" }],
  ],
  cylinder: [
    ["path", { d: "M4 6c0-2 16-2 16 0v12c0 2-16 2-16 0z" }],
    ["path", { d: "M4 6c0 2 16 2 16 0M4 18c0-2 16-2 16 0" }],
  ],
  hCylinder: [["path", { d: "M5 4c-2 0-2 16 0 16h14c2 0 2-16 0-16zM5 4c2 0 2 16 0 16" }]],
  linedCylinder: [
    ["path", { d: "M4 6c0-2 16-2 16 0v12c0 2-16 2-16 0z" }],
    ["path", { d: "M4 6c0 2 16 2 16 0M4 10c0 2 16 2 16 0M4 14c0 2 16 2 16 0" }],
  ],
  flag: [["path", { d: "M5 21V3m1 1h13l-4 5 4 5H6" }]],
  bang: [["polygon", { points: "12,2 15,7 21,5 19,11 22,15 16,16 14,22 10,18 4,20 5,14 2,10 8,9" }]],
  browser: [
    ["rect", { x: 3, y: 4, width: 18, height: 16, rx: 2 }],
    ["path", { d: "M3 8h18M7 6h.01M10 6h.01M13 6h.01" }],
  ],
  bucket: [
    ["path", { d: "M5 8h14l-2 12H7zM8 8V6a4 4 0 0 1 8 0v2" }],
  ],
  notchRect: [["polygon", { points: "3,4 9,4 11,7 21,7 21,20 3,20" }]],
  cloud: [["path", { d: "M6 18h11a4 4 0 0 0 .4-8A6 6 0 0 0 6 9a4.5 4.5 0 0 0 0 9z" }]],
  hourglass: [["path", { d: "M5 3h14M5 21h14M7 3c0 5 10 6 10 9S7 16 7 21" }]],
  bolt: [["path", { d: "M13 2 5 13h6l-1 9 9-12h-6z" }]],
  brace: [["path", { d: "M17 3c-4 0-4 2-4 5v1c0 2-1 3-3 3 2 0 3 1 3 3v1c0 3 0 5 4 5" }]],
  braceRight: [["path", { d: "M7 3c4 0 4 2 4 5v1c0 2 1 3 3 3-2 0-3 1-3 3v1c0 3 0 5-4 5" }]],
  braces: [
    ["path", { d: "M9 3C6 3 6 5 6 8v1c0 2-1 3-3 3 2 0 3 1 3 3v1c0 3 0 5 3 5" }],
    ["path", { d: "M15 3c3 0 3 2 3 5v1c0 2 1 3 3 3-2 0-3 1-3 3v1c0 3 0 5-3 5" }],
  ],
  console: [
    ["rect", { x: 3, y: 4, width: 18, height: 16, rx: 2 }],
    ["path", { d: "M3 8h18M7 12l3 2-3 2m6 0h4" }],
  ],
  datastore: [
    ["rect", { x: 4, y: 4, width: 16, height: 16, rx: 1 }],
    ["path", { d: "M9 4v16m6-16v16" }],
  ],
  curvedTrap: [["path", { d: "M5 5h14l3 13H2z" }]],
  dividedRect: [
    ["rect", { x: 3, y: 4, width: 18, height: 16, rx: 1 }],
    ["path", { d: "M12 4v16" }],
  ],
  triangle: [["polygon", { points: "12,3 22,21 2,21" }]],
  folder: [["path", { d: "M3 6h7l2 3h9v11H3z" }]],
  windowPane: [
    ["rect", { x: 3, y: 4, width: 18, height: 16, rx: 1 }],
    ["path", { d: "M12 4v16M3 12h18" }],
  ],
  linedRect: [
    ["rect", { x: 3, y: 4, width: 18, height: 16, rx: 1 }],
    ["path", { d: "M7 8h10M7 12h10M7 16h10" }],
  ],
  notchPentagon: [["polygon", { points: "4,3 20,3 20,13 12,21 4,13 8,8" }]],
  bowRect: [["polygon", { points: "3,4 9,12 3,20 21,20 15,12 21,4" }]],
  stackedRect: [
    ["rect", { x: 7, y: 3, width: 14, height: 15, rx: 1 }],
    ["path", { d: "M4 6v15h14" }],
  ],
  odd: [["polygon", { points: "4,6 12,3 20,7 18,14 21,18 11,21 3,16 6,11" }]],
  smallCircle: [["circle", { cx: 12, cy: 12, r: 5 }]],
  framedCircle: [
    ["circle", { cx: 12, cy: 12, r: 9 }],
    ["path", { d: "M7 7h10v10H7z" }],
  ],
  crossCircle: [
    ["circle", { cx: 12, cy: 12, r: 8 }],
    ["path", { d: "M7 7l10 10m0-10L7 17" }],
  ],
  taggedRect: [
    ["path", { d: "M3 7h5l2-3h11v16H3z" }],
  ],
  document: [
    ["path", { d: "M5 3h9l5 5v13H5zM14 3v5h5M8 13h8M8 17h8" }],
  ],
  textBlock: [["path", { d: "M4 6h16M4 10h12M4 14h16M4 18h10" }]],
  actor: [
    ["circle", { cx: 12, cy: 7, r: 3 }],
    ["path", { d: "M5 21v-2a7 7 0 0 1 14 0v2M12 10v8" }],
  ],
  message: [["path", { d: "M3 12h16m-5-5 5 5-5 5" }]],
  note: [
    ["path", { d: "M5 3h9l5 5v13H5zM14 3v5h5" }],
    ["path", { d: "M8 13h8M8 17h8" }],
  ],
  class: [
    ["rect", { x: 3, y: 3, width: 18, height: 18, rx: 1 }],
    ["path", { d: "M3 9h18M3 14h18" }],
  ],
  entity: [
    ["rect", { x: 3, y: 3, width: 18, height: 18, rx: 1 }],
    ["path", { d: "M3 9h18M3 14h18M7 9v5" }],
  ],
  block: [
    ["rect", { x: 3, y: 4, width: 18, height: 16, rx: 1 }],
    ["path", { d: "M12 4v16M3 12h18" }],
  ],
  relationship: [
    ["circle", { cx: 4, cy: 12, r: 2 }],
    ["circle", { cx: 20, cy: 12, r: 2 }],
    ["path", { d: "M6 12h11m-4-4 4 4-4 4" }],
  ],
  state: [["rect", { x: 3, y: 5, width: 18, height: 14, rx: 7 }]],
  section: [
    ["rect", { x: 2, y: 4, width: 20, height: 16, rx: 2 }],
    ["rect", { x: 7, y: 9, width: 10, height: 7, rx: 1 }],
  ],
  subDiagram: [
    ["rect", { x: 3, y: 7, width: 12, height: 13, rx: 1 }],
    ["path", { d: "M8 4h12v13h-5" }],
  ],
};

const GLYPH_ALIASES = {
  "notch-rect": "notchRect",
  "h-cyl": "hCylinder",
  "lin-cyl": "linedCylinder",
  "curv-trap": "curvedTrap",
  "div-rect": "dividedRect",
  doc: "document",
  "win-pane": "windowPane",
  "f-circ": "smallCircle",
  "lin-doc": "document",
  "lin-rect": "linedRect",
  "notch-pent": "notchPentagon",
  "flip-tri": "triangle",
  "sl-rect": "parallelogram",
  "trap-t": "trapezoid",
  docs: "document",
  "st-rect": "stackedRect",
  person: "actor",
  hex: "hexagon",
  "trap-b": "trapezoid",
  rect: "rect",
  "sm-circ": "smallCircle",
  "dbl-circ": "doublecircle",
  "fr-circ": "framedCircle",
  "bow-rect": "bowRect",
  "fr-rect": "subroutine",
  "cross-circ": "crossCircle",
  "tag-doc": "document",
  "tag-rect": "taggedRect",
  text: "textBlock",
  diam: "diamond",
  cyl: "cylinder",
  "lean-r": "parallelogram",
  "lean-l": "parallelogram",
  fork: "section",
  brace: "brace",
  "brace-r": "braceRight",
  braces: "braces",
  cloud: "cloud",
  hourglass: "hourglass",
  bolt: "bolt",
  bang: "bang",
  browser: "browser",
  bucket: "bucket",
  console: "console",
  datastore: "datastore",
  delay: "rounded",
  tri: "triangle",
  folder: "folder",
  odd: "odd",
  stadium: "stadium",
  rounded: "rounded",
  flag: "flag",
  circle: "circle",
};

const OP_ICONS = {
  addParticipant: "actor",
  addMessage: "message",
  addNote: "note",
  addClass: "class",
  addRelationship: "relationship",
  addState: "state",
  addTransition: "relationship",
  addEntity: "entity",
};

function iconFor(item) {
  if (item.icon) return item.icon;
  if (item.op === "addOperation") {
    return item.kind === "subDiagram" ? "subDiagram" : item.kind;
  }
  return OP_ICONS[item.op] ?? "rect";
}

function createIcon(name) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "palette-item__svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const glyph = GLYPHS[name] ?? GLYPHS[GLYPH_ALIASES[name]] ?? GLYPHS.rect;
  for (const [tag, attributes] of glyph) {
    const shape = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attributes)) {
      shape.setAttribute(key, String(value));
    }
    svg.append(shape);
  }
  return svg;
}

/**
 * @param {{
 *   host: HTMLElement,
 *   items: Array<{op: string, label: string}>,
 * }} options
 */
export function createPalette({ host, items }) {
  const heading = host.querySelector("h2");
  const list = document.createElement("div");
  list.className = "palette-items";
  host.replaceChildren();
  if (heading) host.append(heading);
  host.append(list);
  setItems(items);

  function setItems(next) {
    list.replaceChildren();
    if (next.length === 0) {
      const empty = document.createElement("p");
      empty.className = "palette-empty";
      empty.textContent = "Nothing to add — use the text tab instead";
      list.append(empty);
      return;
    }
    for (const item of next) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "palette-item";
      chip.draggable = true;
      const iconName = iconFor(item);
      chip.dataset.icon = iconName;
      const icon = document.createElement("span");
      icon.className = "palette-item__icon";
      icon.append(createIcon(iconName));
      const label = document.createElement("span");
      label.className = "palette-item__label";
      label.textContent = item.label;
      chip.append(icon, label);
      chip.addEventListener("dragstart", (event) => {
        if (!event.dataTransfer) return;
        const payload = { op: item.op };
        if (item.kind !== undefined) payload.kind = item.kind;
        if (item.args && typeof item.args === "object") Object.assign(payload, item.args);
        event.dataTransfer.setData(OP_MIME, JSON.stringify(payload));
        event.dataTransfer.setData("text/plain", item.label);
      });
      list.append(chip);
    }
  }

  return { host, list, setItems };
}

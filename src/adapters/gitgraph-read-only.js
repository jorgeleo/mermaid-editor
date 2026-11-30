// Git Graph remains a render-only type, with its direction control supported.
// This small adapter deliberately has no editable elements or palette items.

const HEADER = /^([ \t]*gitGraph)(?:[ \t]+(TB|LR))?[ \t]*:/m;
const DIRECTIONS = new Set(["TB", "LR"]);

function parseLine(line) {
  const match = String(line).match(/^gitGraph(?:[ \t]+(TB|LR))?[ \t]*:/);
  return match ? { kind: "header", direction: match[1] ?? "LR" } : null;
}

function parse(text) {
  const match = String(text ?? "").match(HEADER);
  return { direction: match?.[2] ?? "LR", elements: [] };
}

function apply(text, operation) {
  const source = String(text ?? "");
  const direction = String(operation.direction ?? "").toUpperCase();
  if (operation.op !== "setDirection" || !DIRECTIONS.has(direction) || !HEADER.test(source)) {
    return source;
  }
  return source.replace(HEADER, (_line, header) => `${header} ${direction}:`);
}

export const gitgraphReadOnlyAdapter = {
  type: "gitgraph",
  parseLine,
  renderLine: (entry) => entry.raw,
  parse,
  apply,
  palette: () => [],
  properties: () => [],
  locate: () => null,
};

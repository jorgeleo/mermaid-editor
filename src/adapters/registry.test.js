import { describe, it, expect, beforeEach } from "vitest";
import {
  registerAdapter,
  getAdapter,
  capabilities,
  interactiveTypes,
  clearRegistry,
} from "./registry.js";
import { TYPES } from "../model/types.js";

// A complete fake adapter exercising the full adapter interface.
// It pretends to be the flowchart adapter (a Part 1 type) so the registry
// treats it as interactive.
const fakeFlowchart = {
  type: "flowchart",
  parseLine(line) {
    const m = line.match(/^box (\S+)$/);
    return m ? { kind: "box", id: m[1] } : null;
  },
  renderLine(entry) {
    return entry.kind === "box" ? `box ${entry.id}` : entry.raw;
  },
  parse(text) {
    return { lines: text.split("\n") };
  },
  apply(text, op) {
    if (op.op === "addBox") return text + `\nbox ${op.id}`;
    throw new Error(`unknown op ${op.op}`);
  },
  palette() {
    return [{ op: "addBox", label: "Box" }];
  },
  properties() {
    return [{ key: "id", label: "ID", kind: "text" }];
  },
  locate(svgRoot, id) {
    return svgRoot.querySelector(`[id="${id}"]`) ?? null;
  },
};

// The registry is a module-level map; reset it between tests.
beforeEach(() => clearRegistry());

describe("registry: registration and lookup", () => {
  it("returns a registered adapter by type", () => {
    registerAdapter(fakeFlowchart);
    expect(getAdapter("flowchart")).toBe(fakeFlowchart);
  });

  it("returns null for unregistered types", () => {
    expect(getAdapter("sequence")).toBeNull();
  });

  it("rejects adapters missing required interface members", () => {
    expect(() => registerAdapter({ type: "x" })).toThrow();
    expect(() => registerAdapter(null)).toThrow();
  });
});

describe("registry: capabilities", () => {
  it("a registered Part 1 type is interactive with palette and properties", () => {
    registerAdapter(fakeFlowchart);
    const caps = capabilities("flowchart");
    expect(caps.interactive).toBe(true);
    expect(caps.readOnly).toBe(false);
    expect(caps.adapter).toBe(fakeFlowchart);
    expect(caps.palette).toEqual([{ op: "addBox", label: "Box" }]);
    expect(caps.properties).toEqual([{ key: "id", label: "ID", kind: "text" }]);
  });

  it("a Part 1 type without an adapter yet is read-only (canvas-only)", () => {
    const caps = capabilities("sequence");
    expect(caps.interactive).toBe(false);
    expect(caps.palette).toEqual([]);
    expect(caps.properties).toEqual([]);
  });

  it("a deferred catalog type is read-only", () => {
    const caps = capabilities("gantt");
    expect(caps.interactive).toBe(false);
    expect(caps.readOnly).toBe(true);
    expect(caps.palette).toEqual([]);
    expect(caps.properties).toEqual([]);
    expect(caps.adapter).toBeNull();
  });

  it("a deferred type stays read-only even if an adapter is registered (Part 1 scope)", () => {
    registerAdapter({ ...fakeFlowchart, type: "gantt" });
    const caps = capabilities("gantt");
    expect(caps.interactive).toBe(false);
    expect(caps.palette).toEqual([]);
  });

  it("an unknown type (not in the catalog) is read-only", () => {
    const caps = capabilities("not-a-type");
    expect(caps.interactive).toBe(false);
    expect(caps.readOnly).toBe(true);
    expect(caps.palette).toEqual([]);
  });
});

describe("registry: catalog view", () => {
  it("interactiveTypes() lists exactly the Part 1 types that have adapters", () => {
    expect(interactiveTypes()).toEqual([]); // nothing registered yet
    registerAdapter(fakeFlowchart);
    expect(interactiveTypes()).toEqual(["flowchart"]);
  });

  it("keeps the full v12 catalog for type detection and marks 6 types interactive", () => {
    const caps = capabilities("flowchart");
    expect(caps.catalog?.label).toBe("Flowchart");
    expect(TYPES).toHaveLength(32);
    expect(TYPES.filter((t) => t.interactive)).toHaveLength(6);
  });
});

import { describe, expect, it } from "vitest";
import { gitgraphReadOnlyAdapter as adapter } from "./gitgraph-read-only.js";

describe("gitgraph read-only adapter", () => {
  it("reads the direction and defaults an omitted direction to LR", () => {
    expect(adapter.parse("gitGraph TB:\n  commit").direction).toBe("TB");
    expect(adapter.parse("gitGraph:\n  commit").direction).toBe("LR");
  });

  it("changes only the direction in the header and preserves the rest of the text", () => {
    const source = 'gitGraph LR:\r\n  commit id: "A"\r\n';
    expect(adapter.apply(source, { op: "setDirection", direction: "TB" }))
      .toBe('gitGraph TB:\r\n  commit id: "A"\r\n');
  });

  it("does not expose editable elements", () => {
    expect(adapter.palette()).toEqual([]);
    expect(adapter.properties()).toEqual([]);
    expect(adapter.parse("gitGraph LR:\n  commit").elements).toEqual([]);
    expect(adapter.locate(null, "C1")).toBeNull();
  });
});

import { describe, it, expect, beforeEach } from "vitest";
import { createPalette } from "./palette.js";

// The palette panel: one draggable chip per palette item. The drag side of
// the drop gesture lives here; the drop side is the overlay (task 9).

let host;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
});

describe("palette", () => {
  it("renders one chip per palette item with its label", () => {
    createPalette({
      host,
      items: [
        { op: "addNode", label: "Node" },
        { op: "addEdge", label: "Arrow" },
      ],
    });
    const chips = host.querySelectorAll(".palette-item");
    expect(chips).toHaveLength(2);
    expect(chips[0].textContent).toContain("Node");
    expect(chips[1].textContent).toContain("Arrow");
  });

  it("renders an empty-state message when there are no items", () => {
    createPalette({ host, items: [] });
    expect(host.querySelector(".palette-empty")?.textContent.length).toBeGreaterThan(0);
  });

  it("sets the op on the dataTransfer when a chip is dragged", () => {
    const data = {};
    createPalette({ host, items: [{ op: "addNode", label: "Node" }] });
    const chip = host.querySelector(".palette-item");
    expect(chip.draggable).toBe(true);
    const event = new Event("dragstart");
    event.dataTransfer = {
      setData: (type, value) => {
        data[type] = value;
      },
    };
    chip.dispatchEvent(event);
    const payload = JSON.parse(data["application/x-mermaid-op"]);
    expect(payload).toEqual({ op: "addNode" });
  });
});

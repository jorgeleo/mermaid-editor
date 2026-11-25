import { describe, it, expect } from "vitest";
import { Document, PAYLOAD_VERSION } from "./document.js";

describe("document: storage and payload", () => {
  it("starts empty as an Untitled draft", () => {
    const doc = new Document();
    expect(doc.text).toBe("");
    expect(doc.name).toBe("Untitled");
  });

  it("stores and returns text", () => {
    const doc = new Document();
    doc.setText("flowchart TD\n  A --> B");
    expect(doc.text).toBe("flowchart TD\n  A --> B");
  });

  it("renames itself", () => {
    const doc = new Document();
    doc.setName("My diagram");
    expect(doc.name).toBe("My diagram");
  });

  it("round-trips through the versioned payload", () => {
    const doc = new Document({ name: "My diagram" });
    doc.setText("flowchart TD\n  A --> B");

    const payload = doc.getPayload();
    expect(payload.version).toBe(PAYLOAD_VERSION);
    expect(payload).toEqual({
      version: 1,
      name: "My diagram",
      text: "flowchart TD\n  A --> B",
    });

    const restored = Document.fromPayload(payload);
    expect(restored.name).toBe("My diagram");
    expect(restored.text).toBe("flowchart TD\n  A --> B");
  });

  it("rejects payloads with an unknown version", () => {
    expect(() => Document.fromPayload({ version: 2, name: "x", text: "" })).toThrowError(/version/);
    expect(() => Document.fromPayload({ name: "x", text: "" })).toThrowError(/version/);
  });
});

describe("document: type and type change", () => {
  it("exposes the detected type", () => {
    const doc = new Document();
    doc.setText("sequenceDiagram\n  A->>B: hi");
    expect(doc.type).toBe("sequence");
  });

  it("defaults an empty document to flowchart", () => {
    expect(new Document().type).toBe("flowchart");
  });

  it("rejects an unconfirmed type change when the document has content", () => {
    const doc = new Document();
    doc.setText("sequenceDiagram\n  A->>B: hi");
    expect(() => doc.changeType({ type: "class" })).toThrowError(/confirm/i);
    expect(doc.text).toBe("sequenceDiagram\n  A->>B: hi"); // unchanged
  });

  it("applies a confirmed type change: content replaced by the new type's empty stub", () => {
    const doc = new Document();
    doc.setText("sequenceDiagram\n  A->>B: hi");
    doc.changeType({ type: "class", confirmed: true });
    expect(doc.type).toBe("class");
    expect(doc.text).toBe("classDiagram\n");
  });

  it("allows an unconfirmed type change on an empty document (nothing to discard)", () => {
    const doc = new Document();
    doc.changeType({ type: "er" });
    expect(doc.type).toBe("er");
    expect(doc.text).toBe("erDiagram\n");
  });

  it("treats a change to the current type as a no-op", () => {
    const doc = new Document();
    doc.setText("sequenceDiagram\n  A->>B: hi");
    doc.changeType({ type: "sequence" });
    expect(doc.text).toBe("sequenceDiagram\n  A->>B: hi");
  });

  it("rejects a type change to a deferred type (canvas editing is Part 1 only)", () => {
    const doc = new Document();
    expect(() => doc.changeType({ type: "gantt", confirmed: true })).toThrowError(/not available/i);
    expect(() => doc.changeType({ type: "no-such-type" })).toThrowError(/unknown diagram type/i);
  });

  it("notifies subscribers of text and type changes", () => {
    const doc = new Document();
    const changes = [];
    doc.subscribe((change) => changes.push(change.kind));
    doc.setText("flowchart TD");
    doc.changeType({ type: "er", confirmed: true });
    expect(changes).toEqual(["text", "text"]);
  });
});

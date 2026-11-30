import { describe, it, expect } from "vitest";
import { sequenceAdapter } from "./sequence.js";
import { roundTrip } from "./line.js";

const a = sequenceAdapter;

// ── parse ────────────────────────────────────────────────────────────────

describe("sequence: parse", () => {
  const SAMPLE = `sequenceDiagram
  participant Alice as User
  participant Bob
  Alice ->> Bob: hello
  Bob --x Alice: bye
  Note right of Alice: thinking
  loop every day
    Alice -> Bob: tick
  end
  activate Bob
  deactivate Bob
`;

  it("reads the header (and an optional title)", () => {
    expect(a.parse("sequenceDiagram\n  A -> B").header).toBe("sequenceDiagram");
    expect(a.parse("sequenceDiagram: my title\n  A -> B").title).toBe("my title");
  });

  it("parses declared participants, including an 'as' alias", () => {
    const { participants } = a.parse(SAMPLE);
    const byId = Object.fromEntries(participants.map((p) => [p.id, p]));
    expect(byId.Alice).toMatchObject({ label: "User", declared: true });
    expect(byId.Bob).toMatchObject({ label: "Bob", declared: true });
  });

  it("parses implicit actors referenced only by messages or notes", () => {
    const { participants } = a.parse("sequenceDiagram\n  Carol -> Dan: hi\n  note over Carol: c");
    const byId = Object.fromEntries(participants.map((p) => [p.id, p]));
    expect(byId.Carol).toMatchObject({ label: "Carol", declared: false });
    expect(byId.Dan).toMatchObject({ label: "Dan", declared: false });
  });

  it("parses messages with their arrow kind and label", () => {
    const { messages } = a.parse(SAMPLE);
    expect(messages[0]).toMatchObject({ from: "Alice", to: "Bob", arrow: "->>", text: "hello" });
    expect(messages[1]).toMatchObject({ from: "Bob", to: "Alice", arrow: "--x", text: "bye" });
    expect(messages[2]).toMatchObject({ from: "Alice", to: "Bob", arrow: "->", text: "tick" });
  });

  it("parses notes with placement and text", () => {
    const { notes } = a.parse(SAMPLE);
    expect(notes[0]).toMatchObject({ placement: "right of", anchor: "Alice", text: "thinking" });
  });

  it("parses a self-message (from === to)", () => {
    const { messages } = a.parse("sequenceDiagram\n  A -> A: loop");
    expect(messages[0]).toMatchObject({ from: "A", to: "A", text: "loop" });
  });

  it("assigns positional message/note ids matching the rendered data-id", () => {
    const text = `sequenceDiagram
  participant A
  participant B
  A -> B: one
  note over A: n
  activate B
  loop l
    A ->> B: two
  end
  deactivate B
`;
    const { messages, notes } = a.parse(text);
    expect(messages.map((m) => m.id)).toEqual(["i0", "i4"]);
    expect(notes.map((n) => n.id)).toEqual(["i1"]);
  });

  it("exposes participants, messages, and notes as canvas elements", () => {
    const { elements } = a.parse("sequenceDiagram\n  A -> B: hi");
    const kinds = elements.map((e) => e.kind).sort();
    expect(kinds).toEqual(["message", "participant", "participant"]);
  });
});

// ── pass-through round-trip ──────────────────────────────────────────────

describe("sequence: pass-through", () => {
  it("round-trips a full diagram byte-for-byte (box, title, link, comment, init)", () => {
    const TEXT = `sequenceDiagram
  participant A
  participant B as Buyer
  A -> B: pay
  B -->> A: ok
  note left of B: done
  box client
    participant C
  end
  title flow
  link A to B
  # a comment
  %%{init: {'theme':'dark'}}%%
`;
    expect(roundTrip(TEXT, a.parseLine, a.renderLine)).toBe(TEXT);
  });
});

// ── operations ───────────────────────────────────────────────────────────

describe("sequence: addParticipant", () => {
  it("adds a participant with a generated id when none is given", () => {
    const out = a.apply("sequenceDiagram\n", { op: "addParticipant" });
    expect(out).toMatch(/participant P\d+/);
  });

  it("uses the given id and writes an 'as' alias for a different label", () => {
    const out = a.apply("sequenceDiagram\n", { op: "addParticipant", id: "Carol", label: "Car" });
    expect(out).toContain("participant Carol as Car");
  });

  it("omits the alias when the label equals the id", () => {
    const out = a.apply("sequenceDiagram\n", { op: "addParticipant", id: "Carol", label: "Carol" });
    expect(out).toContain("participant Carol\n");
    expect(out).not.toContain("as");
  });

  it("suffixes a duplicate id to keep it unique", () => {
    const out = a.apply("sequenceDiagram\n  participant Alice", {
      op: "addParticipant",
      id: "Alice",
    });
    expect(out).toContain("participant Alice\n");
    expect(out).toMatch(/Alice\d+/);
  });
});

describe("sequence: addMessage / connect", () => {
  const TEXT = "sequenceDiagram\n  participant A\n  participant B";

  it("appends a message with the given arrow and text", () => {
    const out = a.apply(TEXT, { op: "addMessage", from: "A", to: "B", text: "hi" });
    expect(out).toContain("A ->> B: hi");
  });

  it("treats a canvas connect gesture as a message without text", () => {
    const out = a.apply(TEXT, { op: "connect", from: "A", to: "B" });
    expect(out).toContain("A ->> B");
    expect(out).not.toContain(":");
  });

  it("allows a self-message", () => {
    const out = a.apply(TEXT, { op: "addMessage", from: "A", to: "A", text: "tick" });
    expect(out).toContain("A ->> A: tick");
  });

  it("is a no-op when the identical message already exists", () => {
    const text = "sequenceDiagram\n  participant A\n  participant B\n  A ->> B: hi";
    expect(a.apply(text, { op: "addMessage", from: "A", to: "B", text: "hi" })).toBe(text);
  });
});

describe("sequence: remove", () => {
  const TEXT = `sequenceDiagram
  participant A
  participant B
  A -> B: one
  B -> A: two
  note over A: n
`;

  it("remove on a participant drops its declaration and every message referencing it", () => {
    const out = a.apply(TEXT, { op: "remove", id: "A" });
    expect(out).not.toContain("A");
    expect(out).toContain("participant B");
    expect(out).toContain("note over B"); // re-anchored to the survivor
  });

  it("remove on a message id drops only that line and re-indexes the rest", () => {
    const out = a.apply(TEXT, { op: "remove", id: "i0" });
    expect(out).not.toContain("one");
    expect(out).toContain("B -> A: two");
    const { messages } = a.parse(out);
    expect(messages.map((m) => m.id)).toEqual(["i0"]);
    expect(a.parse(out).notes[0].id).toBe("i1");
  });
});

describe("sequence: message / note / participant edits", () => {
  const MSG = "sequenceDiagram\n  A -> B: old";

  it("setMessageText rewrites the label of the addressed message", () => {
    const out = a.apply(MSG, { op: "setMessageText", id: "i0", text: "new" });
    expect(out).toContain("A -> B: new");
  });

  it("setMessageText with an empty value drops the label entirely", () => {
    const out = a.apply(MSG, { op: "setMessageText", id: "i0", text: "" });
    expect(out).toContain("A -> B");
    expect(out).not.toContain(":");
  });

  it("setArrow rewrites the arrow kind of the addressed message", () => {
    const out = a.apply(MSG, { op: "setArrow", id: "i0", arrow: "-->" });
    expect(out).toContain("A --> B: old");
  });

  it("setNoteText rewrites the note text", () => {
    const out = a.apply("sequenceDiagram\n  note over A: old", {
      op: "setNoteText",
      id: "i0",
      text: "new",
    });
    expect(out).toContain("note over A: new");
  });

  it("setParticipantLabel rewrites the 'as' alias (and drops it when cleared)", () => {
    const text = "sequenceDiagram\n  participant A as Old";
    expect(a.apply(text, { op: "setParticipantLabel", id: "A", label: "New" })).toContain(
      "participant A as New"
    );
    expect(a.apply(text, { op: "setParticipantLabel", id: "A", label: "" })).toBe(
      "sequenceDiagram\n  participant A"
    );
  });

  it("setProperty dispatches by key to the right target", () => {
    expect(
      a.apply(MSG, { op: "setProperty", id: "i0", key: "text", value: "x" })
    ).toContain("A -> B: x");
    expect(
      a.apply(MSG, { op: "setProperty", id: "i0", key: "arrow", value: "->>" })
    ).toContain("A ->> B: old");
    expect(
      a.apply("sequenceDiagram\n  note over A: old", { op: "setProperty", id: "i0", key: "text", value: "y" })
    ).toContain("note over A: y");
    expect(
      a.apply("sequenceDiagram\n  participant A as Old", { op: "setProperty", id: "A", key: "label", value: "Z" })
    ).toContain("participant A as Z");
  });
});

// ── palette / properties / locate ────────────────────────────────────────

describe("sequence: palette and properties", () => {
  it("offers Participant, Message, and Note palette items", () => {
    const ops = a.palette().map((item) => item.op);
    expect(ops).toEqual(expect.arrayContaining(["addParticipant", "addMessage", "addNote"]));
  });

  it("offers a label for participants, text + arrow for messages, text for notes", () => {
    expect(a.properties({ id: "A", kind: "participant" }).map((f) => f.key)).toEqual(["label"]);
    expect(a.properties({ id: "i0", kind: "message" }).map((f) => f.key)).toEqual([
      "text",
      "arrow",
    ]);
    expect(a.properties({ id: "i0", kind: "note" }).map((f) => f.key)).toEqual(["text"]);
    const arrowField = a.properties({ id: "i0", kind: "message" }).find((f) => f.key === "arrow");
    expect(arrowField.kind).toBe("select");
    expect(arrowField.options.length).toBeGreaterThan(2);
  });
});

describe("sequence: locate", () => {
  // Mirrors the real 12.3 output: the participant label group carries
  // data-id (and data-et), the life-line is a sibling, message segments
  // are <line data-et="message" data-id="iN">, notes are <g data-et="note">.
  function makeSvg() {
    return new DOMParser()
      .parseFromString(
        `<svg id="mermaid-1" xmlns="http://www.w3.org/2000/svg">
          <g>
            <line data-et="life-line" data-id="Alice"></line>
            <g data-et="participant" data-type="participant" data-id="Alice"></g>
          </g>
          <g>
            <line data-et="life-line" data-id="Bob"></line>
            <g data-et="participant" data-type="participant" data-id="Bob"></g>
          </g>
          <line data-et="message" data-id="i0" data-from="Alice" data-to="Bob" class="messageLine0"></line>
          <g data-et="note" data-id="i1"></g>
        </svg>`,
        "image/svg+xml"
      )
      .documentElement;
  }

  it("locates a participant on its label group (not the life-line)", () => {
    const svg = makeSvg();
    const el = a.locate(svg, "Alice");
    expect(el.getAttribute("data-et")).toBe("participant");
    expect(el.getAttribute("data-id")).toBe("Alice");
  });

  it("locates a message from its positional id", () => {
    const el = a.locate(makeSvg(), "i0");
    expect(el.getAttribute("data-et")).toBe("message");
    expect(el.getAttribute("data-from")).toBe("Alice");
  });

  it("locates a note from its positional id", () => {
    expect(a.locate(makeSvg(), "i1").getAttribute("data-et")).toBe("note");
  });

  it("returns null for unknown ids", () => {
    expect(a.locate(makeSvg(), "Zed")).toBeNull();
    expect(a.locate(makeSvg(), "i9")).toBeNull();
  });
});


describe("sub-diagram chip (ADR-0004)", () => {
  it("offers the Sub-diagram chip as the last palette item", () => {
    const items = a.palette();
    expect(items[items.length - 1]).toEqual({
      op: "addOperation",
      kind: "subDiagram",
      label: "Sub-diagram",
    });
  });

  it("appends an empty-name reference line on addOperation kind: subDiagram", () => {
    const next = a.apply('sequenceDiagram\n  A -> B: hi\n', { op: "addOperation", kind: "subDiagram" });
    expect(next).toBe('sequenceDiagram\n  A -> B: hi\n%% sub-diagram: ""\n');
  });

  it("appends a named reference line on addOperation kind: subDiagram", () => {
    const next = a.apply('sequenceDiagram\n  A -> B: hi\n', { op: "addOperation", kind: "subDiagram", name: "Alpha" });
    expect(next).toBe('sequenceDiagram\n  A -> B: hi\n%% sub-diagram: "Alpha"\n');
  });

  it("rewrites the reference line in place with setSubDiagramName", () => {
    const next = a.apply("sequenceDiagram\n  A -> B: hi\n%% sub-diagram: \"\"\n", {
      op: "setSubDiagramName",
      name: "",
      newName: "Beta",
    });
    expect(next).toBe("sequenceDiagram\n  A -> B: hi\n%% sub-diagram: \"Beta\"\n");
  });
});

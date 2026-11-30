import { describe, it, expect, beforeEach } from "vitest";
import { createShell } from "./shell.js";

let root;

beforeEach(() => {
  root = document.createElement("div");
  root.id = "app";
  document.body.appendChild(root);
});

describe("shell", () => {
  it("shows and updates the product-and-diagram heading", () => {
    const shell = createShell(root);
    const title = root.querySelector('[data-role="app-title"]');

    expect(title.textContent).toBe("Mermaid Sketcher - Untitled");
    shell.setDiagramName("Architecture");
    expect(title.textContent).toBe("Mermaid Sketcher - Architecture");
  });

  it("mounts the two tabs (canvas and text) with canvas active by default", () => {
    const shell = createShell(root);
    const buttons = [...root.querySelectorAll("button[data-tab]")];
    expect(buttons.map((b) => b.dataset.tab)).toEqual(["canvas", "text"]);
    const canvasBtn = root.querySelector("button[data-tab='canvas']");
    const textBtn = root.querySelector("button[data-tab='text']");
    expect(canvasBtn.classList.contains("active")).toBe(true);
    expect(textBtn.classList.contains("active")).toBe(false);
  });

  it("switches between the canvas and text panels", () => {
    const shell = createShell(root);
    shell.switchTab("text");
    expect(root.querySelector("[data-tab-panel='canvas']").classList.contains("hidden")).toBe(true);
    expect(root.querySelector("[data-tab-panel='text']").classList.contains("hidden")).toBe(false);
    shell.switchTab("canvas");
    expect(root.querySelector("[data-tab-panel='canvas']").classList.contains("hidden")).toBe(false);
    expect(root.querySelector("[data-tab-panel='text']").classList.contains("hidden")).toBe(true);
  });

  it("mounts a hidden back-to-parent button by default", () => {
    createShell(root);
    const button = root.querySelector('[data-role="back-button"]');
    expect(button).not.toBeNull();
    expect(button.classList.contains("hidden")).toBe(true);
    expect(button.getAttribute("type")).toBe("button");
  });

  it("renders the top toolbar with New / Clear / Save / Import / Export / Library buttons", () => {
    createShell(root);
    const toolbar = root.querySelector('[data-role="toolbar"]');
    expect(toolbar).not.toBeNull();
    const buttons = [...toolbar.querySelectorAll("button[data-action]")];
    expect(buttons.map((b) => b.dataset.action)).toEqual(["new", "clear", "save", "import", "export", "library"]);
    for (const button of buttons) {
      expect(button.getAttribute("type")).toBe("button");
    }
  });

  it("provides a type-control slot inside the top toolbar", () => {
    const shell = createShell(root);
    expect(shell.toolbar.root.contains(shell.toolbar.typeHost)).toBe(true);
  });

  it("renders every toolbar button enabled", () => {
    createShell(root);
    for (const action of ["new", "clear", "save", "import", "export", "library"]) {
      const button = root.querySelector(`button[data-action="${action}"]`);
      expect(button, action).not.toBeNull();
      expect(button.disabled, action).toBe(false);
    }
  });

  it("renders the right-hand sidebar with palette + properties in one aside", () => {
    createShell(root);
    const sidebar = root.querySelector('[data-panel="sidebar"]');
    expect(sidebar).not.toBeNull();
    expect(sidebar.querySelector('[data-panel="palette"]')).not.toBeNull();
    expect(sidebar.querySelector('[data-panel="properties"]')).not.toBeNull();
  });

  it("does not mount the library as a persistent aside", () => {
    createShell(root);
    expect(root.querySelector('[data-panel="library"]')).toBeNull();
  });

  it("keeps the canvas/text tabs below the toolbar", () => {
    createShell(root);
    const toolbar = root.querySelector('[data-role="toolbar"]');
    const tabs = root.querySelector(".tabs");
    expect(toolbar).not.toBeNull();
    expect(tabs).not.toBeNull();
    expect(toolbar.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("mounts the export modal hidden, with a text slot, warnings slot, copy button and close button", () => {
    createShell(root);
    const modal = root.querySelector('[data-role="export-modal"]');
    expect(modal).not.toBeNull();
    expect(modal.classList.contains("hidden")).toBe(true);
    expect(modal.querySelector('[data-role="export-modal-close"]')).not.toBeNull();
    expect(modal.querySelector('[data-role="export-text"]')).not.toBeNull();
    expect(modal.querySelector('[data-role="export-warnings"]')).not.toBeNull();
    expect(modal.querySelector('[data-role="export-copy"]')).not.toBeNull();
  });

  it("mounts the library modal hidden, with a close button and a body slot", () => {
    createShell(root);
    const modal = root.querySelector('[data-role="modal"]');
    expect(modal).not.toBeNull();
    expect(modal.classList.contains("hidden")).toBe(true);
    expect(modal.querySelector('[data-role="modal-close"]')).not.toBeNull();
    expect(modal.querySelector('[data-role="modal-body"]')).not.toBeNull();
    expect(modal.dataset.open).toBeUndefined();
    expect(root.querySelector('[data-role="error-notice"]')).toBeNull();
  });

  it("renders a visible error notice without crashing", () => {
    const shell = createShell(root);
    shell.showError("Something went wrong");
    const notice = root.querySelector("[data-role='error-notice']");
    expect(notice).not.toBeNull();
    expect(notice.textContent).toContain("Something went wrong");
  });
});

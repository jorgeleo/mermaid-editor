import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMarkdownDialog } from "./markdown-dialog.js";

let host;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
});

describe("markdown import/export dialog", () => {
  it("opens import with an empty editor every time and submits the pasted document", () => {
    const onImport = vi.fn();
    const view = createMarkdownDialog({ host, onImport });

    view.showImport();
    const editor = host.querySelector('[data-role="markdown-import-text"]');
    expect(editor.value).toBe("");
    editor.value = "# Diagram";
    host.querySelector('[data-role="markdown-import-submit"]').click();
    expect(onImport).toHaveBeenCalledWith("# Diagram");

    view.showImport();
    expect(editor.value).toBe("");
  });

  it("displays exported Markdown and any unresolved-link warnings", () => {
    const view = createMarkdownDialog({ host });
    view.showExport("# Parent\n", ['missing linked diagram "Child"']);

    expect(host.querySelector('[data-role="markdown-export-text"]').value).toBe("# Parent\n");
    expect(host.querySelector('[data-role="markdown-export-text"]').readOnly).toBe(true);
    expect(host.querySelector('[data-role="markdown-export-warnings"]').textContent).toContain("Child");
    expect(host.querySelector('[data-role="markdown-import-panel"]').classList.contains("hidden")).toBe(true);
    expect(host.querySelector('[data-role="markdown-export-panel"]').classList.contains("hidden")).toBe(false);
  });
});

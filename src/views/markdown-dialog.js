// Paste-based Markdown import and generated Markdown export dialogs.

function element(tag, attributes = {}, text = "") {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (key === "class") node.className = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else node.setAttribute(key, value);
  }
  if (text) node.textContent = text;
  return node;
}

/** @param {{host: HTMLElement, onImport?: (markdown: string) => void}} options */
export function createMarkdownDialog({ host, onImport }) {
  const root = element("div", { class: "markdown-dialog hidden", dataset: { role: "markdown-dialog" } });

  const importPanel = element("section", { dataset: { role: "markdown-import-panel" } });
  const importHelp = element("p", { class: "markdown-dialog__help" },
    "Paste a Markdown document. Only Mermaid code blocks are imported; all other text is ignored.");
  const importEditor = element("textarea", {
    class: "markdown-dialog__editor",
    dataset: { role: "markdown-import-text" },
    "aria-label": "Markdown to import",
    placeholder: "Paste Markdown containing headings and Mermaid code blocks…",
    spellcheck: "false",
  });
  const importStatus = element("p", { class: "markdown-dialog__status", dataset: { role: "markdown-import-status" } });
  const importActions = element("div", { class: "markdown-dialog__actions" });
  const importButton = element("button", {
    class: "toolbar-button",
    type: "button",
    dataset: { role: "markdown-import-submit" },
  }, "Import to Library");
  importActions.append(importButton);
  importPanel.append(importHelp, importEditor, importActions, importStatus);

  const exportPanel = element("section", { class: "hidden", dataset: { role: "markdown-export-panel" } });
  const exportWarnings = element("div", { class: "markdown-dialog__warnings", dataset: { role: "markdown-export-warnings" } });
  const exportEditor = element("textarea", {
    class: "markdown-dialog__editor",
    dataset: { role: "markdown-export-text" },
    "aria-label": "Exported Markdown",
    readonly: "",
    spellcheck: "false",
  });
  exportPanel.append(exportWarnings, exportEditor);
  root.append(importPanel, exportPanel);
  host.append(root);

  importButton.addEventListener("click", () => onImport?.(importEditor.value));

  function showImport() {
    root.classList.remove("hidden");
    importPanel.classList.remove("hidden");
    exportPanel.classList.add("hidden");
    importEditor.value = "";
    importStatus.textContent = "";
    importEditor.focus();
  }

  function showExport(markdown, warnings = []) {
    root.classList.remove("hidden");
    importPanel.classList.add("hidden");
    exportPanel.classList.remove("hidden");
    exportEditor.value = String(markdown ?? "");
    exportWarnings.textContent = warnings.join("\n");
  }

  function hide() {
    root.classList.add("hidden");
  }

  function setImportStatus(message) {
    importStatus.textContent = String(message ?? "");
  }

  return { root, showImport, showExport, hide, setImportStatus };
}

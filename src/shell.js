// App shell: the static frame of the editor — tabs, panels, error notice.
// Views (canvas, text, palette, properties, library) mount into the panels
// that this shell creates. No type-specific logic lives here.

const TABS = ["canvas", "text"];

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
    else if (value !== null && value !== undefined) node.setAttribute(key, value);
  }
  for (const child of children) {
    if (child == null) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

/**
 * Build the shell into `root`.
 * @param {HTMLElement} root - the mount point (the #app element).
 * @returns {{ root: HTMLElement, tabButtons: Map<string, HTMLButtonElement>,
 *             panels: Map<string, HTMLElement>, switchTab: (string) => void,
 *             showError: (string) => void, clearError: () => void,
 *             backButton: HTMLButtonElement,
 *             title: HTMLElement,
 *             toolbar: { root: HTMLElement, buttons: Map<string, HTMLButtonElement>, typeHost: HTMLElement },
 *             main: { canvasPanel: HTMLElement, textPanel: HTMLElement },
 *             sidebar: { root: HTMLElement },
 *             modal: { root: HTMLElement, backdrop: HTMLElement, closeButton: HTMLButtonElement, body: HTMLElement, status: HTMLElement },
 *             exportModal: { root: HTMLElement, backdrop: HTMLElement, closeButton: HTMLButtonElement, text: HTMLElement, warnings: HTMLElement, copyButton: HTMLButtonElement } }}
 */
export function createShell(root) {
  root.replaceChildren();

  // ── product header + top toolbar ─────────────────────────────────────
  const appHeader = el("header", { class: "app-header", dataset: { role: "app-header" } });
  const title = el("h1", { class: "app-title", dataset: { role: "app-title" } }, "Mermaid Sketcher - Untitled");
  const toolbar = el("div", {
    class: "toolbar",
    role: "toolbar",
    "aria-label": "Diagram actions",
    dataset: { role: "toolbar" },
  });
  const toolbarActions = el("div", { class: "toolbar__actions" });
  const toolbarButtons = new Map();
  for (const action of ["new", "clear", "save", "import", "export", "library"]) {
    const button = el("button", {
      class: "toolbar-button",
      type: "button",
      dataset: { action },
    }, action[0].toUpperCase() + action.slice(1));
    toolbarButtons.set(action, button);
    toolbarActions.append(button);
  }
  const typeHost = el("div", { class: "toolbar__type", dataset: { role: "toolbar-type" } });
  toolbar.append(toolbarActions, typeHost);
  appHeader.append(title, toolbar);

  // ── tabs (below the toolbar) ─────────────────────────────────────────
  const backButton = el("button", {
    class: "back-button hidden",
    dataset: { role: "back-button" },
    type: "button",
  }, "← Back to parent");

  const tabButtons = new Map();
  const tablistInner = el("div", { class: "tablist", role: "tablist" });
  for (const name of TABS) {
    const button = el("button", { class: "tab", role: "tab", dataset: { tab: name } },
      name === "canvas" ? "Diagram" : "Text");
    tabButtons.set(name, button);
    tablistInner.append(button);
  }
  const tabs = el("div", { class: "tabs" }, backButton, tablistInner);

  // ── main editing area ────────────────────────────────────────────────
  const canvasPanel = el("section", { class: "tab-panel", dataset: { tabPanel: "canvas" } },
    el("div", { class: "error-banner hidden", dataset: { role: "error-banner" } }),
    el("div", { class: "canvas-host", dataset: { role: "canvas-host" } }));
  const textPanel = el("section", { class: "tab-panel hidden", dataset: { tabPanel: "text" } },
    el("div", { class: "error-banner hidden", dataset: { role: "error-banner" } }),
    el("div", { class: "text-host", dataset: { role: "text-host" } }));

  // ── right-hand sidebar (palette + properties in one aside) ───────────
  const sidebar = el("aside", { class: "sidebar", dataset: { panel: "sidebar" } });
  const palette = el("div", { class: "panel palette", dataset: { panel: "palette" } },
    el("h2", {}, "Elements"));
  const properties = el("div", { class: "panel properties", dataset: { panel: "properties" } },
    el("h2", {}, "Properties"));
  sidebar.append(palette, properties);

  // ── library modal (hidden until the Library button is clicked) ────────
  const modalBody = el("div", { class: "modal__body", dataset: { role: "modal-body" } });
  const modalStatus = el("div", {
    class: "modal__status",
    dataset: { role: "library-status" },
  });
  const modalPanel = el("div", {
    class: "modal__panel",
    role: "dialog",
    "aria-modal": "true",
    "aria-label": "Library",
  }, el("header", { class: "modal__header" },
    el("h2", {}, "Library"),
    el("button", {
      class: "modal__close",
      type: "button",
      dataset: { role: "modal-close" },
    }, "Close")),
    modalStatus,
    modalBody);
  const modal = el("div", {
    class: "modal hidden",
    dataset: { role: "modal" },
  }, el("div", {
    class: "modal__backdrop",
    dataset: { role: "modal-backdrop" },
  }), modalPanel);

  root.append(appHeader, tabs, canvasPanel, textPanel, sidebar, modal);

  function setDiagramName(name) {
    title.textContent = `Mermaid Sketcher - ${String(name || "Untitled")}`;
  }

  function switchTab(name) {
    for (const [tab, button] of tabButtons) {
      button.classList.toggle("active", tab === name);
      button.setAttribute("aria-selected", String(tab === name));
    }
    for (const [tab, panel] of Object.entries({ canvas: canvasPanel, text: textPanel })) {
      panel.classList.toggle("hidden", tab !== name);
    }
  }

  for (const [name, button] of tabButtons) {
    button.addEventListener("click", () => switchTab(name));
  }
  switchTab("canvas");

  let errorNotice = null;

  function showError(message) {
    if (!errorNotice) {
      errorNotice = el("div", { class: "error-notice", role: "alert", dataset: { role: "error-notice" } });
      root.prepend(errorNotice);
    }
    errorNotice.textContent = String(message);
    errorNotice.classList.remove("hidden");
  }

  function clearError() {
    if (errorNotice) {
      errorNotice.classList.add("hidden");
      errorNotice.textContent = "";
    }
  }

  // ── export modal (hidden until the Export button is clicked) ─────────
  const exportText = el("pre", { class: "export-modal__text", dataset: { role: "export-text" } }, "");
  const exportWarnings = el("div", { class: "export-modal__warnings", dataset: { role: "export-warnings" } });
  const exportCopy = el("button", {
    class: "modal__close export-modal__copy",
    type: "button",
    dataset: { role: "export-copy" },
  }, "Copy to clipboard");
  const exportPanel = el("div", {
    class: "modal__panel export-modal",
    role: "dialog",
    "aria-modal": "true",
    "aria-label": "Export",
  }, el("header", { class: "modal__header" },
    el("h2", {}, "Export"),
    el("button", {
      class: "modal__close",
      type: "button",
      dataset: { role: "export-modal-close" },
    }, "Close")),
    el("div", { class: "modal__body export-modal__body" },
      exportWarnings,
      exportText,
      el("div", { class: "export-modal__actions" }, exportCopy)));
  const exportModal = el("div", {
    class: "modal hidden",
    dataset: { role: "export-modal" },
  }, el("div", {
    class: "modal__backdrop",
    dataset: { role: "export-modal-backdrop" },
  }), exportPanel);

  root.append(exportModal);

  return {
    root,
    tabButtons,
    switchTab,
    showError,
    clearError,
    backButton,
    setDiagramName,
    title,
    toolbar: { root: toolbar, buttons: toolbarButtons, typeHost },
    main: { canvasPanel, textPanel },
    sidebar: { root: sidebar },
    modal: {
      root: modal,
      backdrop: modal.querySelector('[data-role="modal-backdrop"]'),
      closeButton: modal.querySelector('[data-role="modal-close"]'),
      body: modalBody,
      status: modalStatus,
    },
    exportModal: {
      root: exportModal,
      backdrop: exportModal.querySelector('[data-role="export-modal-backdrop"]'),
      closeButton: exportModal.querySelector('[data-role="export-modal-close"]'),
      text: exportText,
      warnings: exportWarnings,
      copyButton: exportCopy,
    },
  };
}

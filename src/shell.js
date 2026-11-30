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
 *             title: HTMLElement,
 *             toolbar: { root: HTMLElement, buttons: Map<string, HTMLButtonElement>, typeHost: HTMLElement },
 *             main: { canvasPanel: HTMLElement, textPanel: HTMLElement },
 *             sidebar: { root: HTMLElement },
 *             modal: { root: HTMLElement, backdrop: HTMLElement, closeButton: HTMLButtonElement,
 *                      body: HTMLElement, title: HTMLElement, setTitle: (string) => void }}}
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
  const tabButtons = new Map();
  const tablistInner = el("div", { class: "tablist", role: "tablist" });
  for (const name of TABS) {
    const button = el("button", { class: "tab", role: "tab", dataset: { tab: name } },
      name === "canvas" ? "Diagram" : "Text");
    tabButtons.set(name, button);
    tablistInner.append(button);
  }
  const tabs = el("div", { class: "tabs" }, tablistInner);

  // ── main editing area ────────────────────────────────────────────────
  const canvasPanel = el("section", { class: "tab-panel", dataset: { tabPanel: "canvas" } },
    el("div", { class: "canvas-host", dataset: { role: "canvas-host" } }));
  const textPanel = el("section", { class: "tab-panel hidden", dataset: { tabPanel: "text" } },
    el("div", { class: "text-host", dataset: { role: "text-host" } }));

  // ── right-hand sidebar (palette + properties in one aside) ───────────
  const sidebar = el("aside", { class: "sidebar", dataset: { panel: "sidebar" } });
  const palette = el("div", { class: "panel palette", dataset: { panel: "palette" } },
    el("h2", {}, "Elements"));
  const properties = el("div", { class: "panel properties", dataset: { panel: "properties" } },
    el("h2", {}, "Properties"));
  const errorBanner = el("div", {
    class: "error-banner hidden",
    role: "alert",
    dataset: { role: "error-banner" },
  });
  sidebar.append(palette, properties, errorBanner);

  // ── library modal (hidden until the Library button is clicked) ────────
  const modalBody = el("div", { class: "modal__body", dataset: { role: "modal-body" } });
  const modalTitle = el("h2", { dataset: { role: "modal-title" } }, "Library");
  const modalPanel = el("div", {
    class: "modal__panel",
    role: "dialog",
    "aria-modal": "true",
    "aria-label": "Library",
  }, el("header", { class: "modal__header" },
    modalTitle,
    el("button", {
      class: "modal__close",
      type: "button",
      dataset: { role: "modal-close" },
    }, "Close")),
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

  function setModalTitle(value) {
    const titleText = String(value ?? "Library");
    modalTitle.textContent = titleText;
    modalPanel.setAttribute("aria-label", titleText);
  }

  return {
    root,
    tabButtons,
    switchTab,
    showError,
    clearError,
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
      title: modalTitle,
      setTitle: setModalTitle,
    },
  };
}

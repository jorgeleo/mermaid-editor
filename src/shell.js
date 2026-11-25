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
 *             showError: (string) => void, clearError: () => void }}
 */
export function createShell(root) {
  root.replaceChildren();

  const tabButtons = new Map();
  const tablist = el("div", { class: "tabs", role: "tablist" });
  for (const name of TABS) {
    const button = el("button", { class: "tab", role: "tab", dataset: { tab: name } },
      name === "canvas" ? "Diagram" : "Text");
    tabButtons.set(name, button);
    tablist.append(button);
  }

  const canvasPanel = el("section", { class: "tab-panel", dataset: { tabPanel: "canvas" } },
    el("div", { class: "error-banner hidden", dataset: { role: "error-banner" } }),
    el("div", { class: "canvas-host", dataset: { role: "canvas-host" } }));
  const textPanel = el("section", { class: "tab-panel hidden", dataset: { tabPanel: "text" } },
    el("div", { class: "error-banner hidden", dataset: { role: "error-banner" } }),
    el("div", { class: "text-host", dataset: { role: "text-host" } }));

  const palette = el("aside", { class: "panel palette", dataset: { panel: "palette" } },
    el("h2", {}, "Elements"));
  const properties = el("aside", { class: "panel properties", dataset: { panel: "properties" } },
    el("h2", {}, "Properties"));
  const library = el("aside", { class: "panel library", dataset: { panel: "library" } },
    el("h2", {}, "Library"));

  root.append(tablist, canvasPanel, textPanel, palette, properties, library);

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

  return { root, tabButtons, switchTab, showError, clearError };
}

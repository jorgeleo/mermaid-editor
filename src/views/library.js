// Library panel: the named diagram library on top of the persistence module.
//
// Flows:
//   - list saved diagrams (most recent first);
//   - save the current document (name field; a taken name asks to overwrite);
//   - load a saved diagram into the workspace;
//   - new empty document;
//   - rename (inline, conflict-checked) and delete (with confirmation).
//
// The view is a thin UI over the persistence module: every mutation goes
// through it, and errors are surfaced in the status line instead of thrown.

/**
 * @param {{
 *   host: HTMLElement,
 *   persistence: import("../model/persistence.js").Persistence,
 *   getDocument: () => import("../model/document.js").Document,
 *   onLoaded?: (document: import("../model/document.js").Document) => void,
 *   onRenamed?: (from: string, to: string) => void,
 *   onNew?: () => void,
 *   confirm?: (message: string) => boolean,
 * }} options
 */
export function createLibraryView({
  host,
  persistence,
  getDocument,
  onLoaded,
  onRenamed,
  onNew,
  confirm = (message) => window.confirm(message),
}) {
  const root = document.createElement("div");
  root.className = "library";

  // ── save / new form ──────────────────────────────────────────────────

  const form = document.createElement("div");
  form.className = "library-form";
  const nameInput = document.createElement("input");
  nameInput.dataset.role = "library-name";
  nameInput.placeholder = "Diagram name";
  const saveButton = document.createElement("button");
  saveButton.dataset.role = "library-save";
  saveButton.textContent = "Save";
  const newButton = document.createElement("button");
  newButton.dataset.role = "library-new";
  newButton.textContent = "New";
  form.append(nameInput, saveButton, newButton);

  const status = document.createElement("p");
  status.dataset.role = "library-status";
  status.className = "library-status";

  const list = document.createElement("ul");
  list.dataset.role = "library-list";

  root.append(form, status, list);
  host.append(root);

  function setStatus(message) {
    status.textContent = message;
  }

  // ── listing ──────────────────────────────────────────────────────────

  function refresh() {
    list.replaceChildren();
    for (const entry of persistence.list()) {
      const row = document.createElement("li");
      row.dataset.role = "library-row";
      row.dataset.name = entry.name;

      const name = document.createElement("span");
      name.className = "library-row-name";
      name.textContent = entry.name;
      row.append(name);

      const loadButton = document.createElement("button");
      loadButton.dataset.action = "load";
      loadButton.textContent = "Load";
      loadButton.addEventListener("click", () => load(entry.name));

      const renameButton = document.createElement("button");
      renameButton.dataset.action = "rename";
      renameButton.textContent = "Rename";
      renameButton.addEventListener("click", () => startRename(entry.name));

      const deleteButton = document.createElement("button");
      deleteButton.dataset.action = "delete";
      deleteButton.textContent = "Delete";
      deleteButton.addEventListener("click", () => remove(entry.name));

      row.append(loadButton, renameButton, deleteButton);
      list.append(row);
    }
  }

  // ── save ─────────────────────────────────────────────────────────────

  function save() {
    const name = nameInput.value.trim();
    try {
      try {
        persistence.save({ name, document: getDocument() });
      } catch (error) {
        if (!/already exists/i.test(error.message)) throw error;
        if (!confirm(`A diagram named "${name}" already exists. Overwrite it?`)) {
          setStatus("Not saved — the name is taken");
          return;
        }
        persistence.save({ name, document: getDocument(), overwrite: true });
      }
      setStatus(`Saved "${name}"`);
      refresh();
    } catch (error) {
      setStatus(error.message);
    }
  }

  saveButton.addEventListener("click", save);

  newButton.addEventListener("click", () => {
    onNew?.();
    nameInput.value = "";
    setStatus("");
  });

  // ── load ─────────────────────────────────────────────────────────────

  function load(name) {
    try {
      const doc = persistence.load(name);
      if (!doc) {
        setStatus(`No diagram named "${name}"`);
        return;
      }
      setStatus(`Loaded "${name}"`);
      onLoaded?.(doc);
      refresh();
    } catch (error) {
      setStatus(error.message);
    }
  }

  // ── rename ───────────────────────────────────────────────────────────

  function startRename(name) {
    // One rename at a time: replace the row's name with an input.
    list.querySelectorAll('[data-role="library-rename-input"]').forEach((el) => el.remove());
    const row = list.querySelector(`[data-role="library-row"][data-name="${CSS.escape(name)}"]`);
    if (!row) return;
    const label = row.querySelector(".library-row-name");
    if (!label) return;

    const input = document.createElement("input");
    input.dataset.role = "library-rename-input";
    input.value = name;
    label.replaceWith(input);

    let settled = false;
    input.addEventListener("change", () => {
      if (settled) return;
      settled = true;
      const next = input.value.trim();
      try {
        persistence.rename(name, next);
        setStatus(`Renamed to "${next}"`);
        onRenamed?.(name, next);
      } catch (error) {
        setStatus(error.message);
      }
      refresh();
    });
    input.focus();
  }

  // ── delete ───────────────────────────────────────────────────────────

  function remove(name) {
    if (!confirm(`Delete "${name}"? This cannot be undone.`)) {
      setStatus("Delete cancelled");
      return;
    }
    try {
      persistence.delete(name);
      setStatus(`Deleted "${name}"`);
    } catch (error) {
      setStatus(error.message);
    }
    refresh();
  }

  // Prefill the name field with the current document's name.
  nameInput.value = getDocument().name ?? "";
  refresh();

  return { root, refresh, setStatus };
}

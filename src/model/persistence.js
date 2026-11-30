// Persistence: the named diagram library plus the autosaved draft, stored as
// one versioned JSON payload in localStorage.
//
// The shipped app uses window.localStorage; tests inject any object with the
// Storage interface (see test/setup/storage-shim.js). When storage fails
// (quota, unavailable), the module degrades to an in-memory copy and reports
// warnings through `warn` so the UI can surface them.

import { Document } from "./document.js";

const STORE_KEY = "mermaid-editor/v1";
export const STORE_VERSION = 1;

const EMPTY_STORE = { version: STORE_VERSION, named: {}, draft: null };

/**
 * @param {{
 *   storage?: Storage,
 *   warn?: (string) => void,
 *   debounceMs?: number,
 *   [key: string]: unknown,
 * }} [options]
 */
export class Persistence {
  #storage;
  #warn;
  #debounceMs;
  #store; // always the in-memory truth; `#persist` mirrors it to storage when possible
  #draftTimer = null;

  constructor({
    storage = globalThis.localStorage,
    warn = () => {},
    debounceMs = 500,
  } = {}) {
    this.#storage = storage;
    this.#warn = warn;
    this.#debounceMs = debounceMs;
    this.#store = this.#loadStore();
  }

  // ── store loading / writing ──────────────────────────────────────────

  #readRaw() {
    if (!this.#storage) return null;
    try {
      return this.#storage.getItem(STORE_KEY);
    } catch {
      return null;
    }
  }

  #loadStore() {
    const raw = this.#readRaw();
    if (raw === null) return structuredClone(EMPTY_STORE);
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.version !== STORE_VERSION) {
        this.#warn("Discarded a saved library with an unsupported version; starting fresh");
        return structuredClone(EMPTY_STORE);
      }
      return {
        version: STORE_VERSION,
        named: parsed.named ?? {},
        draft: parsed.draft ?? null,
      };
    } catch {
      this.#warn("Discarded a corrupted saved library; starting fresh");
      return structuredClone(EMPTY_STORE);
    }
  }

  #storageWarned = false;

  #persist() {
    const serialized = JSON.stringify(this.#store);
    if (this.#writeRaw(serialized)) return true;
    // The in-memory #store stays the working copy, so the session keeps
    // working; the warning was reported once above.
    return false;
  }

  #writeRaw(serialized) {
    if (!this.#storage) {
      if (!this.#storageWarned) {
        this.#storageWarned = true;
        this.#warn("Local storage is unavailable — your library will only last for this session");
      }
      return false;
    }
    try {
      this.#storage.setItem(STORE_KEY, serialized);
      return true;
    } catch (error) {
      if (!this.#storageWarned) {
        this.#storageWarned = true;
        this.#warn(`Saving to local storage failed (${error.name || error.message}); your work is kept in memory for this session`);
      }
      return false;
    }
  }

  // ── named library ────────────────────────────────────────────────────

  /**
   * Save a document under `name`.
   * @throws when the name already exists and `overwrite` is not set.
   */
  save({ name, document, overwrite = false }) {
    const clean = String(name).trim();
    if (clean === "") throw new Error("A diagram name is required");
    if (this.#store.named[clean] && !overwrite) {
      throw new Error(`A diagram named "${clean}" already exists`);
    }
    this.#store.named[clean] = { text: document.text, savedAt: Date.now() };
    if (document.name !== clean) document.setName(clean);
    if (!this.#persist()) {
      // The entry stays in the in-memory copy (the session keeps working),
      // but the named save itself is reported as failed — it will not
      // survive a refresh.
      throw new Error("Could not save: local storage is unavailable");
    }
  }

  /** @returns {Array<{name: string, savedAt: number}>} all saved diagrams, most recent first. */
  list() {
    return Object.entries(this.#store.named)
      .map(([name, entry]) => ({ name, savedAt: entry.savedAt }))
      .sort((a, b) => b.savedAt - a.savedAt);
  }

  /** @returns {import("./document.js").Document | null} a loaded copy, or null. */
  load(name) {
    const entry = this.#store.named[String(name).trim()];
    if (!entry) return null;
    const doc = new Document({ name: String(name).trim() });
    doc.setText(entry.text);
    return doc;
  }

  /** @throws when `from` does not exist or `to` does. */
  rename(from, to) {
    const oldKey = String(from).trim();
    const newKey = String(to).trim();
    if (newKey === "") throw new Error("A diagram name is required");
    if (!this.#store.named[oldKey]) throw new Error(`No diagram named "${oldKey}"`);
    if (this.#store.named[newKey]) throw new Error(`A diagram named "${newKey}" already exists`);
    const entry = this.#store.named[oldKey];
    delete this.#store.named[oldKey];
    this.#store.named[newKey] = entry;
    this.#persist();
  }

  /** @throws when the name does not exist. */
  delete(name) {
    const key = String(name).trim();
    if (!this.#store.named[key]) throw new Error(`No diagram named "${key}"`);
    delete this.#store.named[key];
    this.#persist();
  }

  // ── autosaved draft (the currently open diagram) ─────────────────────

  /** Debounced: rapid changes collapse into one store write. */
  saveDraft(document) {
    clearTimeout(this.#draftTimer);
    this.#draftTimer = setTimeout(() => {
      this.#store.draft = { name: document.name, text: document.text };
      this.#persist();
    }, this.#debounceMs);
  }

  /** Clear the autosaved draft (e.g. on "New"). Synchronous; persists the cleared store. */
  clearDraft() {
    clearTimeout(this.#draftTimer);
    this.#draftTimer = null;
    this.#store.draft = null;
    this.#persist();
  }

  /** Force the pending draft to storage now (e.g. on page hide). */
  flushDraft() {
    if (this.#draftTimer) {
      clearTimeout(this.#draftTimer);
      this.#draftTimer = null;
      this.#persist();
    }
  }

  /** @returns {import("./document.js").Document | null} the last open diagram, restored. */
  restoreDraft() {
    const draft = this.#store.draft;
    if (!draft) return null;
    const doc = new Document({ name: draft.name || "Untitled" });
    doc.setText(draft.text);
    return doc;
  }
}

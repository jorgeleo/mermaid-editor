// Dev-only test infrastructure (ADR-0003).
//
// happy-dom exposes a DOM but not `window.localStorage` in a vitest window.
// This shim installs a minimal, spec-shaped in-memory localStorage so the
// persistence module can be unit-tested deterministically — including the
// quota-exceeded failure path, which real browsers signal with a
// QuotaExceededError from Storage.prototype.setItem.

class InMemoryStorage {
  #data = new Map();
  #maxSize; // bytes; null = unlimited

  constructor(maxSize = null) {
    this.#maxSize = maxSize;
  }

  get length() {
    return this.#data.size;
  }

  key(index) {
    const keys = [...this.#data.keys()];
    return index >= 0 && index < keys.length ? keys[index] : null;
  }

  getItem(name) {
    const value = this.#data.get(String(name));
    return value === undefined ? null : value;
  }

  setItem(name, value) {
    const key = String(name);
    const str = String(value);
    if (this.#maxSize !== null) {
      const others = [...this.#data.entries()]
        .filter(([k]) => k !== key)
        .reduce((sum, [k, v]) => sum + k.length + v.length, 0);
      if (others + key.length + str.length > this.#maxSize) {
        const error = new Error("quota exceeded");
        error.name = "QuotaExceededError";
        throw error;
      }
    }
    this.#data.set(key, str);
  }

  removeItem(name) {
    this.#data.delete(String(name));
  }

  clear() {
    this.#data.clear();
  }
}

if (typeof globalThis.localStorage === "undefined") {
  globalThis.localStorage = new InMemoryStorage();
}

// Exposed for tests that exercise the quota-exceeded path with a bounded store.
export { InMemoryStorage };

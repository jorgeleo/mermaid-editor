// Document model — the single owner of the canonical mermaid text (ADR-0001).
//
// Views never keep their own copy of the text: they read it from the model
// and route every change back through it, which is what keeps the text tab
// and the canvas in sync.

import { detectType, getType } from "./types.js";

export const PAYLOAD_VERSION = 1;

export class Document {
  #text = "";
  #name = "Untitled";
  #listeners = new Set();

  /** @param {{ name?: string, text?: string }} [init] */
  constructor({ name = "Untitled", text = "" } = {}) {
    this.#name = name;
    this.#text = String(text);
  }

  get text() {
    return this.#text;
  }

  get name() {
    return this.#name;
  }

  /** The detected diagram type id (e.g. "flowchart", "pie", or "unknown"). */
  get type() {
    return detectType(this.#text).id;
  }

  /** Replace the whole text (text-tab edits land here). */
  setText(text) {
    const next = String(text);
    if (next === this.#text) return;
    this.#text = next;
    this.#notify("text");
  }

  setName(name) {
    this.#name = String(name);
  }

  /**
   * Switch the diagram type. The current content is discarded and replaced
   * by an empty diagram of the new type, so a non-empty document requires
   * `confirmed: true` (the UI asks before calling this).
   *
   * @param {{ type: string, confirmed?: boolean }} options
   * @throws when the type is unknown, deferred (canvas editing is Part 1
   *   only), or unconfirmed on a document that has content.
   */
  changeType({ type, confirmed = false }) {
    const target = getType(type);
    if (target.id === "unknown") throw new Error(`Unknown diagram type: ${type}`);
    if (!target.interactive) {
      throw new Error(`Canvas editing of "${target.label}" is not available yet`);
    }
    if (target.id === this.type) return; // no-op
    if (this.#text.trim() !== "" && !confirmed) {
      throw new Error("Changing the diagram type discards the current diagram — confirmation required");
    }
    this.setText(target.stub);
  }

  /**
   * Register a change listener.
   * @param {(change: { kind: string, document: Document }) => void} listener
   * @returns {() => void} unsubscribe
   */
  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #notify(kind) {
    for (const listener of [...this.#listeners]) listener({ kind, document: this });
  }

  /** The versioned per-document payload (the persistence layer composes these into a store). */
  getPayload() {
    return { version: PAYLOAD_VERSION, name: this.#name, text: this.#text };
  }

  /**
   * Rebuild a document from a versioned payload.
   * @throws when the payload version is missing or unknown.
   */
  static fromPayload(payload) {
    if (!payload || payload.version !== PAYLOAD_VERSION) {
      throw new Error(`Unsupported document payload version: ${payload ? payload.version : "(missing)"}`);
    }
    return new Document({ name: payload.name ?? "Untitled", text: payload.text ?? "" });
  }
}

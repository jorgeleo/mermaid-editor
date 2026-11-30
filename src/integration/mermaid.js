// Mermaid integration: the single place that talks to the mermaid library.
//
// Everything that validates or renders diagram text goes through here, so
// the rest of the app only ever sees plain results (`{ ok, error, ... }`)
// and a container element — never the library itself. The library is reached
// through src/libs/mermaid.js, which unit tests mock (ADR-0003).
//
// Last-good rule (project invariant): when nonempty text fails to render, the
// container keeps the last successfully rendered SVG. Empty text is a clear.

export class MermaidIntegration {
  #mermaid;
  #lastGoodSvg = null;
  #renderCounter = 0;

  /** @param {object} mermaid - the mermaid instance from src/libs/mermaid.js */
  constructor(mermaid) {
    this.#mermaid = mermaid;
  }

  /**
   * @param {string} text
   * @returns {Promise<{ok: true, diagramType: string} | {ok: false, error: string}>}
   */
  async validate(text) {
    const source = String(text ?? "");
    if (source.trim() === "") {
      return { ok: false, error: "The diagram is empty" };
    }
    try {
      const result = await this.#mermaid.parse(source, { suppressErrors: true });
      if (!result) return { ok: false, error: "Mermaid could not understand this diagram" };
      return { ok: true, diagramType: result.diagramType };
    } catch (error) {
      return { ok: false, error: error.message || "The diagram is invalid" };
    }
  }

  /**
   * Render `text` into `container` (replacing its content). On failure the
   * container keeps the last good SVG (or stays untouched if there is none).
   *
   * @param {string} text
   * @param {HTMLElement} container
   * @returns {Promise<{ok: true} | {ok: false, error?: string, stale?: boolean}>}
   */
  async render(text, container) {
    const renderToken = ++this.#renderCounter;
    const validation = await this.validate(text);
    if (renderToken !== this.#renderCounter) return { ok: false, stale: true };
    if (!validation.ok) {
      if (this.#lastGoodSvg) container.innerHTML = this.#lastGoodSvg;
      return { ok: false, error: validation.error };
    }
    try {
      const { svg, bindFunctions } = await this.#mermaid.render(`mermaid-${renderToken}`, text);
      if (renderToken !== this.#renderCounter) return { ok: false, stale: true };
      this.#lastGoodSvg = svg;
      container.innerHTML = svg;
      bindFunctions?.(container);
      return { ok: true };
    } catch (error) {
      if (renderToken !== this.#renderCounter) return { ok: false, stale: true };
      if (this.#lastGoodSvg) container.innerHTML = this.#lastGoodSvg;
      return { ok: false, error: error.message || "Rendering failed" };
    }
  }

  /** Clear the canvas, forget the last good SVG, and invalidate pending renders. */
  reset(container) {
    this.#renderCounter++;
    this.#lastGoodSvg = null;
    container.innerHTML = "";
  }
}

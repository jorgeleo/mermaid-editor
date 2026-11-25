// Single import path to the mermaid library.
//
// The app (browser) loads the pinned browser build from the CDN as a classic
// script; mermaid 12.3.0 ships `dist/mermaid.min.js`, a self-contained build
// that assigns `globalThis.mermaid`. Unit tests never touch the CDN: they
// call injectMermaid() with a fake (ADR-0003).

const CDN_SOURCE = "cdn.jsdelivr.net/npm/mermaid@12.3.0/dist/mermaid.min.js";

let injected = null;

/** Test seam: supply a fake mermaid object (tests only). */
export function injectMermaid(fake) {
  injected = fake;
}

/**
 * @returns {Promise<object>} the mermaid instance.
 * @throws when mermaid was not loaded (missing CDN script) and no fake is injected.
 */
export function loadMermaid() {
  if (injected) return Promise.resolve(injected);
  const mermaid = globalThis.mermaid;
  if (!mermaid) {
    return Promise.reject(
      new Error(`mermaid did not load (expected ${CDN_SOURCE}); check your connection`)
    );
  }
  return Promise.resolve(mermaid);
}

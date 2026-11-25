// Single import path to the CodeMirror 5 library.
//
// The app (browser) loads it as a classic script from the pinned CDN version;
// CodeMirror 5 is UMD, so it lands on `window.CodeMirror`. Unit tests never
// touch the CDN: they call injectCodeMirror() with a fake (ADR-0003).

const CDN_SOURCE = "cdn.jsdelivr.net/npm/codemirror@5.65.21/lib/codemirror.js";

let injected = null;

/** Test seam: supply a fake CodeMirror constructor (tests only). */
export function injectCodeMirror(fake) {
  injected = fake;
}

/**
 * @returns {object} the CodeMirror constructor.
 * @throws if CodeMirror was not loaded (missing CDN script) and no fake is injected.
 */
export function getCodeMirror() {
  if (injected) return injected;
  const CodeMirror = globalThis.CodeMirror;
  if (!CodeMirror) {
    throw new Error(`CodeMirror did not load (expected ${CDN_SOURCE}); check your connection`);
  }
  return CodeMirror;
}

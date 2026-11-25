// A small in-repo CodeMirror 5 stream mode for mermaid text (ADR-0002).
//
// CodeMirror 5 has no official mermaid mode, so the text tab's highlighting
// lives here: plain JavaScript, no extra dependency. It recognizes the
// diagram-type keyword (derived from the shared catalog), links/arrows,
// quoted strings, and %% comments. It is stateless, which keeps it trivial
// to unit-test against a fake stream.

import { TYPES } from "../model/types.js";

const KEYWORDS = new Set(TYPES.flatMap((t) => t.keywords));

// Arrows / link markers, most specific alternatives first so e.g. `-->` wins
// over `->` and `-.->` over a lone `-`.
const ARROW = /^(?:-\.-\>|-\.->|-\->|--[xXoO]|-?->+|==+|---?|<--+|-\.-)/;
const STRING = /^"[^"\n]*"/;
const COMMENT = /^%%[^\n]*/;
// A word: letters and digits; a trailing `-` only sticks when more letters follow
// (so `A--> B` tokenizes as `A`, `-->`, `B`).
const WORD = /^[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*/;

export const mermaidModeFactory = () => ({
  startState() {
    return {};
  },
  token(stream) {
    if (stream.eatWhile(/\s/)) return null;

    if (stream.match(COMMENT)) {
      stream.skipRestOfLine();
      return "comment";
    }
    if (stream.match(STRING)) return "string";
    if (stream.match(ARROW)) return "link";

    const word = stream.match(WORD);
    if (word) {
      // Only a type keyword at the very start of a line is a keyword.
      const atLineStart = stream.pos - word[0].length === (stream.start || 0);
      return atLineStart && KEYWORDS.has(word[0]) ? "keyword" : null;
    }

    stream.next();
    return null;
  },
});

/**
 * Register the mode with a CodeMirror 5 instance.
 * @param {object} CodeMirror - the CodeMirror 5 constructor.
 * @returns the instantiated mode object (also handy in unit tests).
 */
export function registerMermaidMode(CodeMirror) {
  CodeMirror.defineMode("mermaid", mermaidModeFactory);
  return mermaidModeFactory({});
}

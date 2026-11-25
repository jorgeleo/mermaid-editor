// The adapter registry: the single place that maps a diagram type to its
// editing capabilities.
//
// Views (canvas, overlay, properties) never import a specific adapter; they
// ask the registry for `capabilities(type)` and branch only on the generic
// result — keeping type-specific behavior inside the adapter modules
// (coding rule, task 7.5).
//
// Interactivity rule (Part 1 scope): a type is interactive only when an
// adapter is registered for it AND the v12 catalog marks it Part 1.
// Deferred types (26 of the 32) and unknown types therefore always report
// read-only, even if an adapter is present — the canvas renders them but
// exposes no palette or gestures.

import { TYPES } from "../model/types.js";

const REQUIRED = [
  "type",
  "parseLine",
  "renderLine",
  "parse",
  "apply",
  "palette",
  "properties",
  "locate",
];

/** @type {Map<string, object>} */
const adapters = new Map();

/**
 * Register a type's adapter.
 * @param {object} adapter must expose the full adapter interface.
 */
export function registerAdapter(adapter) {
  if (!adapter || typeof adapter !== "object") {
    throw new Error("registerAdapter: adapter must be an object");
  }
  const missing = REQUIRED.filter((key) => !adapter[key]);
  if (missing.length > 0) {
    throw new Error(
      `registerAdapter: adapter "${adapter.type ?? "?"}" is missing ${missing.join(", ")}`
    );
  }
  adapters.set(adapter.type, adapter);
}

/** Test hook: drop every registered adapter. */
export function clearRegistry() {
  adapters.clear();
}

/**
 * @param {string} type
 * @returns {object | null} the registered adapter, if any.
 */
export function getAdapter(type) {
  return adapters.get(type) ?? null;
}

/**
 * The generic capability report views use.
 * @param {string} type
 * @returns {{
 *   type: string,
 *   catalog: object | null,
 *   adapter: object | null,
 *   interactive: boolean,
 *   readOnly: boolean,
 *   palette: Array<object>,
 *   properties: Array<object>,
 * }}
 */
export function capabilities(type) {
  const catalog = TYPES.find((entry) => entry.id === type) ?? null;
  const adapter = adapters.get(type) ?? null;
  const interactive = Boolean(adapter) && catalog?.interactive === true;
  return {
    type,
    catalog,
    adapter,
    interactive,
    readOnly: !interactive,
    palette: interactive ? adapter.palette() : [],
    properties: interactive ? adapter.properties() : [],
  };
}

/**
 * Part 1 types that currently have an adapter (drives the "interactive"
 * state of the type selector).
 * @returns {string[]}
 */
export function interactiveTypes() {
  return TYPES.filter((entry) => entry.interactive && adapters.has(entry.id)).map(
    (entry) => entry.id
  );
}

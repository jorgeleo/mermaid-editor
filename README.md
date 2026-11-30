# Mermaid Sketcher

A drag-and-drop editor for mermaid diagrams, running entirely in the browser: build diagrams visually, with the mermaid source text always in sync. No backend, no build step.

## Get started

- Prerequisites: a modern evergreen browser (Chrome, Firefox, Safari, Edge) and internet access (the mermaid and text editor libraries are loaded from a CDN).
- Setup: none — plain JavaScript, no dependencies to install, no build.
- Run: open `index.html` in a browser, or serve the project folder with any static file server (e.g. `python3 -m http.server`).

The editor includes a visual canvas and Mermaid text view, local diagram library, sub-diagram navigation, and markdown import/export. Six diagram types support visual editing; other recognized types, including Git Graph, can still be rendered from Mermaid text.

## Development

- Prerequisites: Node.js ≥ 20 (development only — the app itself needs no tooling).
- Setup: `npm install` (installs dev-only test tooling — vitest + happy-dom; never part of the shipped app).
- Tests: `npm test`.

The app itself remains: open `index.html` in a modern browser (internet required for the two CDN libraries).

## Project documentation

- [AI context](AI_CONTEXT.md)
- [Project overview](docs/PROJECT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Engineering guide](docs/ENGINEERING.md)

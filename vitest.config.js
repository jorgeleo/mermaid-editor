import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Dev-only DOM environment (ADR-0003). Never part of the shipped app.
    environment: "happy-dom",
    include: ["src/**/*.test.js", "test/**/*.test.js"],
    setupFiles: ["test/setup/storage-shim.js"],
  },
});

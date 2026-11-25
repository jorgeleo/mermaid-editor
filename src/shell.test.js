import { describe, it, expect, beforeEach } from "vitest";
import { createShell } from "./shell.js";

let root;

beforeEach(() => {
  root = document.createElement("div");
  root.id = "app";
  document.body.appendChild(root);
});

describe("shell", () => {
  it("mounts the two tabs (canvas and text) with canvas active by default", () => {
    const shell = createShell(root);
    const buttons = [...root.querySelectorAll("button[data-tab]")];
    expect(buttons.map((b) => b.dataset.tab)).toEqual(["canvas", "text"]);
    const canvasBtn = root.querySelector("button[data-tab='canvas']");
    const textBtn = root.querySelector("button[data-tab='text']");
    expect(canvasBtn.classList.contains("active")).toBe(true);
    expect(textBtn.classList.contains("active")).toBe(false);
  });

  it("switches between the canvas and text panels", () => {
    const shell = createShell(root);
    shell.switchTab("text");
    expect(root.querySelector("[data-tab-panel='canvas']").classList.contains("hidden")).toBe(true);
    expect(root.querySelector("[data-tab-panel='text']").classList.contains("hidden")).toBe(false);
    shell.switchTab("canvas");
    expect(root.querySelector("[data-tab-panel='canvas']").classList.contains("hidden")).toBe(false);
    expect(root.querySelector("[data-tab-panel='text']").classList.contains("hidden")).toBe(true);
  });

  it("mounts the palette, properties, and library panels", () => {
    createShell(root);
    expect(root.querySelector("[data-panel='palette']")).not.toBeNull();
    expect(root.querySelector("[data-panel='properties']")).not.toBeNull();
    expect(root.querySelector("[data-panel='library']")).not.toBeNull();
    expect(root.querySelector("[data-role='error-notice']")).toBeNull();
  });

  it("renders a visible error notice without crashing", () => {
    const shell = createShell(root);
    shell.showError("Something went wrong");
    const notice = root.querySelector("[data-role='error-notice']");
    expect(notice).not.toBeNull();
    expect(notice.textContent).toContain("Something went wrong");
  });
});

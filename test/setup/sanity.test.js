// Task 1.1: sanity tests for the test infrastructure itself (red until 1.2/1.3).
import { describe, it, expect } from "vitest";

describe("test setup sanity", () => {
  it("loads an ES module under vitest", () => {
    expect(1 + 1).toBe(2);
  });

  it("runs in a DOM environment", () => {
    const el = document.createElement("div");
    el.textContent = "hello";
    expect(el.textContent).toBe("hello");
  });

  it("provides working localStorage", () => {
    localStorage.setItem("sanity", "ok");
    expect(localStorage.getItem("sanity")).toBe("ok");
    localStorage.removeItem("sanity");
    expect(localStorage.getItem("sanity")).toBeNull();
  });

  it("supports a bounded storage that throws QuotaExceededError", async () => {
    const { InMemoryStorage } = await import("./storage-shim.js");
    const store = new InMemoryStorage(10); // key "a" + value "1234" = 5 bytes
    store.setItem("a", "1234");
    expect(() => store.setItem("b", "12345678")).toThrowError(/quota/i); // 5 + 1 + 8 = 14 > 10
    expect(() => store.setItem("b", "1234")).not.toThrow(); // 5 + 1 + 4 = 10
    expect(store.getItem("b")).toBe("1234");
  });
});

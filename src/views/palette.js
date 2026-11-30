// The palette panel: one draggable chip per palette item the current type's
// adapter offers. The drag side of the drop gesture lives here — the chip's
// dragstart writes the op to the dataTransfer, and the overlay (drop) reads
// it back.

export const OP_MIME = "application/x-mermaid-op";

/**
 * @param {{
 *   host: HTMLElement,
 *   items: Array<{op: string, label: string}>,
 * }} options
 */
export function createPalette({ host, items }) {
  setItems(items);

  function setItems(next) {
    host.replaceChildren();
    if (next.length === 0) {
      const empty = document.createElement("p");
      empty.className = "palette-empty";
      empty.textContent = "Nothing to add — use the text tab instead";
      host.append(empty);
      return;
    }
    for (const item of next) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "palette-item";
      chip.draggable = true;
      chip.textContent = item.label;
      chip.addEventListener("dragstart", (event) => {
        if (!event.dataTransfer) return;
        // The serialized op carries the adapter's operation kind (e.g. the
        // GitGraph `kind`) so the drop handler can dispatch the right thing.
        // For palette items without a kind, JSON.stringify drops the key.
        event.dataTransfer.setData(OP_MIME, JSON.stringify({ op: item.op, kind: item.kind }));
        event.dataTransfer.setData("text/plain", item.label);
      });
      host.append(chip);
    }
  }

  return { host, setItems };
}

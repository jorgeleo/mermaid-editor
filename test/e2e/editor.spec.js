import { expect, test } from "playwright/test";

async function editorValue(page) {
  return page.locator(".CodeMirror").evaluate((wrapper) => wrapper.CodeMirror.getValue());
}

async function savedDraftText(page) {
  return page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem("mermaid-editor/v1") ?? "{}");
    return store.draft?.text ?? null;
  });
}

async function setSource(page, source) {
  await page.locator('[data-tab="text"]').click();
  const editor = page.locator(".CodeMirror");
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+A");
  if (source === "") await page.keyboard.press("Backspace");
  else await page.keyboard.insertText(source);
  await expect.poll(() => editorValue(page)).toBe(source);
  await expect.poll(() => savedDraftText(page)).toBe(source);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("mermaid-e2e-clean") === null) {
      localStorage.clear();
      sessionStorage.setItem("mermaid-e2e-clean", "1");
    }
  });
  await page.goto("/");
  await expect(page.locator('[data-role="type-selector"]')).toBeVisible();
});

test("shows the six interactive types and documented palette sizes", async ({ page }) => {
  const typeSelector = page.locator('[data-role="type-selector"]');
  await expect(typeSelector.locator("option")).toHaveCount(6);
  expect(await typeSelector.locator("option").evaluateAll((options) => options.map((option) => option.value)))
    .toEqual(["flowchart", "sequence", "class", "state", "er", "block"]);

  await setSource(page, "flowchart TD\n");
  const directionSelector = page.locator('[data-role="direction-selector"]');
  await expect(directionSelector).toBeEnabled();
  await directionSelector.selectOption("RL");
  await expect.poll(() => editorValue(page)).toContain("flowchart RL");

  await expect(page.locator(".palette-item")).toHaveCount(53);
  await expect(page.getByRole("button", { name: "Sub-diagram", exact: true })).toHaveCount(0);

  page.once("dialog", (dialog) => dialog.accept());
  await typeSelector.selectOption("block");
  await expect(page.locator(".palette-item")).toHaveCount(13);
  await expect(page.locator('[data-role="direction-selector"]')).toBeDisabled();
});

test("syncs text, keeps the last good diagram on errors, and clears empty input", async ({ page }) => {
  await setSource(page, "flowchart LR\n  A[Alpha] --> B[Beta]");
  await page.locator('[data-tab="canvas"]').click();
  const svg = page.locator(".canvas__svg svg");
  await expect(svg).toHaveCount(1);
  await expect(page.locator('.canvas-box[data-id="A"]')).toBeVisible();
  const lastGoodSvg = await svg.evaluate((element) => element.outerHTML);

  await setSource(page, "flowchart LR\n  A -->");
  const errorBanner = page.locator('[data-role="error-banner"]');
  await expect(errorBanner).toBeVisible();
  await expect.poll(() => svg.evaluate((element) => element.outerHTML)).toBe(lastGoodSvg);
  await expect(errorBanner).toHaveCSS("white-space", "nowrap");
  expect(await errorBanner.evaluate((element) => ({
    parentPanel: element.parentElement.dataset.panel,
    previousPanel: element.previousElementSibling.dataset.panel,
  }))).toEqual({ parentPanel: "sidebar", previousPanel: "properties" });

  await setSource(page, "flowchart LR\n  C[Recovered]");
  await expect(errorBanner).toBeHidden();
  await page.locator('[data-tab="canvas"]').click();
  await expect(page.locator('.canvas-box[data-id="C"]')).toBeVisible();

  await setSource(page, " \n\t ");
  await expect.poll(() => savedDraftText(page)).toBe(" \n\t ");
  await expect(svg).toHaveCount(0);
  await expect(page.locator(".canvas-box")).toHaveCount(0);
  await setSource(page, "");
  await expect.poll(() => savedDraftText(page)).toBe("");
  await expect(svg).toHaveCount(0);
  await expect(page.locator(".canvas-box")).toHaveCount(0);
});

test("selects and edits nodes and connectors, then deletes them", async ({ page }) => {
  await setSource(page, "flowchart LR\n  A[Alpha] --> B[Beta]");
  await page.locator('[data-tab="canvas"]').click();
  const node = page.locator('.canvas-box[data-id="A"]');
  await expect(node).toBeVisible();
  await node.click();

  const label = page.locator('[data-role="props-fields"] [data-key="label"]');
  await expect(label).toBeVisible();
  await label.fill("Changed");
  await label.press("Tab");
  await expect.poll(() => editorValue(page)).toContain("A[Changed]");

  const edge = page.locator('.canvas-box[data-id="A--B"]');
  await expect(edge).toBeVisible();
  await edge.click();
  const arrow = page.locator('[data-role="props-fields"] [data-key="arrow"]');
  await expect(arrow).toBeVisible();
  await arrow.selectOption("--x");
  await expect.poll(() => editorValue(page)).toContain("A[Changed] --x B[Beta]");

  await page.locator(".canvas").focus();
  await page.keyboard.press("Delete");
  await expect.poll(() => editorValue(page)).not.toContain("--x");
  await expect(page.locator('.canvas-box[data-id="A--B"]')).toHaveCount(0);

  await page.locator('.canvas-box[data-id="A"]').click();
  await page.locator(".canvas").focus();
  await page.keyboard.press("Delete");
  await expect.poll(() => editorValue(page)).not.toContain("A[");
});

test("connects two nodes by dragging and exposes the created connector", async ({ page }) => {
  await setSource(page, "flowchart LR\n  A[Alpha]\n  B[Beta]");
  await page.locator('[data-tab="canvas"]').click();
  const source = page.locator('.canvas-box[data-id="A"]');
  const target = page.locator('.canvas-box[data-id="B"]');
  await expect(source).toBeVisible();
  await expect(target).toBeVisible();
  const sourceBox = await source.boundingBox();
  const targetBox = await target.boundingBox();

  await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 8 });
  await page.mouse.up();

  await expect.poll(() => editorValue(page)).toContain("A --> B");
  const edge = page.locator('.canvas-box[data-id="A--B"]');
  await expect(edge).toBeVisible();
  await edge.click();
  await expect(page.locator('[data-role="props-fields"] [data-key="arrow"]')).toBeVisible();
});

test("adds a palette shape to both the diagram and Mermaid text", async ({ page }) => {
  await page.getByRole("button", { name: "Process", exact: true }).dragTo(page.locator(".canvas"));
  await expect.poll(() => editorValue(page)).toContain('shape: rect, label: "Node"');
  await expect(page.locator('.canvas-box[data-kind="node"]')).toHaveCount(1);
});

test("renders and selects an element in every interactive diagram type", async ({ page }) => {
  const cases = [
    { source: "flowchart TD\n  A --> B", id: "A" },
    { source: "sequenceDiagram\n  participant Alice\n  participant Bob\n  Alice ->> Bob: Hi", id: "Alice" },
    { source: "classDiagram\n  class Person\n  class Employee\n  Person <|-- Employee", id: "Person" },
    { source: "stateDiagram-v2\n  [*] --> Ready\n  Ready --> Done", id: "Ready" },
    { source: "erDiagram\n  CUSTOMER ||--o{ ORDER : places", id: "CUSTOMER" },
    { source: 'block-beta\n  A["Alpha"]\n  B["Beta"]', id: "A" },
  ];

  for (const { source, id } of cases) {
    await setSource(page, source);
    await page.locator('[data-tab="canvas"]').click();
    await expect(page.locator(".canvas__svg svg")).toHaveCount(1);
    const node = page.locator(`.canvas-box[data-id="${id}"]`);
    await expect(node).toBeVisible();
    await node.click();
    await expect(page.locator('[data-role="props-fields"]')).toBeVisible();
  }
});

test("renders nested block layouts and edits compact sibling blocks independently", async ({ page }) => {
  const source = `block-beta
  columns 1
  block:app
    columns 1
    block:screen
      columns 2
      Header["Header / actions"]:2
      Sidebar["Navigation"] Main["Main content"]
    end
    Footer["Footer"]
  end
  Outside["Outside"]
`;
  await setSource(page, source);
  await expect(page.locator('[data-role="error-banner"]')).toBeHidden();
  await page.locator('[data-tab="canvas"]').click();

  for (const id of ["app", "screen", "Header", "Sidebar", "Main", "Footer", "Outside"]) {
    await expect(page.locator(`.canvas-box[data-id="${id}"]`)).toBeVisible();
  }

  await page.locator('.canvas-box[data-id="Sidebar"]').click();
  const label = page.locator('[data-role="props-fields"] [data-key="label"]');
  await expect(label).toHaveValue("Navigation");
  await label.fill("Primary navigation");
  await label.press("Tab");

  await expect.poll(() => editorValue(page)).toContain('Sidebar["Primary navigation"]');
  await expect.poll(() => editorValue(page)).toContain('Main["Main content"]');
});

test("imports pasted Mermaid sections and exports recursively linked diagrams", async ({ page }) => {
  const markdown = [
    "Intro prose is ignored.",
    "",
    "# Parent",
    "Description for the parent.",
    "```json",
    '{"ignored":true}',
    "```",
    "```mermaid",
    "flowchart TD",
    "  A[Parent] --> B[Child]",
    '%% mermaid-sketcher-link: {"id":"A","name":"Child"}',
    "```",
    "",
    "## Sub-diagram: Child",
    "<!-- mermaid-editor-name: Child -->",
    "```mermaid",
    "classDiagram",
    "  class Child",
    '%% mermaid-sketcher-link: {"id":"Child","name":"Grandchild"}',
    "```",
    "",
    "### Sub-diagram: Grandchild",
    "<!-- mermaid-editor-name: Grandchild -->",
    "```mermaid",
    "sequenceDiagram",
    "  participant Guest",
    "```",
    "Trailing prose is ignored.",
  ].join("\n");

  await page.locator('button[data-action="import"]').click();
  const importEditor = page.locator('[data-role="markdown-import-text"]');
  await expect(importEditor).toBeVisible();
  await expect(importEditor).toHaveValue("");
  await importEditor.fill(markdown);
  await page.locator('[data-role="markdown-import-submit"]').click();
  await expect(page.locator('[data-role="markdown-import-status"]')).toContainText("3 imported, 0 skipped");

  await page.locator('[data-role="modal-close"]').click();
  await page.locator('button[data-action="library"]').click();
  for (const name of ["Parent", "Child", "Grandchild"]) {
    await expect(page.locator(`[data-role="library-row"][data-name="${name}"]`)).toBeVisible();
  }
  await page.locator('[data-role="library-row"][data-name="Parent"] [data-action="load"]').click();
  await page.locator('[data-role="modal-close"]').click();

  await page.locator('button[data-action="export"]').click();
  const exported = page.locator('[data-role="markdown-export-text"]');
  await expect(exported).toBeVisible();
  await expect(exported).toHaveValue(/# Parent[\s\S]*## Sub-diagram: Child[\s\S]*## Sub-diagram: Grandchild/);
  expect(await exported.inputValue()).not.toContain("Intro prose");
});

test("asks before overwriting an imported library diagram", async ({ page }) => {
  const importButton = page.locator('button[data-action="import"]');
  await importButton.click();
  const editor = page.locator('[data-role="markdown-import-text"]');
  await editor.fill("# Existing\n\n```mermaid\nflowchart TD\n  A[Old]\n```");
  await page.locator('[data-role="markdown-import-submit"]').click();
  await expect(page.locator('[data-role="markdown-import-status"]')).toContainText("1 imported, 0 skipped");

  await page.locator('[data-role="modal-close"]').click();
  await importButton.click();
  await expect(editor).toHaveValue("");
  await editor.fill("# Existing\n\n```mermaid\nflowchart TD\n  B[New]\n```");
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator('[data-role="markdown-import-submit"]').click();
  await expect(page.locator('[data-role="markdown-import-status"]')).toContainText("1 imported, 0 skipped");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mermaid-editor/v1")).named.Existing.text))
    .toBe("flowchart TD\n  B[New]");
});

test("edits ER entity attributes as rows in a popup", async ({ page }) => {
  await setSource(page, "erDiagram\n  CUSTOMER\n");
  await page.locator('[data-tab="canvas"]').click();
  await page.locator('.canvas-box[data-id="CUSTOMER"]').click();

  await page.locator('[data-role="multirow-edit"][data-key="attributes"]').click();
  const dialog = page.locator('[data-role="rows-dialog"]');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("dialog", { name: "Attributes" })).toBeVisible();

  await dialog.locator('[data-role="add-row"]').click();
  await dialog.locator('[data-role="row-column"][data-column="type"]').nth(0).fill("int");
  await dialog.locator('[data-role="row-column"][data-column="name"]').nth(0).fill("id");
  await dialog.locator('[data-role="row-column"][data-column="key"]').nth(0).selectOption("PK");
  await dialog.locator('[data-role="add-row"]').click();
  await dialog.locator('[data-role="row-column"][data-column="type"]').nth(1).fill("string");
  await dialog.locator('[data-role="row-column"][data-column="name"]').nth(1).fill("email");
  await dialog.getByRole("button", { name: "Delete attribute 1" }).click();
  await expect(dialog.locator('[data-role="row-column"]')).toHaveCount(4);
  await dialog.locator('[data-role="save-rows"]').click();

  await expect(dialog).toBeHidden();
  await expect.poll(() => editorValue(page)).toContain("string email");
  await expect.poll(() => editorValue(page)).not.toContain("int id PK");
  const editAttributes = page.locator('[data-role="multirow-edit"][data-key="attributes"]');
  await expect(editAttributes).toHaveText("Edit (1 row)");
  await editAttributes.click();
  await expect(dialog.locator('[data-role="row-column"][data-column="type"]')).toHaveValue("string");
  await expect(dialog.locator('[data-role="row-column"][data-column="name"]')).toHaveValue("email");
  await dialog.locator('[data-role="cancel-rows"]').click();
});

test("adds a palette item to the text and canvas for all six interactive types", async ({ page }) => {
  const stubs = [
    "flowchart TD\n",
    "sequenceDiagram\n",
    "classDiagram\n",
    "stateDiagram-v2\n",
    "erDiagram\n",
    "block-beta\n",
  ];

  for (const stub of stubs) {
    await setSource(page, stub);
    await page.locator('[data-tab="canvas"]').click();
    await expect(page.locator(".palette-item").first()).toBeVisible();
    await page.locator(".palette-item").first().dragTo(page.locator(".canvas"));
    await expect.poll(() => editorValue(page)).not.toBe(stub);
    await expect(page.locator(".canvas__svg svg")).toHaveCount(1);
    await expect(page.locator(".canvas-box")).not.toHaveCount(0);
    await page.locator(".canvas-box").first().click();
    await expect(page.locator('[data-role="props-fields"]')).toBeVisible();
  }
});

test("keeps legacy sub-diagram comments inert while exposing Markdown tools", async ({ page }) => {
  const source = 'flowchart LR\n  A --> B\n%% sub-diagram: "Child Diagram"';
  await setSource(page, source);
  await page.locator('[data-tab="canvas"]').click();
  await expect(page.locator(".canvas__symbol, .canvas__symbols")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Child Diagram", exact: true })).toHaveCount(0);
  await expect(page.locator('[data-role="back-button"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Import", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Export", exact: true })).toBeVisible();
  await expect.poll(() => editorValue(page)).toBe(source);
});

test("renders Git Graph as read-only while allowing its documented direction change", async ({ page }) => {
  await setSource(page, 'gitGraph LR:\n  commit id: "A"\n  commit id: "B"');
  await expect(page.locator(".canvas__svg svg")).toHaveCount(1);
  await expect(page.locator('[data-role="current-type-status"]')).toContainText("Git Graph is read-only");
  await expect(page.locator(".palette-item")).toHaveCount(0);
  await expect(page.locator(".canvas-box")).toHaveCount(0);

  const direction = page.locator('[data-role="direction-selector"]');
  await expect(direction).toHaveValue("LR");
  await direction.selectOption("TB");
  await expect.poll(() => editorValue(page)).toContain("gitGraph TB:");
});

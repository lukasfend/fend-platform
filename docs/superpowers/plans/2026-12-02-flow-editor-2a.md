# Flow Plan 2a – Local Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. In this repo, coding is delegated to DeepSeek (`agent-tiering:delegate-coding`): one brief per task, flash by default.

**Goal:** A flowchart editor for clinical procedures at `/de/flow`, usable without an account: auto-layout with strict role lanes, care-specific node types, drafts stored only in the browser, and exports (PNG, SVG, PDF, one-page poster PDF, `.fend.json` backup).

**Architecture:** A feature folder `apps/web/src/features/flow/` holds a pure model (one `Y.Doc` per draft), a layout engine (ELK.js layered + own lane post-processing, run in a Web Worker in the browser and directly in tests), one SVG renderer used by both the editor (React Flow custom nodes) and every export, browser storage (`y-indexeddb` + a draft index), and export functions. Pages live under `src/app/[locale]/flow/`. Nothing is sent to the server.

**Tech Stack:** Next.js 16.5 App Router, React 19, `@xyflow/react` (MIT), `yjs` + `y-indexeddb`, `elkjs` (EPL-2.0), `jspdf` + `svg2pdf.js`, Vitest (+ `fake-indexeddb` dev dep), Playwright (dev suite + `@prod` smoke).

**Spec:** `docs/superpowers/specs/2026-12-02-flow-editor-2a-design.md` (read it with this plan; section numbers below refer to it).

## Global Constraints

- No data leaves the browser in 2a; no new server routes, no DB changes.
- No third-party requests; CSP stays as in `src/lib/csp.ts` (no `unsafe-eval` in production). New libraries come from npm and are bundled.
- Heavy code (ELK, jsPDF, svg2pdf, font file) loads only on `/de/flow/lokal/[id]` (dynamic import).
- No paid React Flow "Pro" features. No node dragging (`nodesDraggable={false}`): positions come only from the layout.
- Node width fixed 220 px (decision 180 px); text wraps; max 8 lines, then "…".
- Lanes: 0–6; strict (spec 7.5). Poster: always one page; warn below 9 pt (spec 7.6).
- Exports are always light theme. Colour never carries meaning alone (pattern + short label).
- UI copy German (Austrian, gender colon); code and identifiers English. Fixed copy:
  - Guest hint: „Nur in diesem Browser gespeichert. Sichere wichtige Abläufe als Datei.“
  - Patient hint: „Bitte keine Patientendaten eingeben.“
  - Poster footer: „Ersetzt keine lokale SOP oder ärztliche Anordnung.“
- Performance: layout of 500 nodes < 1000 ms (Node, CI-class machine).
- TDD per task: failing test first, then code, then the whole suite (`pnpm test`, `pnpm e2e`, `pnpm e2e:prod`, `pnpm lint`, `pnpm typecheck`).
- Commits on `phase1-foundation`'s successor branch for Plan 2a (create `flow-2a` from `phase1-foundation`), never on `main`.

## Review Focus

1. **Same draft open in two tabs:** edits from both tabs survive a reload (Yjs merges IndexedDB updates); no tab silently overwrites the other. → Task 5 test.
2. **Storage blocked (private mode, quota, IndexedDB unavailable):** the editor still opens in memory, shows „Speichern im Browser nicht möglich – exportiere als Datei.“, and export works. → Task 6 test.
3. **Hostile or broken `.fend.json` import** (wrong version, invalid JSON, > 2 MB, unknown node type, `<script>` in text): rejected with a German message or rendered as plain text; never executed. → Task 5 + Task 4 tests.
4. **Cycles and orphans:** a loop back to an earlier step and an orphaned node after delete still lay out (no hang, no throw) and keep strict lanes. → Task 3 test.
5. **Umlauts and long text in exports:** „Größe ≥ 38,5 °C – Ärzt:in verständigen“ renders correctly in SVG, PNG and both PDFs; a 2000-character text is cut at 8 lines with „…“. → Task 2 + Task 7 tests.

---

## File Structure

```
apps/web/src/features/flow/
  model/types.ts          # FlowNode, FlowEdge, Lane, FlowMeta, NodeKind, Ampel
  model/doc.ts            # createFlowDoc, readFlow, Y.Doc layout
  model/ops.ts            # editing operations (spec 7.7), all as Y transactions
  model/backup.ts         # .fend.json serialise/parse (versioned, validated)
  layout/measure.ts       # text wrapping + node sizes
  layout/layout.ts        # computeLayout (ELK + lanes + notes)
  layout/layout.worker.ts # worker wrapper
  render/shapes.tsx       # SVG shapes per NodeKind, ampel patterns
  render/flow-svg.tsx     # <FlowSvg> full diagram (lanes, edges, nodes) – used by exports
  storage/drafts.ts       # draft index + y-indexeddb provider
  export/raster.ts        # svg string, png blob
  export/pdf.ts           # pdf + poster (jsPDF + svg2pdf, Geist embedded)
  editor/*.tsx            # React Flow wiring, toolbar, sidebar, dialogs
apps/web/src/app/[locale]/flow/page.tsx            # draft list
apps/web/src/app/[locale]/flow/lokal/[id]/page.tsx # editor shell (client component inside)
apps/web/e2e/flow*.spec.ts
apps/web/e2e/fixtures/flow-500.fend.json
```

---

### Task 1: Flow model (Yjs) and editing operations

**Files:**
- Modify: `apps/web/package.json` (add `yjs`, `@xyflow/react`, `elkjs`, `y-indexeddb`, `jspdf`, `svg2pdf.js`; dev `fake-indexeddb`)
- Create: `features/flow/model/{types.ts,doc.ts,ops.ts}`
- Test: `features/flow/model/ops.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  - `type NodeKind = "start" | "end" | "step" | "decision" | "timed" | "note"`
  - `type Ampel = "none" | "red" | "orange" | "yellow" | "green" | "blue"`
  - `type FlowNode = { id: string; kind: NodeKind; text: string; laneId: string | null; ampel: Ampel; time?: string; attachedTo?: string }` (`time` only for `timed`, `attachedTo` only for `note`)
  - `type FlowEdge = { id: string; from: string; to: string; label: string; port?: "yes" | "no" }`
  - `type Lane = { id: string; name: string }`
  - `type FlowMeta = { title: string; direction: "TB" | "LR"; version: string; validFrom: string; approvedBy: string; organisation: string }`
  - `type FlowData = { meta: FlowMeta; lanes: Lane[]; nodes: FlowNode[]; edges: FlowEdge[] }`
- Produces (`doc.ts`): `createFlowDoc(title?: string): Y.Doc` (start → step „Schritt“ → end), `readFlow(doc: Y.Doc): FlowData`, `undoManagerFor(doc: Y.Doc): Y.UndoManager`.
- Produces (`ops.ts`), each one `doc.transact`: `addAfter(doc, nodeId, kind: "step" | "decision" | "timed"): string`, `connect(doc, from, to, port?)`, `deleteNode(doc, nodeId)`, `updateNode(doc, nodeId, patch: Partial<Omit<FlowNode,"id"|"kind">>)`, `addNote(doc, nodeId): string`, `setEdgeLabel(doc, edgeId, label)`, `setLanes(doc, lanes: Lane[])`, `updateMeta(doc, patch: Partial<FlowMeta>)`.

- [ ] **Step 1: Write the failing tests** `ops.test.ts` (spec 7.7):
  - `createFlowDoc()` → nodes kinds `["start","step","end"]`, 2 edges, exactly one start.
  - `addAfter` on a node with one successor inserts in between (old edge removed, 2 new edges); on a node with two successors adds a new branch.
  - `addAfter(doc, id, "decision")` → decision with edges labelled „Ja“/„Nein“ only once connected; unconnected ports appear in `readFlow` as missing (no edge with `port: "no"`).
  - `deleteNode` on a 1-in/1-out node reconnects predecessor → successor; on a branching node removes its edges and leaves orphans; on `start` throws `Error("START_NOT_DELETABLE")`; deletes attached notes.
  - `setLanes` removing a lane sets `laneId = null` on its nodes; more than 6 lanes throws `Error("TOO_MANY_LANES")`.
  - Each op is one undo step: `undoManagerFor(doc).undo()` after `addAfter` restores the previous `readFlow`.
- [ ] **Step 2:** `pnpm --filter web exec vitest run src/features/flow/model` → FAIL.
- [ ] **Step 3:** Implement. `Y.Doc` holds `Y.Map meta`, `Y.Array lanes`, `Y.Map<Y.Map> nodes`, `Y.Map<Y.Map> edges`; ids via `crypto.randomUUID()`.
- [ ] **Step 4:** Run → PASS. Whole unit suite green.
- [ ] **Step 5:** Commit `feat(flow): Yjs flow model and editing operations`.

### Task 2: Text measurement and node sizes

**Files:**
- Create: `features/flow/layout/measure.ts`
- Test: `features/flow/layout/measure.test.ts`

**Interfaces:**
- Consumes: `FlowNode`, `NodeKind` (Task 1).
- Produces: `type Measurer = (text: string, fontPx: number) => number` (width in px); `wrapText(text: string, maxWidth: number, measure: Measurer, maxLines = 8): string[]`; `nodeSize(node: FlowNode, measure: Measurer): { width: number; height: number; lines: string[] }`; `canvasMeasurer(): Measurer` (browser, Geist 14 px); `approxMeasurer: Measurer` (0.55 × fontPx per char, for tests and the worker fallback).

- [ ] **Step 1: Write the failing tests:** width 220 for step/timed/start/end, 180 for decision, notes 180; 2000-char text → exactly 8 lines, last ends with „…“; a long word without spaces is broken; height grows by line (line height 20 px, padding 12 px top/bottom, decision height ≥ width × 0.6); umlaut text „Größe ≥ 38,5 °C“ is kept unchanged.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(flow): text wrapping and node sizes`.

### Task 3: Layout engine with strict lanes

**Files:**
- Create: `features/flow/layout/{layout.ts,layout.worker.ts}`
- Test: `features/flow/layout/layout.test.ts`, fixture `apps/web/e2e/fixtures/flow-500.fend.json` (generated by a script in the test file, committed)

**Interfaces:**
- Consumes: `FlowData` (Task 1), `nodeSize`, `Measurer` (Task 2).
- Produces:
  - `type Positioned = { id: string; x: number; y: number; width: number; height: number; lines: string[] }`
  - `type LaneBand = { id: string; name: string; x: number; y: number; width: number; height: number }`
  - `type RoutedEdge = { id: string; points: { x: number; y: number }[]; label: string; labelAt: { x: number; y: number } }`
  - `type Layout = { nodes: Positioned[]; edges: RoutedEdge[]; lanes: LaneBand[]; width: number; height: number }`
  - `computeLayout(data: FlowData, measure: Measurer): Promise<Layout>`
  - `layoutInWorker(data: FlowData): Promise<Layout>` (browser; posts to `layout.worker.ts`, which calls `computeLayout` with `approxMeasurer` replaced by an `OffscreenCanvas` measurer when available)

- [ ] **Step 1: Write the failing tests** (spec 7.5, 7.9):
  - TB with lanes A, B: every node with `laneId` A has its centre x inside band A; band B is right of A; band headers at top.
  - LR: bands become rows (node centre y inside its band).
  - Roleless node inherits the band of its first predecessor; roleless start sits in the first band.
  - Decision ports: the „Ja“ edge leaves the decision on the flow-direction side, „Nein“ on the right (TB) / bottom (LR).
  - A note is placed right of (TB) / below (LR) its node, not overlapping any node box.
  - No two node boxes overlap (all fixtures).
  - Cycle (end of path → earlier step) and an orphan node: resolves, all nodes positioned.
  - 0 lanes: no bands, plain ELK.
  - Performance: the 500-node fixture (6 lanes, 40 decisions, 5 loops) resolves in < 1000 ms.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement: ELK `layered` for the order along the flow (`elk.direction` DOWN/RIGHT, decision ports with `FIXED_SIDE`), then move each node across the flow into its band (band width = widest node in band + 2 × 40 px gap), resolve collisions inside a band by shifting along the flow, and route edges orthogonally between the new positions. Notes are attached after the main layout.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(flow): ELK layout with strict role lanes`.

### Task 4: SVG renderer

**Files:**
- Create: `features/flow/render/{shapes.tsx,flow-svg.tsx}`
- Test: `features/flow/render/flow-svg.test.tsx`

**Interfaces:**
- Consumes: `Layout` (Task 3), `FlowData` (Task 1).
- Produces: `<NodeShape node={FlowNode} box={Positioned} selected?={boolean} />` (SVG `<g>`), `<FlowSvg data={FlowData} layout={Layout} theme="light" | "dark" showPlaceholders={boolean} />` (complete `<svg>` with `viewBox`, lanes, edges with arrowheads and labels, nodes), `AMPEL: Record<Ampel, { fill: string; pattern: "none" | "stripes" | "dots" | "cross" | "grid" | "wave"; label: string }>` with labels `Rot`, `Orange`, `Gelb`, `Grün`, `Blau`.

- [ ] **Step 1: Write the failing tests** (Testing Library):
  - Each `NodeKind` renders its shape (`start/end` rounded rect with rx = height/2, `decision` polygon with 4 points, `timed` has an `aria-label="zeitkritisch"` clock icon and shows `time`, `note` dashed stroke).
  - Ampel red → fill plus pattern `stripes` plus the text „Rot“ in the node.
  - Text with `<script>alert(1)</script>` appears as text content, no `<script>` element in the output.
  - `showPlaceholders` true → unconnected decision port shows „+ Nein“; false → no placeholder.
  - `theme="light"` uses light colours even if the document has `class="dark"`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Pure SVG, no `foreignObject`, no external refs; fonts referenced as `font-family: Geist, sans-serif`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(flow): SVG renderer shared by editor and exports`.

### Task 5: Browser storage and backup file

**Files:**
- Create: `features/flow/storage/drafts.ts`, `features/flow/model/backup.ts`
- Test: `features/flow/storage/drafts.test.ts`, `features/flow/model/backup.test.ts`

**Interfaces:**
- Consumes: `createFlowDoc`, `readFlow`, `FlowData` (Task 1).
- Produces:
  - `type DraftInfo = { id: string; title: string; updatedAt: number }`
  - `listDrafts(): Promise<DraftInfo[]>` (newest first), `createDraft(title?: string): Promise<string>`, `openDraft(id: string): Promise<{ doc: Y.Doc; close: () => void } | null>` (null if unknown id), `renameDraft(id, title)`, `deleteDraft(id)`, `storageAvailable(): Promise<boolean>`.
  - `toBackup(doc: Y.Doc): string` (JSON `{ format: "fend-flow", version: 1, data: FlowData }`), `parseBackup(text: string): { ok: true; data: FlowData } | { ok: false; error: "INVALID_JSON" | "WRONG_FORMAT" | "UNSUPPORTED_VERSION" | "TOO_LARGE" | "INVALID_CONTENT" }`, `docFromData(data: FlowData): Y.Doc`.

- [ ] **Step 1: Write the failing tests** (with `fake-indexeddb/auto`):
  - create → list shows it; rename; delete removes doc and index entry; `openDraft("unknown")` → null.
  - Two `openDraft` handles on one id (two tabs): edit in each, close both, reopen → both edits present.
  - `toBackup` → `parseBackup` round trip equals `readFlow`.
  - `parseBackup` rejects: invalid JSON, other `format`, `version: 2`, text > 2 MB (`TOO_LARGE`), unknown `kind`, more than one start, edge to a missing node, > 6 lanes (`INVALID_CONTENT`).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Index in its own IndexedDB store `fend-flow-index`; each draft in `y-indexeddb` database `fend-flow-<id>`; ids `crypto.randomUUID()`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(flow): browser drafts and .fend.json backup`.

### Task 6: Editor pages and interaction

**Files:**
- Create: `app/[locale]/flow/page.tsx`, `app/[locale]/flow/lokal/[id]/page.tsx`, `features/flow/editor/{flow-editor.tsx,toolbar.tsx,sidebar.tsx,draft-list.tsx,hints.tsx}`
- Modify: `app/[locale]/page.tsx` (CTA „Flowchart erstellen“ → `/flow`; tool card Flow → `/flow`, tag „Neu“), `messages/de.json` + `en.json` (namespace `flow`)
- Test: `apps/web/e2e/flow-editor.spec.ts`

**Interfaces:**
- Consumes: Tasks 1–5 (`openDraft`, ops, `layoutInWorker`, `NodeShape`, `storageAvailable`).
- Produces: route `/de/flow` (list + „Neuer Ablauf“ + „Datei öffnen“), route `/de/flow/lokal/[id]`; `<FlowEditor draftId={string} />` client component; unknown id renders an in-page „Entwurf nicht gefunden“ panel with link to `/de/flow` (no `notFound()`, Plan-1 note).

- [ ] **Step 1: Write the failing e2e tests** (`@prod` on the first four):
  - Start page button „Flowchart erstellen“ → `/de/flow`; „Neuer Ablauf“ → editor with Start, Schritt, Ende; guest hint text visible; patient hint shown once on create.
  - Select „Schritt“, press Enter → new step between Schritt and Ende; Tab → decision; type text with F2; reload → all present.
  - Strg+Z undoes the last add; Entf on start does nothing (start stays).
  - Lanes: add „Pflege“, „Ärzt:in“, assign a step to „Ärzt:in“ → its box lies inside that band (read from `data-lane` and bounding boxes).
  - Unknown id `/de/flow/lokal/00000000-0000-0000-0000-000000000000` → „Entwurf nicht gefunden“, status 200, works without JS.
  - Storage blocked (`page.addInitScript` deletes `window.indexedDB`) → editor opens, message „Speichern im Browser nicht möglich – exportiere als Datei.“
  - Nodes cannot be dragged (drag a node 100 px → position unchanged after layout).
  - Toolbar „Richtung“ switches TB ↔ LR (Ende moves from below to right of Start).
  - Select an edge → sidebar field „Beschriftung“ → label shown on the edge.
  - Sidebar „Aushang“ (no node selected): fields Titel, Organisation, Version, gültig ab, freigegeben von → stored in `meta` (reload keeps them).
  - Draft list: rename a draft; delete asks „Entwurf endgültig löschen?“ and removes it from the list.
  - No third-party requests and no CSP violations on `/de/flow/lokal/<id>` (reuse the helper from `privacy.spec.ts`).
- [ ] **Step 2:** `pnpm e2e` (single spec) → FAIL.
- [ ] **Step 3:** Implement. React Flow with `nodesDraggable={false}`, custom node type wrapping `NodeShape`, positions from `layoutInWorker` (debounced 150 ms, 200 ms transition), keyboard per spec 7.2, sidebar for type/text/lane/ampel/time, minimap from 50 nodes, „Alles zeigen“. Editor and ELK loaded via `next/dynamic` with `ssr: false`.
- [ ] **Step 4:** Run spec → PASS; `pnpm e2e` and `pnpm e2e:prod` green (worker loads under the production CSP).
- [ ] **Step 5:** Commit `feat(flow): editor pages, keyboard editing, guest mode`.

### Task 7: Exports and poster PDF

**Files:**
- Create: `features/flow/export/{raster.ts,pdf.ts}`, `features/flow/editor/export-dialog.tsx`, `apps/web/src/assets/fonts/Geist-Regular.ttf` (copied from the `geist` package)
- Test: `features/flow/export/pdf.test.ts`, `apps/web/e2e/flow-export.spec.ts`

**Interfaces:**
- Consumes: `FlowSvg`, `Layout`, `FlowData`, `toBackup`, `parseBackup`, `docFromData`.
- Produces: `svgString(data: FlowData, layout: Layout): string`; `pngBlob(svg: string, scale = 2): Promise<Blob>`; `pdfBlob(data, layout): Promise<Blob>`; `type PosterOptions = { paper: "A4" | "A3"; orientation: "portrait" | "landscape" }`; `posterScale(layout: Layout, opts: PosterOptions): { scale: number; minFontPt: number; tooSmall: boolean }` (tooSmall when `minFontPt < 9`); `posterBlob(data, layout, opts): Promise<Blob>`.

- [ ] **Step 1: Write the failing tests:**
  - `posterScale`: a 3-node layout on A4 portrait → `tooSmall` false; the 500-node fixture on A4 portrait → `tooSmall` true, on A3 landscape `minFontPt` larger than on A4 portrait.
  - `posterBlob` (jsPDF in Node): one page; page text contains title, „Version“, „gültig ab“, „freigegeben von“, organisation, „Ersetzt keine lokale SOP oder ärztliche Anordnung.“ and the print date; „Größe ≥ 38,5 °C“ extracts unchanged (font embedded).
  - e2e: export menu downloads `*.png`, `*.svg`, `*.pdf`, `*-aushang.pdf`, `*.fend.json`; patient hint appears before the first export only; with an open „Nein“ port a hint „Offene Ausgänge“ appears; „Datei öffnen“ with the downloaded `.fend.json` creates a second draft with the same nodes; a hostile file (`<script>` text, version 2) is rejected with a German message.
  - e2e: the 9 pt warning shows for the 500-node fixture on A4 and offers A3/quer.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Exports always render `<FlowSvg theme="light" showPlaceholders={false}>`. Poster: header 18 mm, footer 10 mm, margins 10 mm; diagram scaled uniformly into the rest.
- [ ] **Step 4:** Run → PASS; whole suite green.
- [ ] **Step 5:** Commit `feat(flow): PNG/SVG/PDF export, one-page poster, backup file`.

### Task 8: Hardening and docs

**Files:**
- Modify: `apps/web/e2e/flow-editor.spec.ts` (500-node test), `README.md` (Flow section), `docs/superpowers/ledgers/` (new ledger for Plan 2a)
- Test: as listed

- [ ] **Step 1: Write the failing tests:** opening the 500-node fixture renders all nodes within 3 s and stays interactive (add a step → layout updated < 2 s); route `/de` does not load the ELK or jsPDF chunks (check network requests on `/de`).
- [ ] **Step 2:** Run → FAIL (or record numbers if already green, then add the bundle check).
- [ ] **Step 3:** Fix what fails (dynamic imports, memoised node components).
- [ ] **Step 4:** Run the full suite: `pnpm test`, `pnpm e2e`, `pnpm e2e:prod`, `pnpm lint`, `pnpm typecheck`, `pnpm docker:check`.
- [ ] **Step 5:** Commit `chore(flow): performance checks and docs`.

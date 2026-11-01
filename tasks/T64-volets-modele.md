# T64 — Terminal en volets : modèle et store

| | |
|---|---|
| **Jalon** | M10 — Nouvelles fonctions (lot 9) |
| **Dépend de** | T63 |
| **Lire avant** | `docs/10-fonctions-a-venir.md` § « Terminal en volets » ; `docs/01-architecture.md` § 6 (sessions) ; `docs/02-decisions.md` (état immuable) |
| **Livrable** | `src/features/sessions/pane-model.ts` (nouveau), `src/features/sessions/runs.ts` (nouveau), `src/features/sessions/session-run.ts` (nouveau, extrait de `store.ts`), `store.ts`, `session-ports.ts` ; `src/features/sessions/pane-model.test.ts`, `src/features/sessions/panes-store.test.ts` |

## Pourquoi

Un onglet SSH doit pouvoir se partager en volets, chacun une session à part entière (sa tentative, son contrôle de
flux de T50). Cette fiche pose le modèle et le store, **sans interface** : le rendu, le focus et les raccourcis
viennent en T64b, la fermeture et la reconnexion par volet en T64c.

## Le modèle retenu

- `sessions` reste la liste des **onglets** : la barre d'onglets, T59 (ordre, doublon, fermetures) et T60
  (réouverture) ne changent pas. La forme de `Session` est figée par son test : on ne lui ajoute rien.
- Un onglet partagé a une entrée dans `layouts` (clé : l'id de l'onglet). Son premier volet est l'onglet lui-même
  (sa `Session`, son port, son `runId`) ; les autres volets sont des `Session` à part, rangées dans `layout.panes`,
  chacune avec son id, son port (`registerSessionPort(paneId)`) et ses tentatives.
- Un onglet absent de `layouts` a un seul volet : lui-même (tout le code actuel continue de marcher).

## À réutiliser (ne pas réécrire)

- `newSession`, `applySessionEvent`, `restartSession` (`session-model.ts`) : un volet est une `Session` comme une
  autre.
- `registerSessionPort`, `removeSessionPort`, `sendSessionSize` (`session-ports.ts`).
- `start` et `openBackend` (`store.ts`) : déplacés tels quels dans `session-run.ts`, puis adaptés pour trouver la
  session d'un volet.

## Contrat

### `pane-model.ts` (pur)

```ts
/** Side by side (`right`: the new pane on the right) or stacked (`down`: the new pane below). */
export type SplitDirection = "right" | "down";

/** A tab's layout: one pane, or a split in two, each side a layout itself. */
export type PaneNode =
  | { type: "pane"; id: string }
  | { type: "split"; direction: SplitDirection; first: PaneNode; second: PaneNode };

/** A split tab: its tree (whose leaves are the tab's own id and the ids of `panes`), the focused pane, and the
 *  sessions of the panes other than the tab itself. */
export interface TabLayout {
  tree: PaneNode;
  activePane: string;
  panes: readonly Session[];
}

/** The most panes one tab holds. */
export const MAX_PANES = 4;

/** The pane ids in reading order (the first side before the second). */
export function paneIds(node: PaneNode): string[];
/** `id` replaced by a split of `direction`: `id` first, `newId` second. Unknown `id`: `node` itself. */
export function splitPane(node: PaneNode, id: string, direction: SplitDirection, newId: string): PaneNode;
/** Without `id`: its sibling takes the place of their split. The last pane: `null`. Unknown `id`: `node` itself. */
export function removePane(node: PaneNode, id: string): PaneNode | null;
/** The pane `delta` steps from `id` in reading order, wrapping around. Unknown `id`: the first pane. */
export function nextPane(node: PaneNode, id: string, delta: 1 | -1): string;
```

Chaque fonction rend un **nouvel** arbre (ou l'arbre reçu, inchangé, quand il n'y a rien à faire) et ne modifie
jamais celui qu'elle reçoit.

### `runs.ts` (pur) — une session d'onglet ou de volet, par son id

```ts
/** The session of a tab or of a pane, by its id; null when none. */
export function findRun(
  sessions: readonly Session[],
  layouts: Readonly<Record<string, TabLayout>>,
  id: string,
): Session | null;
/** The tab a session belongs to: its own id for a tab, its tab's id for a pane, null when none. */
export function tabOfRun(
  sessions: readonly Session[],
  layouts: Readonly<Record<string, TabLayout>>,
  id: string,
): string | null;
/** `sessions` and `layouts` with the session `id` (tab or pane) replaced by `update(session)`: new objects for
 *  what changed, the same objects for the rest. Unknown `id`: both returned as they are. */
export function mapRun(
  state: { sessions: readonly Session[]; layouts: Readonly<Record<string, TabLayout>> },
  id: string,
  update: (session: Session) => Session,
): { sessions: readonly Session[]; layouts: Record<string, TabLayout> };
```

### Store (`useSessions`)

Nouveaux champ et actions :

```ts
/** The split tabs, by tab id. A tab absent here has one pane: itself. */
layouts: Record<string, TabLayout>;
/** Split the focused pane of a terminal (`ssh`) tab: a new pane on the same target, focused, its own session
 *  started at once. Returns its id, or null (not an SSH tab, or already `MAX_PANES` panes). */
splitPane: (tabId: string, direction: SplitDirection) => string | null;
/** Focus a pane of a tab (and make that tab active). An unknown pane: nothing. */
focusPane: (tabId: string, paneId: string) => void;
/** Move the focus to the next or previous pane of the active tab, wrapping. One pane: nothing. */
focusNextPane: (delta: 1 | -1) => void;
```

- Un volet neuf : `newSession(paneId, titre de l'onglet, cible de l'onglet, "ssh")`, `registerSessionPort(paneId)`,
  puis `start(paneId, paneId)`. Le premier partage crée le `layout` (arbre `{ type: "pane", id: tabId }` partagé).
- `start` (dans `session-run.ts`) applique les événements à la session **de l'onglet ou du volet** de ce `runId`
  (`findRun` / `mapRun`), avec les mêmes gardes qu'aujourd'hui (un événement d'une ancienne tentative est ignoré).
  `session-ports.ts` fait de même pour lire la session courante d'un port et y ranger sa taille.
- `close(tabId)` ferme aussi **chaque volet** de l'onglet : questions retirées (`dropSession(runId)`),
  `ipc.sessionClose(runId)`, `removeSessionPort(paneId)` ; puis l'entrée de `layouts` disparaît.
- Rien d'autre ne change dans cette fiche : fermer ou reconnecter **un** volet, c'est T64c.

## Pièges

- `store.ts` fait déjà 356 lignes : y ajouter les volets sans en sortir `start` / `openBackend` (vers
  `session-run.ts`) dépasserait 400 lignes. Le module `session-run.ts` et `store.ts` s'importent l'un l'autre comme
  `session-ports.ts` le fait déjà : `useSessions` n'est lu qu'à l'intérieur des fonctions.
- Les sélecteurs zustand des composants qui liront `layouts` (T64b) : la donnée brute, puis `useMemo`.
- Les tests existants remettent le store à zéro avec `{ sessions: [], activeId: null, closing: null }` : `layouts`
  doit avoir `{}` pour valeur initiale, et ne jamais être `undefined`.
- `tabIds`, `savedTabsOf`, la barre d'onglets : ne lisent que `sessions`, ne pas y mêler les volets.

## Tests du contrat

### `src/features/sessions/pane-model.test.ts`

```ts
// T64: a tab's panes are a tree of splits; every change builds a new tree and leaves the old one as it was.
import { describe, expect, test } from "vitest";
import { MAX_PANES, nextPane, type PaneNode, paneIds, removePane, splitPane } from "./pane-model";

const leaf = (id: string): PaneNode => ({ type: "pane", id });
const one = leaf("a");

describe("pane tree", () => {
  test("a split puts the new pane after the one it splits", () => {
    const right = splitPane(one, "a", "right", "b");
    expect(right).toEqual({ type: "split", direction: "right", first: leaf("a"), second: leaf("b") });

    const down = splitPane(right, "a", "down", "c");
    expect(down).toEqual({
      type: "split",
      direction: "right",
      first: { type: "split", direction: "down", first: leaf("a"), second: leaf("c") },
      second: leaf("b"),
    });
    expect(paneIds(down)).toEqual(["a", "c", "b"]);
    expect(paneIds(right)).toEqual(["a", "b"]);
    expect(one).toEqual(leaf("a"));
    expect(splitPane(right, "zz", "down", "c")).toBe(right);
  });

  test("removing a pane gives its place to its sibling", () => {
    const tree = splitPane(splitPane(one, "a", "right", "b"), "a", "down", "c");
    expect(removePane(tree, "c")).toEqual({
      type: "split",
      direction: "right",
      first: leaf("a"),
      second: leaf("b"),
    });
    expect(removePane(tree, "b")).toEqual({
      type: "split",
      direction: "down",
      first: leaf("a"),
      second: leaf("c"),
    });
    expect(removePane(one, "a")).toBeNull();
    expect(removePane(tree, "zz")).toBe(tree);
    expect(paneIds(tree)).toEqual(["a", "c", "b"]);
  });

  test("the next pane follows the reading order and wraps", () => {
    const tree = splitPane(splitPane(one, "a", "right", "b"), "a", "down", "c");
    expect(nextPane(tree, "a", 1)).toBe("c");
    expect(nextPane(tree, "b", 1)).toBe("a");
    expect(nextPane(tree, "a", -1)).toBe("b");
    expect(nextPane(tree, "zz", 1)).toBe("a");
    expect(nextPane(one, "a", 1)).toBe("a");
    expect(MAX_PANES).toBe(4);
  });
});
```

### `src/features/sessions/panes-store.test.ts`

```ts
// T64: a terminal tab splits into panes, each its own session with its own run and port; the tab row, the saved
// tabs and the other tabs do not change; closing the tab closes every pane.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { SessionEvent } from "@/bindings/SessionEvent";
import { ipc } from "@/lib/ipc";
import { paneIds } from "./pane-model";
import { savedTabsOf } from "./restore-tabs";
import { findRun, tabOfRun } from "./runs";
import { getSessionPort } from "./session-ports";
import { useSessions } from "./store";
import { tabIds } from "./tabs";

const quick = { type: "quick", host: "10.0.0.1", port: 22, username: null } as const;
const saved = { type: "saved", connectionId: "a1000000-0000-4000-8000-000000000106" } as const;
const handlers = new Map<string, (event: SessionEvent) => void>();

beforeEach(() => {
  handlers.clear();
  vi.spyOn(ipc, "sshOpen").mockImplementation((sessionId, _target, _size, callbacks) => {
    handlers.set(sessionId, callbacks.onEvent);
    return Promise.resolve();
  });
  vi.spyOn(ipc, "sftpOpen").mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  useSessions.setState({ sessions: [], activeId: null, closing: null, layouts: {} });
});

function split(tabId: string, direction: "right" | "down"): string {
  const id = useSessions.getState().splitPane(tabId, direction);
  if (!id) throw new Error("the split was refused");
  return id;
}

describe("panes", () => {
  test("a split opens a new session in the same tab, focused", () => {
    const tab = useSessions.getState().open(saved, "nas");
    const right = split(tab, "right");
    const down = split(tab, "down");

    const { sessions, layouts } = useSessions.getState();
    expect(tabIds(sessions, false)).toEqual([tab]);
    expect(savedTabsOf(sessions)).toHaveLength(1);
    const layout = layouts[tab];
    expect(paneIds(layout.tree)).toEqual([tab, right, down]);
    expect(layout.activePane).toBe(down);
    expect(layout.panes.map((pane) => pane.id)).toEqual([right, down]);
    expect(layout.panes.every((pane) => pane.title === "nas" && pane.kind === "ssh")).toBe(true);
    expect(layout.panes.map((pane) => pane.target)).toEqual([saved, saved]);
    expect([...handlers.keys()]).toEqual([tab, right, down]);
    expect(getSessionPort(right)).not.toBeNull();
    expect(tabOfRun(sessions, layouts, down)).toBe(tab);
    expect(tabOfRun(sessions, layouts, tab)).toBe(tab);
  });

  test("an event of a pane's run changes that pane only", () => {
    const tab = useSessions.getState().open(quick, "quick");
    const pane = split(tab, "right");
    handlers.get(pane)?.({ type: "connected" });

    const { sessions, layouts } = useSessions.getState();
    expect(findRun(sessions, layouts, pane)?.status).toBe("connected");
    expect(findRun(sessions, layouts, tab)?.status).toBe("connecting");
  });

  test("only a terminal tab splits, and into MAX_PANES at most", () => {
    const sftp = useSessions.getState().open(quick, "files", "sftp");
    expect(useSessions.getState().splitPane(sftp, "right")).toBeNull();

    const tab = useSessions.getState().open(quick, "quick");
    split(tab, "right");
    split(tab, "down");
    split(tab, "right");
    expect(useSessions.getState().splitPane(tab, "down")).toBeNull();
    expect(paneIds(useSessions.getState().layouts[tab].tree)).toHaveLength(4);
  });

  test("the focus walks the panes of the active tab", () => {
    const tab = useSessions.getState().open(quick, "quick");
    const a = split(tab, "right");
    const b = split(tab, "down");
    const { focusNextPane, focusPane } = useSessions.getState();

    focusNextPane(1);
    expect(useSessions.getState().layouts[tab].activePane).toBe(tab);
    focusNextPane(-1);
    expect(useSessions.getState().layouts[tab].activePane).toBe(b);
    const other = useSessions.getState().open(quick, "other");
    expect(useSessions.getState().activeId).toBe(other);
    focusPane(tab, a);
    expect(useSessions.getState().activeId).toBe(tab);
    expect(useSessions.getState().layouts[tab].activePane).toBe(a);
  });

  test("closing the tab closes every pane's session and forgets its layout", () => {
    const close = vi.spyOn(ipc, "sessionClose").mockResolvedValue(undefined);
    const tab = useSessions.getState().open(quick, "quick");
    const pane = split(tab, "right");

    useSessions.getState().close(tab);
    expect(close).toHaveBeenCalledWith(tab);
    expect(close).toHaveBeenCalledWith(pane);
    expect(useSessions.getState().layouts[tab]).toBeUndefined();
    expect(getSessionPort(pane)).toBeNull();
    expect(useSessions.getState().sessions).toEqual([]);
  });
});
```

## Étapes

1. Les tests : `node scripts/contract-tests.mjs T64`.
2. `pane-model.ts` : `npx vitest run src/features/sessions/pane-model.test.ts`.
3. `runs.ts`, `session-run.ts` (déplacement de `start` / `openBackend`, sans changer leur comportement), puis
   `npx vitest run src/features/sessions` : **tous** les tests existants des sessions restent verts avant d'aller plus
   loin.
4. Le store (`layouts`, `splitPane`, `focusPane`, `focusNextPane`, `close`) et `session-ports.ts` :
   `npm run typecheck`, `npx vitest run src/features/sessions src/features/terminal`.
5. `npm run format`, `npm run review`, cases, statut, commit `feat: split a terminal tab into panes, model and store
   (T64)`.

## Critères d'acceptation

- [x] `npm run review` passe, et `node scripts/contract-tests.mjs T64 --check` affiche `OK` partout.
- [x] `wc -l src/features/sessions/store.ts` : 400 lignes au plus.
- [x] Aucun test existant modifié ; aucune nouvelle exception `project-rules: allow`.

## À regarder par Florian

Rien à l'écran dans cette fiche (l'interface vient en T64b).

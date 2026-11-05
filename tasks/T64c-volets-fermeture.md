# T64c — Terminal en volets : fermer et reconnecter un volet (store)

| | |
|---|---|
| **Jalon** | M10 — Nouvelles fonctions (lot 9) |
| **Dépend de** | T64b |
| **Lire avant** | `docs/10-fonctions-a-venir.md` § « Terminal en volets » ; `tasks/T64-volets-modele.md` § « Le modèle retenu » |
| **Livrable** | `src/features/sessions/store.ts` (ou un module `pane-actions.ts` qu'il appelle), `runs.ts` ; `src/features/sessions/panes-close.test.ts` |

## Pourquoi

Avec T64b, on partage un onglet mais on ne referme pas un volet seul, et on ne relance pas un volet seul. Cette fiche
donne au store la fermeture et la reconnexion d'un volet. L'interface qui s'en sert (raccourci, cartes, dialogue,
pastille, barre d'état) est l'objet de T64d : **aucun composant React ne change ici**.

## À réutiliser (ne pas réécrire)

- `removePane`, `nextPane`, `paneIds`, `findRun`, `mapRun`, `tabOfRun` (T64) ; `restartSession` ; `start`
  (`session-run.ts`).
- `requestCloseMany` / `closing` (T59) : la même confirmation, étendue aux volets.

## Contrat

### Store

```ts
/** The pane being confirmed for closing, or null. */
closingPane: { tabId: string; paneId: string } | null;
/** Close one pane of a tab now (its prompts dropped, its run closed, its port removed). The tab's own pane can be
 *  closed too: the tab stays in `sessions` with its other panes. The last pane closes the whole tab. */
closePane: (tabId: string, paneId: string) => void;
/** Close one pane, after a confirmation when it is connected and confirmation is on (`closingPane`). */
requestClosePane: (tabId: string, paneId: string) => void;
confirmClosePane: () => void;
cancelClosePane: () => void;
```

- Après `closePane` : le volet quitte l'arbre (`removePane`) et, s'il n'est pas le premier, `layout.panes`. Le focus
  va au **premier volet** (ordre de lecture) de ce qui a pris sa place. Un arbre réduit au seul `tabId` : l'entrée de
  `layouts` disparaît (l'onglet redevient simple). Un arbre réduit à un autre volet : le `layout` reste (un volet).
- `reconnect(id)` accepte aussi l'id d'un volet : nouvelle tentative de **ce** volet (`restartSession` sur sa
  session, nouveau `runId`, `start`), l'onglet devient actif et le volet prend le focus.
- `requestClose(tabId)` / `requestCloseMany` : un onglet partagé compte comme connecté si **un des volets de son
  arbre** l'est ; le confirmer ferme tout l'onglet. `close(tabId)` ne change pas (T64 : tous les volets).
- Tant qu'un volet attend sa confirmation, un événement qui le fait sortir de l'état `connected` retire
  `closingPane` (même règle que `closing`, T59).

## Pièges

- Fermer le **premier** volet ne retire pas l'onglet de `sessions` : sa `Session` reste la fiche de l'onglet (titre,
  cible, ordre, T60). Seuls son `runId` est fermé et son port retiré ; il ne figure plus dans l'arbre.
- Un onglet dont le premier volet est fermé reste partagé (`layouts[tabId]` existe) même avec un seul volet.
  `close(tabId)` ferme alors les sessions des volets **de son arbre** : le `runId` de l'onglet n'est refermé que s'il
  y figure encore (pas de second `sessionClose` pour une session déjà fermée).
- `store.ts` reste sous 400 lignes : la logique des volets peut aller dans `pane-actions.ts`, appelé par le store.

## Tests du contrat

### `src/features/sessions/panes-close.test.ts`

```ts
// T64c: a pane closes alone (the tab's own pane too), the last pane closes the tab, a connected pane asks first,
// and a pane reconnects alone.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { SessionEvent } from "@/bindings/SessionEvent";
import { useSettings } from "@/features/settings/store";
import { ipc } from "@/lib/ipc";
import { MOCK_SETTINGS } from "@/lib/mock/data";
import { paneIds } from "./pane-model";
import { findRun } from "./runs";
import { getSessionPort } from "./session-ports";
import { useSessions } from "./store";
import { tabIds } from "./tabs";

const quick = { type: "quick", host: "10.0.0.1", port: 22, username: null } as const;
const handlers = new Map<string, (event: SessionEvent) => void>();
let closed: string[] = [];

beforeEach(() => {
  handlers.clear();
  closed = [];
  vi.spyOn(ipc, "sshOpen").mockImplementation((sessionId, _target, _size, callbacks) => {
    handlers.set(sessionId, callbacks.onEvent);
    return Promise.resolve();
  });
  vi.spyOn(ipc, "sessionClose").mockImplementation((sessionId) => {
    closed.push(sessionId);
    return Promise.resolve();
  });
  useSettings.setState({
    settings: { ...MOCK_SETTINGS, ui: { ...MOCK_SETTINGS.ui, confirmCloseActiveSession: true } },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  useSessions.setState({
    sessions: [],
    activeId: null,
    closing: null,
    closingPane: null,
    layouts: {},
  });
});

function openSplit(): { tab: string; pane: string } {
  const tab = useSessions.getState().open(quick, "quick");
  const pane = useSessions.getState().splitPane(tab, "right");
  if (!pane) throw new Error("the split was refused");
  return { tab, pane };
}

describe("closing panes", () => {
  test("a pane closes alone and the focus goes to the one left", () => {
    const { tab, pane } = openSplit();
    useSessions.getState().closePane(tab, pane);

    expect(closed).toEqual([pane]);
    expect(getSessionPort(pane)).toBeNull();
    expect(useSessions.getState().layouts[tab]).toBeUndefined();
    expect(tabIds(useSessions.getState().sessions, false)).toEqual([tab]);
  });

  test("the tab's own pane closes too, and the tab stays with the other one", () => {
    const { tab, pane } = openSplit();
    useSessions.getState().closePane(tab, tab);

    expect(closed).toEqual([tab]);
    expect(getSessionPort(tab)).toBeNull();
    const layout = useSessions.getState().layouts[tab];
    expect(paneIds(layout.tree)).toEqual([pane]);
    expect(layout.activePane).toBe(pane);
    expect(tabIds(useSessions.getState().sessions, false)).toEqual([tab]);

    useSessions.getState().close(tab);
    expect(closed).toEqual([tab, pane]);
    expect(useSessions.getState().sessions).toEqual([]);
  });

  test("the last pane closes the tab", () => {
    const { tab, pane } = openSplit();
    useSessions.getState().closePane(tab, pane);
    useSessions.getState().closePane(tab, tab);
    expect(useSessions.getState().sessions).toEqual([]);
    expect(closed).toEqual([pane, tab]);
  });

  test("a connected pane asks first; one that disconnects meanwhile drops the question", () => {
    const { tab, pane } = openSplit();
    handlers.get(pane)?.({ type: "connected" });
    useSessions.getState().requestClosePane(tab, pane);
    expect(useSessions.getState().closingPane).toEqual({ tabId: tab, paneId: pane });
    expect(closed).toEqual([]);
    useSessions.getState().cancelClosePane();
    expect(useSessions.getState().closingPane).toBeNull();

    useSessions.getState().requestClosePane(tab, pane);
    handlers.get(pane)?.({ type: "closed", reason: "remoteClosed", exitStatus: 0 });
    expect(useSessions.getState().closingPane).toBeNull();

    handlers.get(tab)?.({ type: "connected" });
    useSessions.getState().requestClosePane(tab, tab);
    useSessions.getState().confirmClosePane();
    expect(closed).toEqual([tab]);
  });

  test("a split tab is connected when one of its panes is", () => {
    const { tab, pane } = openSplit();
    handlers.get(pane)?.({ type: "connected" });
    useSessions.getState().requestClose(tab);
    expect(useSessions.getState().closing).toEqual([tab]);
    useSessions.getState().confirmClose();
    expect(closed).toHaveLength(2);
    expect(closed).toEqual(expect.arrayContaining([tab, pane]));
  });
});

describe("reconnecting a pane", () => {
  test("a new attempt of that pane only, focused", () => {
    const { tab, pane } = openSplit();
    handlers.get(pane)?.({ type: "closed", reason: "remoteClosed", exitStatus: 0 });
    useSessions.getState().focusPane(tab, tab);

    useSessions.getState().reconnect(pane);
    const { sessions, layouts } = useSessions.getState();
    const again = findRun(sessions, layouts, pane);
    expect(again?.status).toBe("connecting");
    expect(again?.runId).not.toBe(pane);
    expect(findRun(sessions, layouts, tab)?.runId).toBe(tab);
    expect(layouts[tab].activePane).toBe(pane);
    expect([...handlers.keys()]).toEqual([tab, pane, again?.runId]);
  });
});
```

## Étapes

1. Les tests : `node scripts/contract-tests.mjs T64c`.
2. Le store (`closePane`, `requestClosePane`, `closingPane`, `reconnect` d'un volet, connecté si un volet l'est) :
   `npx vitest run src/features/sessions`.
3. `npm run format`, `npm run review`, cases, statut, commit
   `feat: close or reconnect one pane in the sessions store (T64c)`.

## Critères d'acceptation

- [ ] `npm run review` passe, et `node scripts/contract-tests.mjs T64c --check` affiche `OK` partout.
- [x] `wc -l src/features/sessions/store.ts` : 400 lignes au plus.
- [x] Aucune nouvelle exception `project-rules: allow`.
- [x] Aucun fichier `.tsx` modifié.

## À regarder par Florian

Rien à l'écran : la fiche ne touche que le store. T64d le rend visible.

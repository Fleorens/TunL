// The Settings tab — Saved commands: the snippets TunL can send to a tab. Lists them (name, first line, scope),
// each with an « Edit » and a « Delete » (after a confirmation). A « New command » opens the create dialog.

import { Pencil, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Connection } from "@/bindings/Connection";
import type { Group } from "@/bindings/Group";
import type { Snippet } from "@/bindings/Snippet";
import { IconButton } from "@/components/IconButton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useConnections } from "@/features/connections/store";
import { SettingGroup } from "@/features/settings/SettingRow";
import { useSnippets } from "@/features/snippets/store";
import { SnippetDialog } from "./SnippetDialog";

/** The targeted names of one snippet, in scope order; missing ids are omitted. Empty means « Everywhere ». */
function scopeNames(
  snippet: Snippet,
  connections: readonly Connection[],
  groups: readonly Group[],
): string[] {
  return snippet.scope
    .map((entry) =>
      entry.type === "connection"
        ? connections.find((connection) => connection.id === entry.id)?.name
        : groups.find((group) => group.id === entry.id)?.name,
    )
    .filter((name): name is string => Boolean(name));
}

/** The first line of a snippet's text, for the list. */
function firstLine(text: string): string {
  return text.split("\n")[0];
}

/** The « Delete » confirmation for one snippet, opened from its row. */
function DeleteDialog({
  snippet,
  open,
  onOpenChange,
  onDelete,
}: {
  snippet: Snippet;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("settings.snippets.deleteConfirm", { name: snippet.name })}
          </AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onDelete}>
            {t("common.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** One saved command: its name, first line, scope, and the « Edit » / « Delete » buttons. */
function SnippetRow({
  snippet,
  connections,
  groups,
  onEdit,
  onDelete,
}: {
  snippet: Snippet;
  connections: readonly Connection[];
  groups: readonly Group[];
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const [deleting, setDeleting] = useState(false);
  const names = scopeNames(snippet, connections, groups);
  const scope = snippet.scope.length === 0 ? t("settings.snippets.everywhere") : names.join(", ");
  return (
    <li aria-label={snippet.name} className="flex items-center gap-3 py-2">
      <div className="grid min-w-0 flex-1 gap-1">
        <span className="truncate text-sm">{snippet.name}</span>
        <span className="truncate font-mono text-xs text-muted-foreground">
          {firstLine(snippet.text)} · {scope}
        </span>
      </div>
      <IconButton
        variant="ghost"
        size="md"
        label={t("settings.snippets.edit", { name: snippet.name })}
        onClick={onEdit}
      >
        <Pencil className="size-4" />
      </IconButton>
      <IconButton
        variant="ghost"
        size="md"
        label={t("settings.snippets.delete", { name: snippet.name })}
        onClick={() => setDeleting(true)}
      >
        <Trash2 className="size-4" />
      </IconButton>
      <DeleteDialog
        snippet={snippet}
        open={deleting}
        onOpenChange={setDeleting}
        onDelete={() => {
          onDelete();
          setDeleting(false);
        }}
      />
    </li>
  );
}

/** The saved commands card: the note, the list (or the empty state), and the « New command » button. */
export function SnippetsSection() {
  const { t } = useTranslation();
  const { snippets, load, remove } = useSnippets();
  const { connections, groups } = useConnections();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Snippet | null>(null);

  const reload = useCallback(() => {
    void load();
  }, [load]);

  useEffect(() => {
    reload();
  }, [reload]);

  // Opens the dialog for a new command (null snippet) or an edit. The snippet is kept while the dialog closes, so
  // its title and fields do not switch to « New command » during the closing animation.
  const openDialog = useCallback((snippet: Snippet | null) => {
    setEditing(snippet);
    setDialogOpen(true);
  }, []);
  const closeDialog = useCallback(() => {
    setDialogOpen(false);
  }, []);

  return (
    <SettingGroup title={t("settings.sections.snippets")}>
      <p className="text-sm text-muted-foreground">{t("settings.snippets.notSecret")}</p>
      <div className="flex flex-col gap-3">
        {snippets.length === 0 ? (
          <p className="py-3 text-xs text-muted-foreground">{t("settings.snippets.empty")}</p>
        ) : (
          <ul aria-label={t("settings.sections.snippets")}>
            {snippets.map((snippet) => (
              <SnippetRow
                key={snippet.id}
                snippet={snippet}
                connections={connections}
                groups={groups}
                onEdit={() => openDialog(snippet)}
                onDelete={() => remove(snippet.id)}
              />
            ))}
          </ul>
        )}
        <Button variant="outline" className="self-start" onClick={() => openDialog(null)}>
          {t("settings.snippets.new")}
        </Button>
      </div>
      <SnippetDialog open={dialogOpen} snippet={editing} onOpenChange={closeDialog} />
    </SettingGroup>
  );
}

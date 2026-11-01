// Edit or create a saved command (T61b): name, command, an "Everywhere"/"Only on…" radio, and — with "Only on…" —
// checkboxes for groups then SSH connections. The dialog closes only when the store call succeeds.
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import type { Snippet } from "@/bindings/Snippet";
import type { SnippetInput } from "@/bindings/SnippetInput";
import type { SnippetScope } from "@/bindings/SnippetScope";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { FieldError } from "@/features/connections/editor/FieldError";
import { useConnections } from "@/features/connections/store";
import { useSnippets } from "@/features/snippets/store";

const formSchema = z.object({
  name: z.string().trim().min(1, { error: "required" }).max(100, { error: "tooLong" }),
  text: z.string().min(1, { error: "required" }),
  scope: z.enum(["everywhere", "some"]),
});

type FormValues = z.infer<typeof formSchema>;

interface SnippetDialogProps {
  open: boolean;
  snippet: Snippet | null;
  onOpenChange: (open: boolean) => void;
}

/** The edit/create dialog for a saved command (T61b). */
export function SnippetDialog({ open, snippet, onOpenChange }: SnippetDialogProps) {
  const { t } = useTranslation();
  const { create, update } = useSnippets();
  const { connections, groups } = useConnections();

  // The connections/groups checked under "Only on…": UI state, turned into the payload scope on submit. Seeded by
  // the effect below (the snippet being edited, or empty for a new one).
  const [entries, setEntries] = useState<SnippetScope[]>([]);
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: "", text: "", scope: "everywhere" },
    mode: "onBlur",
  });

  useEffect(() => {
    // Closing keeps the fields as they are (no flash of an empty form during the closing animation).
    if (!open) return;
    if (!snippet) {
      form.reset({ name: "", text: "", scope: "everywhere" });
      setEntries([]);
      return;
    }
    form.reset({
      name: snippet.name,
      text: snippet.text,
      scope: snippet.scope.length === 0 ? "everywhere" : "some",
    });
    setEntries(snippet.scope);
  }, [open, snippet, form]);

  const scope = form.watch("scope");
  const sshConnections = connections.filter((connection) => connection.settings.protocol === "ssh");

  function toggle(entry: SnippetScope) {
    setEntries((current) =>
      current.some((item) => item.type === entry.type && item.id === entry.id)
        ? current.filter((item) => !(item.type === entry.type && item.id === entry.id))
        : [...current, entry],
    );
  }

  // Ids of deleted (or no longer SSH) targets are not shown, so they are neither counted nor saved.
  const visible = entries.filter((entry) =>
    entry.type === "group"
      ? groups.some((group) => group.id === entry.id)
      : sshConnections.some((connection) => connection.id === entry.id),
  );

  async function onSubmit() {
    // « Only on… » with no checkbox: the message is already shown, and submitting would create an « Everywhere »
    // command (an empty scope is everywhere), so do not submit — the dialog stays open until one is checked.
    if (scope === "some" && visible.length === 0) return;
    const payload: SnippetInput = {
      name: form.getValues("name"),
      text: form.getValues("text"),
      scope: scope === "everywhere" ? [] : visible,
    };
    const ok = snippet ? await update(snippet.id, payload) : await create(payload);
    if (ok) {
      onOpenChange(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {snippet
              ? t("settings.snippets.editTitle", { name: snippet.name })
              : t("settings.snippets.newTitle")}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="snippet-name" className="text-sm">
              {t("settings.snippets.name")}
            </label>
            <Input id="snippet-name" {...form.register("name")} />
            <FieldError message={form.formState.errors.name?.message} />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="snippet-text" className="text-sm">
              {t("settings.snippets.text")}
            </label>
            <Textarea id="snippet-text" rows={5} className="font-mono" {...form.register("text")} />
            <FieldError message={form.formState.errors.text?.message} />
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm">{t("settings.snippets.scope")}</span>
            <RadioGroup
              value={scope}
              onValueChange={(value) => form.setValue("scope", value as FormValues["scope"])}
              className="flex flex-row gap-4"
            >
              <label htmlFor="scope-everywhere" className="flex items-center gap-2">
                <RadioGroupItem value="everywhere" id="scope-everywhere" />
                {t("settings.snippets.everywhere")}
              </label>
              <label htmlFor="scope-some" className="flex items-center gap-2">
                <RadioGroupItem value="some" id="scope-some" />
                {t("settings.snippets.scopeSome")}
              </label>
            </RadioGroup>
            {scope === "some" && visible.length === 0 && (
              <p className="text-sm text-muted-foreground">{t("settings.snippets.scopeEmpty")}</p>
            )}
          </div>

          {scope === "some" && (
            <div className="flex flex-col gap-3 max-h-48 overflow-auto">
              <div className="flex flex-col gap-2">
                {groups.map((group) => (
                  <label
                    key={group.id}
                    htmlFor={group.id}
                    className="flex items-center gap-2 text-sm"
                  >
                    <Checkbox
                      id={group.id}
                      checked={entries.some(
                        (entry) => entry.type === "group" && entry.id === group.id,
                      )}
                      onCheckedChange={() => toggle({ type: "group", id: group.id })}
                    />
                    {group.name}
                  </label>
                ))}
              </div>

              <div className="flex flex-col gap-2">
                {sshConnections.map((connection) => (
                  <label
                    key={connection.id}
                    htmlFor={connection.id}
                    className="flex items-center gap-2 text-sm"
                  >
                    <Checkbox
                      id={connection.id}
                      checked={entries.some(
                        (entry) => entry.type === "connection" && entry.id === connection.id,
                      )}
                      onCheckedChange={() => toggle({ type: "connection", id: connection.id })}
                    />
                    {connection.name}
                  </label>
                ))}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit">{t("common.save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

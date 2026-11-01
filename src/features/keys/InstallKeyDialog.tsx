// Install a public key on a connection over a short SFTP session (T62b): choose a key, install it, and — only when
// it changes the connection — offer to sign in with it. Closing while installing cancels the session.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { AppError } from "@/bindings/AppError";
import type { Connection } from "@/bindings/Connection";
import type { SshKeyFile } from "@/bindings/SshKeyFile";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useConnections } from "@/features/connections/store";
import { toInput } from "@/features/connections/to-input";
import { GenerateKeyDialog } from "@/features/keys/GenerateKeyDialog";
import { canUseKey, installKey } from "@/features/keys/install-key";
import { useSshKeys } from "@/features/keys/store";
import { describeError, toAppError } from "@/lib/errors";

/** A fingerprint too long to fit the row, cut with a trailing ellipsis. */
function truncate(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
}

/** The key to choose by default: the ed25519 pair, else the first one, else nothing. */
function defaultKeyName(keys: readonly SshKeyFile[]): string {
  return keys.find((key) => key.name === "id_ed25519")?.name ?? keys[0]?.name ?? "";
}

/** The install dialogue: a key to put on the server, the result, and the offer to switch to it. */
export function InstallKeyDialog({
  open,
  connection,
  onOpenChange,
}: {
  open: boolean;
  connection: Connection;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const keys = useSshKeys((state) => state.keys);
  const loadKeys = useSshKeys((state) => state.load);

  const [keyName, setKeyName] = useState("");
  // The latest name, read in the load callback to avoid clobbering a value the user already typed.
  const keyNameRef = useRef(keyName);
  keyNameRef.current = keyName;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"added" | "present" | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  // Aborts the install when the dialogue closes mid-flight, like closing the tab cancels a connection.
  const abortRef = useRef<AbortController | null>(null);

  // On open: reload the keys, clear the state, and default the choice once the list is back.
  useEffect(() => {
    if (!open) return;
    setKeyName("");
    setBusy(false);
    setResult(null);
    setError(null);
    void loadKeys().then(() => {
      if (keyNameRef.current === "") setKeyName(defaultKeyName(useSshKeys.getState().keys));
    });
  }, [open, loadKeys]);

  // Closing the dialogue (Escape, backdrop) cancels an install in progress.
  useEffect(() => {
    if (!open) abortRef.current?.abort();
  }, [open]);

  // The Sidebar unmounts the dialogue as it closes, before the effect above sees `open=false`: abort on unmount too.
  useEffect(() => () => abortRef.current?.abort(), []);

  const selectedKey = keys.find((key) => key.name === keyName) ?? null;

  const onKeyChange = (next: string): void => {
    setKeyName(next);
    setResult(null);
    setError(null);
  };

  const install = async (): Promise<void> => {
    const key = keys.find((item) => item.name === keyName);
    if (!key) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setResult(null);
    setError(null);
    try {
      const outcome = await installKey(connection.id, `${key.privatePath}.pub`, controller.signal);
      setResult(outcome === "added" ? "added" : "present");
    } catch (caught) {
      setError(toAppError(caught));
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const switchToKey = async (): Promise<void> => {
    // canUseKey guarantees an SSH connection that does not already use this key.
    if (connection.settings.protocol !== "ssh" || !selectedKey) return;
    const input = {
      ...toInput(connection),
      settings: {
        ...connection.settings,
        auth: { method: "key" as const, path: selectedKey.privatePath },
      },
    };
    const updated = await useConnections.getState().update(connection.id, input);
    if (!updated.ok) {
      setError(updated.error);
      return;
    }
    toast.success(
      t("keys.install.switched", { name: connection.name, path: selectedKey.privatePath }),
    );
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("keys.install.title", { name: connection.name })}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4">
          {keys.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("keys.install.noKey")}</p>
          ) : (
            <div className="grid gap-1.5">
              <Label htmlFor="install-key">{t("keys.install.key")}</Label>
              <Select value={keyName} onValueChange={onKeyChange}>
                <SelectTrigger id="install-key" aria-label={t("keys.install.key")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {keys.map((key) => (
                    <SelectItem key={key.name} value={key.name}>
                      {key.name} · {truncate(key.fingerprint, 20)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {busy && (
            <p className="flex items-center gap-2 text-sm" role="status">
              <Spinner className="size-4" aria-hidden />
              {t("keys.install.connecting", { name: connection.name })}
            </p>
          )}

          {result === "added" && (
            <p className="text-sm" role="status">
              {t("keys.install.added", { name: connection.name })}
            </p>
          )}
          {result === "present" && (
            <p className="text-sm" role="status">
              {t("keys.install.present", { name: connection.name })}
            </p>
          )}

          {error && (
            <div role="alert" className="grid gap-1 text-sm">
              <p className="font-medium">{describeError(error).title}</p>
              <p className="text-muted-foreground">{describeError(error).description}</p>
            </div>
          )}

          {result !== null && selectedKey !== null && canUseKey(connection, selectedKey) && (
            <Button variant="secondary" onClick={() => void switchToKey()}>
              {t("keys.install.useKey", { name: connection.name })}
            </Button>
          )}

          {keys.length === 0 && (
            <Button variant="outline" onClick={() => setGenerateOpen(true)}>
              {t("settings.ssh.generate")}
            </Button>
          )}
        </div>

        <DialogFooter>
          <Button onClick={() => void install()} disabled={busy || selectedKey === null}>
            {t("keys.install.submit")}
          </Button>
        </DialogFooter>

        <GenerateKeyDialog
          open={generateOpen}
          onOpenChange={setGenerateOpen}
          onGenerated={() =>
            void loadKeys().then(() => {
              if (keyNameRef.current === "") setKeyName(defaultKeyName(useSshKeys.getState().keys));
            })
          }
        />
      </DialogContent>
    </Dialog>
  );
}

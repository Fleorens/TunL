// Generate a new ed25519 SSH key (T62): a file name, an optional comment, and an optional confirmed passphrase.
// Opened from the Settings list and from the editor; on success it shows a toast, calls onGenerated, and closes.
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { SshKeyFile } from "@/bindings/SshKeyFile";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FieldError } from "@/features/connections/editor/FieldError";
import { freeKeyName, isValidKeyName } from "@/features/keys/key-names";
import { useSshKeys } from "@/features/keys/store";

/** The generate dialogue: a file name, an optional comment, and an optional confirmed passphrase. */
export function GenerateKeyDialog({
  open,
  onOpenChange,
  onGenerated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGenerated?: (key: SshKeyFile) => void;
}) {
  const { t } = useTranslation();
  const keys = useSshKeys((s) => s.keys);
  const knownNames = useMemo(() => keys.map((key) => key.name), [keys]);
  const generate = useSshKeys((s) => s.generate);

  const [name, setName] = useState("");
  // The latest name, read in the load callback to avoid clobbering a value the user already typed.
  const nameRef = useRef(name);
  nameRef.current = name;
  const [comment, setComment] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [confirm, setConfirm] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [passError, setPassError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // On open: reload the list, clear the fields, and default the name to the first free one once the
  // list is back (the click that opens the dialogue can race the load).
  useEffect(() => {
    if (!open) return;
    setName("");
    setComment("");
    setPassphrase("");
    setConfirm("");
    setNameError(null);
    setPassError(null);
    setBusy(false);
    void useSshKeys
      .getState()
      .load()
      .then(() => {
        // Only default the name when the user has not typed yet, so the load does not clobber their input.
        if (nameRef.current === "") {
          setName(freeKeyName(useSshKeys.getState().keys.map((key) => key.name)));
        }
      });
  }, [open]);

  async function onSubmit() {
    // Validate in the UI before any call, like the backend refuses before writing.
    if (!isValidKeyName(name)) {
      setNameError(t("keys.generate.nameInvalid"));
      return;
    }
    if (knownNames.includes(name)) {
      setNameError(t("keys.generate.nameTaken"));
      return;
    }
    if (passphrase && passphrase !== confirm) {
      setPassError(t("keys.generate.mismatch"));
      return;
    }

    setNameError(null);
    setPassError(null);
    setBusy(true);
    const key = await generate(name, comment, passphrase);
    setBusy(false);
    if (key) {
      toast.success(t("keys.generated", { path: key.privatePath }));
      onGenerated?.(key);
      onOpenChange(false);
    }
  }

  // The help about an unencrypted key shows only while both passphrase fields are empty.
  const showNoPassphrase = passphrase === "" && confirm === "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("keys.generate.title")}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor="key-name" className="text-sm">
              {t("keys.generate.name")}
            </label>
            <Input
              id="key-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameError(null);
              }}
            />
            <FieldError message={nameError ?? undefined} />
            <p className="text-xs text-muted-foreground">{t("keys.generate.pathHint", { name })}</p>
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="key-comment" className="text-sm">
              {t("keys.generate.comment")}
            </label>
            <Input id="key-comment" value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="key-passphrase" className="text-sm">
              {t("keys.generate.passphrase")}
            </label>
            <Input
              id="key-passphrase"
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
            />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="key-confirm" className="text-sm">
              {t("keys.generate.confirm")}
            </label>
            <Input
              id="key-confirm"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
            <FieldError message={passError ?? undefined} />
            {showNoPassphrase && (
              <p className="text-xs text-muted-foreground">{t("keys.generate.noPassphrase")}</p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button onClick={onSubmit} disabled={busy}>
            {t("keys.generate.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

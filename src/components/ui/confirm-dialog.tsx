"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "./button";

type ConfirmOptions = {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button, for something that cannot be undone. */
  danger?: boolean;
};

/**
 * `const { confirm, dialog } = useConfirm();` Render `{dialog}`, then `if (await confirm({ title, description })) …`.
 * Resolves true on confirm; false on cancel, Esc, unmount, or if a question is already open.
 */
export function useConfirm() {
  const [request, setRequest] = useState<(ConfirmOptions & { id: number }) | null>(null);
  const pending = useRef<((confirmed: boolean) => void) | null>(null);
  const nextId = useRef(0);

  const confirm = useCallback((options: ConfirmOptions) => {
    if (pending.current) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      pending.current = resolve;
      setRequest({ ...options, id: nextId.current++ });
    });
  }, []);

  const settle = useCallback((confirmed: boolean) => {
    pending.current?.(confirmed);
    pending.current = null;
    setRequest(null);
  }, []);

  useEffect(
    () => () => {
      pending.current?.(false);
      pending.current = null;
    },
    [],
  );

  const dialog = request && <ConfirmDialog key={request.id} {...request} onResult={settle} />;
  return { confirm, dialog };
}

/** Open while mounted. Prefer `useConfirm`, which mounts it and gives you a promise. */
export function ConfirmDialog({
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  onResult,
}: ConfirmOptions & { onResult: (confirmed: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    // Already open when Strict Mode runs the effect twice.
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  // Both buttons and Esc end in one native "close" event, after the browser has put focus back on the opener.
  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      onClose={(event) => onResult(event.currentTarget.returnValue === "confirm")}
      className="m-auto w-[calc(100%-2rem)] max-w-card rounded-card border border-border bg-surface p-lg text-foreground backdrop:bg-black/50"
    >
      <form method="dialog" className="flex flex-col gap-sm">
        <h2 id={`${id}-title`} className="text-lg font-semibold break-words">
          {title}
        </h2>
        <p id={`${id}-description`} className="text-sm break-words text-muted">
          {description}
        </p>
        {/* Cancel comes first so it gets the initial focus: a stray Enter is harmless. */}
        <div className="mt-md flex flex-wrap justify-end gap-sm">
          <Button type="submit" value="cancel" variant="secondary">
            {cancelLabel}
          </Button>
          <Button type="submit" value="confirm" variant={danger ? "danger" : "primary"}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

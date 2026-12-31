"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useFieldErrors } from "@/features/auth/useFieldErrors";
import { getApiClient } from "@/lib/api";
import { createSession } from "@/lib/api/sessions";
import { sessionKeys } from "./session";

const CREATE_KEY = [...sessionKeys.all, "create"];
const MAX_TITLE = 256;

/** The backend accepts blank titles and rejects long ones with a technical message, so both are checked here. */
function titleError(title: string): string | undefined {
  if (!title) return "Enter a title.";
  const length = [...title].length; // counts an emoji as one character, like the backend
  if (length > MAX_TITLE) return `Use ${MAX_TITLE} characters or fewer. This title has ${length}.`;
}

/** Open while mounted. Creates a session and goes to its page. */
export function NewSessionDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { errors, show, clear } = useFieldErrors<"title">();
  const create = useMutation({
    mutationKey: CREATE_KEY,
    networkMode: "always", // Offline must fail now, not wait and create later.
    mutationFn: (title: string) => createSession(getApiClient(), { title }),
    onSuccess: (session) => {
      queryClient.setQueryData(sessionKeys.detail(session.id), session);
      void queryClient.invalidateQueries({ queryKey: sessionKeys.list() });
    },
  });
  // Stays busy after success, until the session page replaces this one.
  const busy = create.isPending || create.isSuccess;

  useEffect(() => {
    // Already open when Strict Mode runs the effect twice.
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    // A fast double click lands before the button is drawn as disabled.
    if (busy || queryClient.isMutating({ mutationKey: CREATE_KEY })) return;
    const form = event.currentTarget;
    const title = String(new FormData(form).get("title")).trim();

    create.reset();
    const error = titleError(title);
    if (error) {
      show(form, { title: error });
      return;
    }
    create.mutate(title, {
      onSuccess: (session) => router.push(`/sessions/${session.id}`),
      onError: () => titleRef.current?.focus(),
    });
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={headingId}
      // A request on its way can't be taken back, so Esc and Cancel wait for it.
      closedby={busy ? "none" : "closerequest"}
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-card rounded-card border border-border bg-surface p-lg text-foreground backdrop:bg-black/50"
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-md">
        <h2 id={headingId} className="text-lg font-semibold">
          New session
        </h2>
        {create.isError && (
          <p role="alert" className="rounded-control border border-danger px-sm py-xs text-sm text-danger">
            Could not create the session. Check your connection and try again.
          </p>
        )}
        <Input
          ref={titleRef}
          label="Title"
          name="title"
          placeholder="Backend engineer at a startup"
          autoComplete="off"
          required
          error={errors.title}
          onChange={() => clear("title")}
        />
        <div className="flex flex-wrap justify-end gap-sm">
          <Button variant="secondary" disabled={busy} onClick={() => ref.current?.close()}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Create session
          </Button>
        </div>
      </form>
    </dialog>
  );
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";

export function ToastDemo() {
  const toast = useToast();
  return (
    <div className="flex flex-wrap items-center gap-md">
      <Button onClick={() => toast.success("Session saved.")}>Show success toast</Button>
      <Button variant="secondary" onClick={() => toast.error("Could not save the session. Try again.")}>
        Show error toast
      </Button>
    </div>
  );
}

export function ConfirmDemo() {
  const { confirm, dialog } = useConfirm();
  const [answers, setAnswers] = useState<boolean[]>([]);

  async function ask() {
    const answer = await confirm({
      title: "Delete this session?",
      description: "Its documents and interview history are removed. This cannot be undone.",
      confirmLabel: "Delete session",
      danger: true,
    });
    setAnswers((current) => [...current, answer]);
  }

  return (
    <div className="flex flex-wrap items-center gap-md">
      <Button onClick={ask}>Open confirm dialog</Button>
      <p className="text-sm text-muted">Answers: {answers.length ? answers.join(", ") : "none yet"}</p>
      {dialog}
    </div>
  );
}

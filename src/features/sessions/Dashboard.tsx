"use client";

import { useLayoutEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { NewSessionDialog } from "./NewSessionDialog";
import { SessionList } from "./SessionList";

export function Dashboard() {
  const [creating, setCreating] = useState(false);
  const newSession = <Button onClick={() => setCreating(true)}>New session</Button>;

  // Next.js keeps this page alive after leaving it. Without this, the dialog would still be open on return.
  useLayoutEffect(() => () => setCreating(false), []);

  return (
    <section aria-labelledby="dashboard-heading" className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <h1 id="dashboard-heading" className="text-2xl font-semibold tracking-tight">
          Dashboard
        </h1>
        {newSession}
      </div>
      <SessionList emptyAction={newSession} />
      {creating && <NewSessionDialog onClose={() => setCreating(false)} />}
    </section>
  );
}

"use client";

import { useLayoutEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { PageHeading } from "@/components/ui/page-heading";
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
        <PageHeading id="dashboard-heading">Dashboard</PageHeading>
        {newSession}
      </div>
      <SessionList emptyAction={newSession} />
      {creating && <NewSessionDialog onClose={() => setCreating(false)} />}
    </section>
  );
}

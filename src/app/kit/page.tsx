import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { StreamingDemo } from "./streaming-demo";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDemo, ToastDemo } from "./feedback-demo";

export const metadata = { title: "UI kit · InterviewForge" };

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = `kit-${title.toLowerCase()}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-md">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

// /kit: dev only, not linked anywhere.
export default function KitPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-xl px-md py-lg">
      <h1 className="text-2xl font-semibold tracking-tight">UI kit</h1>

      <Section title="Button">
        <div className="flex flex-wrap items-center gap-md">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="ghost">Ghost</Button>
          <ButtonLink href="/">Link</ButtonLink>
        </div>
        <div className="flex flex-wrap items-center gap-md">
          <Button loading>Saving primary</Button>
          <Button variant="secondary" loading>
            Saving secondary
          </Button>
          <Button variant="danger" loading>
            Saving danger
          </Button>
          <Button variant="ghost" loading>
            Saving ghost
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-md">
          <Button disabled>Disabled primary</Button>
          <Button variant="secondary" disabled>
            Disabled secondary
          </Button>
          <Button variant="danger" disabled>
            Disabled danger
          </Button>
          <Button variant="ghost" disabled>
            Disabled ghost
          </Button>
        </div>
      </Section>

      <Section title="Input">
        <div className="grid gap-md sm:grid-cols-2">
          <Input label="Full name" placeholder="Ada Lovelace" />
          <Input label="Email" type="email" defaultValue="ada@example.com" />
          <Input label="Password" type="password" defaultValue="short" hint="At least 8 characters" error="This password is too short." />
          <Input label="Disabled field" defaultValue="Can't edit this" disabled />
          <Textarea label="Notes" rows={3} hint="Several lines of text" />
          <Select label="Choice">
            <option>First</option>
            <option>Second</option>
          </Select>
        </div>
      </Section>

      <Section title="Toast">
        <ToastDemo />
      </Section>

      <Section title="ConfirmDialog">
        <ConfirmDemo />
      </Section>

      <Section title="Card">
        <Card className="p-lg">
          <p className="font-medium">Card title</p>
          <p className="text-sm text-muted">Bordered surface for panels. The caller sets padding and width.</p>
        </Card>
      </Section>

      <Section title="Spinner">
        <div className="flex items-center gap-md text-brand">
          <Spinner label="Loading small" className="size-4" />
          <Spinner label="Loading default" />
          <Spinner label="Loading large" className="size-8" />
        </div>
      </Section>

      <Section title="EmptyState">
        <EmptyState title="No sessions yet" description="Text only." />
        <EmptyState title="No sessions yet" description="With an action.">
          <Button className="mt-sm">New session</Button>
        </EmptyState>
      </Section>

      <Section title="Avatar">
        <Avatar initial="A" />
      </Section>

      <Section title="StreamingText">
        <StreamingDemo />
      </Section>
    </main>
  );
}

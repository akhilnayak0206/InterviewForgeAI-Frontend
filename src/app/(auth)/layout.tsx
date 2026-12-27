import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

// Public pages: a single centred card. No nav bar here.
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-lg px-md py-xl">
      <p className="text-xl font-semibold tracking-tight text-brand">InterviewForge</p>
      <Card as="main" className="w-full max-w-card p-xl shadow-sm">
        {children}
      </Card>
    </div>
  );
}

import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { GuestOnly } from "@/features/auth/GuestOnly";
import { NewAccountProvider } from "@/features/auth/NewAccount";

// Public pages: a single centred card, for signed-out visitors only. No nav bar here.
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-lg px-md py-xl">
      <p className="text-xl font-semibold tracking-tight text-brand">InterviewForge</p>
      <Card as="main" className="w-full max-w-card p-xl shadow-sm">
        <GuestOnly>
          <NewAccountProvider>{children}</NewAccountProvider>
        </GuestOnly>
      </Card>
    </div>
  );
}

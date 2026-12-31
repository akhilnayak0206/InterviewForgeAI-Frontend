import Link from "next/link";
import { Suspense } from "react";
import { PageHeading } from "@/components/ui/page-heading";
import { LoginForm } from "@/features/auth/LoginForm";
import { LoginNotice } from "@/features/auth/LoginNotice";

export const metadata = {
  title: "Log in · InterviewForge",
};

// GuestOnly hides this page until we know nobody is signed in, so there is nothing to validate at build time.
export const instant = false;

export default function LoginPage() {
  return (
    <section className="flex flex-col gap-md">
      <PageHeading className="self-start text-xl">Log in</PageHeading>
      <Suspense>
        <LoginNotice />
      </Suspense>
      <LoginForm />
      <p className="text-center text-sm text-muted">
        New here?{" "}
        <Link href="/signup" className="font-medium text-brand underline">
          Sign up
        </Link>
      </p>
    </section>
  );
}

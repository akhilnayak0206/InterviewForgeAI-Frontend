import Link from "next/link";
import { Suspense } from "react";
import { ExpiredNotice } from "@/features/auth/ExpiredNotice";
import { LoginForm } from "@/features/auth/LoginForm";

export const metadata = {
  title: "Log in · InterviewForge",
};

// GuestOnly hides this page until we know nobody is signed in, so there is nothing to validate at build time.
export const instant = false;

export default function LoginPage() {
  return (
    <section className="flex flex-col gap-md">
      <h1 className="text-xl font-semibold">Log in</h1>
      <Suspense>
        <ExpiredNotice />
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

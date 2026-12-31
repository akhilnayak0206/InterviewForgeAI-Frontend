import Link from "next/link";
import { PageHeading } from "@/components/ui/page-heading";
import { SignUpForm } from "@/features/auth/SignUpForm";

export const metadata = {
  title: "Sign up · InterviewForge",
};

// GuestOnly hides this page until we know nobody is signed in, so there is nothing to validate at build time.
export const instant = false;

export default function SignupPage() {
  return (
    <section className="flex flex-col gap-md">
      <PageHeading className="self-start text-xl">Sign up</PageHeading>
      <SignUpForm />
      <p className="text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-brand underline">
          Log in
        </Link>
      </p>
    </section>
  );
}

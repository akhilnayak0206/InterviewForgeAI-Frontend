export const metadata = {
  title: "Sign up · InterviewForge",
};

// GuestOnly hides this page until we know nobody is signed in, so there is nothing to validate at build time.
export const instant = false;

// Placeholder. The real form arrives in Epic 1.
export default function SignupPage() {
  return (
    <section className="flex flex-col gap-sm">
      <h1 className="text-xl font-semibold">Sign up</h1>
      <p className="text-sm text-muted">The sign-up form arrives in Epic 1.</p>
    </section>
  );
}

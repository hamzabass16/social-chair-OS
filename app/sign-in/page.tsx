import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { auth, signIn } from "@/lib/auth";
import { CHAPTER_NAME } from "@/lib/chapter";

export const metadata = { title: "Sign in" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await auth();
  if (session?.user) redirect("/");

  const { error } = await searchParams;

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <p className="section-header">{CHAPTER_NAME}</p>
      <h1 className="mt-2 text-large-title font-bold tracking-[-0.02em]">
        Social OS
      </h1>
      <p className="mt-3 text-subhead text-text-secondary">
        Operations console for the Social Chair. Access is restricted to
        approved accounts.
      </p>

      {error ? (
        <p className="mt-6 rounded-card bg-danger/15 px-4 py-3 text-subhead text-danger">
          {error === "revoked"
            ? "Access for this account was withdrawn. Speak to the current Social Chair."
            : error === "throttled"
              ? "Too many attempts from this account. Try again in an hour."
              : error === "expired"
                ? "That link has expired. Sign in again to pick up where you left off."
                : error === "AccessDenied"
                  ? "This account is not on the access list. Ask the current Social Chair to add it."
                  : "Sign-in failed. Try again."}
        </p>
      ) : null}

      <form
        className="mt-8"
        action={async () => {
          "use server";
          await signIn("google", { redirectTo: "/" });
        }}
      >
        <Button type="submit" size="lg">
          Continue with Google
        </Button>
      </form>
    </main>
  );
}

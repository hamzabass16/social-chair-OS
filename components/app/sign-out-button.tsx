import { signOut } from "@/lib/auth";

export function SignOutButton() {
  return (
    <form
      action={async () => {
        "use server";
        await signOut({ redirectTo: "/sign-in" });
      }}
    >
      <button
        type="submit"
        className="flex min-h-[3.25rem] w-full items-center px-4 py-3 text-left text-body text-danger transition-colors duration-100 active:bg-surface-2"
      >
        Sign out
      </button>
    </form>
  );
}

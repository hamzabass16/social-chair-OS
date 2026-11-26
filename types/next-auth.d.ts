import type { DefaultSession } from "next-auth";

import type { UserRole } from "@/lib/db/schema";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: UserRole;
      brotherId: string | null;
      brotherName: string | null;
      active: boolean;
      onboarded: boolean;
    } & DefaultSession["user"];
  }
}

export {};

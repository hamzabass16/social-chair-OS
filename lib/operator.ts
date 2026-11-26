import "server-only";

import { eq, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { brothers, users } from "@/lib/db/schema";

/**
 * Who made a change, as the Change Log names them: the operator who pressed
 * the button, or the one a script names with --operator. Never the term's
 * chair by default — the chair may not be the one who changed anything.
 */
export type Operator = { userId: string | null; name: string };

/** An operator from a user id: "Br. Name" when the name is on the roster. */
export async function operatorFor(userId: string): Promise<Operator> {
  if (userId === "preview") return { userId: null, name: "Preview" };
  const user = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { id: true, name: true, email: true } });
  if (!user) throw new Error("The operator is not a user of this app.");
  const name = user.name?.trim() || user.email;
  const brother = user.name ? await db.query.brothers.findFirst({ where: sql`lower(${brothers.name}) = lower(${user.name.trim()})`, columns: { name: true } }) : null;
  return { userId: user.id, name: brother ? `Br. ${brother.name}` : name };
}

/** A script's operator: required, by email, and must be a user of the app. */
export async function operatorByEmail(email: string | undefined): Promise<Operator> {
  if (!email) throw new Error("Name the operator: --operator=<email of an app user>. Script changes are never credited to the term's chair.");
  const user = await db.query.users.findFirst({ where: sql`lower(${users.email}) = lower(${email})`, columns: { id: true } });
  if (!user) throw new Error(`${email} is not a user of this app.`);
  return operatorFor(user.id);
}

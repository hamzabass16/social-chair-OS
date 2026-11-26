/**
 * Which database each variable points at: the host and the branch, never the
 * user, the password or anything else in the string. Safe to run, and to show,
 * in any session — it is how an assistant checks "preview or production?"
 * without reading `.env.local`.
 *
 *   npm run db:where
 */
import "./env";
import { connectionHost } from "@/lib/connection-string";

const VARIABLES = ["DATABASE_URL", "DATABASE_URL_PREVIEW", "DATABASE_URL_PRODUCTION"] as const;

/** The host alone; null for an unset value, a placeholder for one that is not a connection string. */
function hostOf(value: string | undefined) {
  return value ? connectionHost(value) : null;
}

const hosts = Object.fromEntries(VARIABLES.map((name) => [name, hostOf(process.env[name])])) as Record<(typeof VARIABLES)[number], string | null>;
// The endpoint, without Neon's pooler suffix: a pooled and a direct string to one branch name the same one.
const endpoint = (host: string | null) => host?.split(".")[0].replace(/-pooler$/, "") ?? null;

function branchOf(name: (typeof VARIABLES)[number]) {
  const here = endpoint(hosts[name]);
  if (!here) return "not set";
  if (hosts[name]?.startsWith("(")) return "not a connection string";
  if (name === "DATABASE_URL_PRODUCTION") return "production";
  if (name === "DATABASE_URL_PREVIEW") return "preview";
  if (here === endpoint(hosts.DATABASE_URL_PRODUCTION)) return "PRODUCTION";
  if (here === endpoint(hosts.DATABASE_URL_PREVIEW)) return "preview";
  return "unknown: matches neither preview nor production";
}

for (const name of VARIABLES) {
  console.log(`${name.padEnd(24)} ${branchOf(name).padEnd(12)} ${hosts[name] ?? ""}`);
}
if (branchOf("DATABASE_URL") === "PRODUCTION") {
  console.log("\nDATABASE_URL points at PRODUCTION: everything the app and the scripts do without --env writes to the live data. Point it at preview.");
  process.exitCode = 1;
}

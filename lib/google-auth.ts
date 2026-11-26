import "server-only";

import { createSign } from "node:crypto";

/**
 * The one place the Drive service-account key is touched.
 *
 * Signs a JWT with `node:crypto` and exchanges it for an access token with
 * plain `fetch` — no `googleapis` dependency, which would be several megabytes
 * to do two HTTP calls.
 *
 * **Nothing here may put the key, or any part of it, into an error or a log.**
 * That is less obvious than it sounds: V8's `JSON.parse` error quotes a snippet
 * of its input ("… is not valid JSON"), so a malformed key surfaced as-is would
 * print part of a private key into a Vercel log, or worse, into the staleness
 * banner. Every failure is therefore caught and replaced with a sentence that
 * names what is wrong without repeating what it is.
 */

/**
 * A failure fit to show the chair.
 *
 * `message` is the sentence for the banner. `logDetail` is for the server log
 * and is still scrubbed — a Google error code such as `invalid_grant`, an HTTP
 * status, never a response body, a key, or a stack.
 */
export class SyncError extends Error {
  constructor(
    message: string,
    readonly logDetail?: string,
  ) {
    super(message);
    this.name = "SyncError";
  }
}

type ServiceAccount = {
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
};

const TOKEN_URI = "https://oauth2.googleapis.com/token";

function readServiceAccount(): ServiceAccount {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!raw) {
    throw new SyncError(
      "Drive sync is not set up: the service account key is missing from this deployment.",
      "GOOGLE_SERVICE_ACCOUNT_KEY unset",
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Deliberately not rethrown or logged: the parse error quotes the input.
    throw new SyncError(
      "Drive sync is misconfigured: the service account key is not valid JSON.",
      "GOOGLE_SERVICE_ACCOUNT_KEY is not JSON",
    );
  }

  const key = parsed as Record<string, unknown>;
  if (
    typeof key.client_email !== "string" ||
    typeof key.private_key !== "string" ||
    !key.private_key.includes("PRIVATE KEY")
  ) {
    throw new SyncError(
      "Drive sync is misconfigured: the service account key is missing a field it needs.",
      "GOOGLE_SERVICE_ACCOUNT_KEY lacks client_email or private_key",
    );
  }

  return {
    clientEmail: key.client_email,
    privateKey: key.private_key,
    // Pinned rather than read from the key. The key file names its own token
    // endpoint, and following it would mean a tampered key could send the
    // signed assertion anywhere.
    tokenUri: TOKEN_URI,
  };
}

const base64url = (value: string | Buffer) =>
  Buffer.from(value).toString("base64url");

/** Read-only, and only Drive. The service account can do nothing else here. */
export const DRIVE_READONLY = "https://www.googleapis.com/auth/drive.readonly";

export async function getAccessToken(scope: string): Promise<string> {
  const account = readServiceAccount();
  const now = Math.floor(Date.now() / 1000);

  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: account.clientEmail,
      scope,
      aud: account.tokenUri,
      iat: now,
      exp: now + 3600,
    }),
  );

  let signature: string;
  try {
    signature = createSign("RSA-SHA256")
      .update(`${header}.${claims}`)
      .sign(account.privateKey, "base64url");
  } catch {
    // A crypto error can describe the key material. Not repeated.
    throw new SyncError(
      "Drive sync is misconfigured: the service account key could not sign a request.",
      "private_key failed to sign",
    );
  }

  let response: Response;
  try {
    response = await fetch(account.tokenUri, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: `${header}.${claims}.${signature}`,
      }),
      cache: "no-store",
    });
  } catch {
    throw new SyncError(
      "Could not reach Google to sign in. The connection may have dropped; the next sync will try again.",
      "token endpoint unreachable",
    );
  }

  if (!response.ok) {
    // Only Google's short error code is kept. The body can carry the service
    // account's identity and project details, which belong nowhere on screen.
    const code = await response
      .json()
      .then((body: { error?: unknown }) =>
        typeof body.error === "string" ? body.error : "unknown",
      )
      .catch(() => "unreadable");
    throw new SyncError(
      response.status === 400 || response.status === 401
        ? "Google refused the service account's sign-in. The key may have been revoked or rotated."
        : "Google's sign-in service returned an error. The next sync will try again.",
      `token exchange ${response.status} ${code}`,
    );
  }

  const body = (await response.json()) as { access_token?: unknown };
  if (typeof body.access_token !== "string") {
    throw new SyncError(
      "Google's sign-in service returned something unexpected. The next sync will try again.",
      "token response had no access_token",
    );
  }
  return body.access_token;
}

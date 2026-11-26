import { redirect } from "next/navigation";

import { RequestNote } from "@/app/request-access/request-note";
import { readAccessRequestByToken } from "@/lib/access-requests";
import { CHAPTER_NAME } from "@/lib/chapter";
import { houseTime } from "@/lib/timeline";

export const metadata = { title: "Request access" };

/**
 * What an unrecognised account sees instead of a wall.
 *
 * There is no session here and no `User` row — the visitor is identified by a
 * one-use capability token, so nothing of theirs travels in the URL. The page
 * shows only what Google already handed over about them, and **nothing at all
 * about the chapter**: not the roster, not the events, not who the admins are.
 * A stranger asking for access learns that the door exists and no more.
 */
export default async function RequestAccessPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string }>;
}) {
  const { t } = await searchParams;
  const request = await readAccessRequestByToken(t ?? "");

  // An absent or expired token is not an error worth explaining in detail; the
  // way back is the same either way.
  if (!request) redirect("/sign-in?error=expired");

  const denied = request.status === "DENIED";
  const approved = request.status === "APPROVED";

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-12">
      <p className="section-header">{CHAPTER_NAME}</p>
      <h1 className="mt-2 text-large-title font-bold tracking-[-0.02em]">
        {approved
          ? "You're in"
          : denied
            ? "Request declined"
            : "Request access"}
      </h1>

      <p className="mt-3 text-subhead text-text-secondary">
        {approved
          ? "Your access has been approved. Sign in again to continue."
          : denied
            ? "The Social Chair has declined this request. Speak to them directly if you think that is a mistake."
            : "This console is limited to the Social Chair and the people they choose. Send a request and it will be waiting for them."}
      </p>

      <div className="mt-8 flex items-center gap-3 rounded-card border border-hairline bg-surface px-4 py-3">
        {request.pictureUrl ? (
          // One remote avatar on an unauthenticated page. next/image would need
          // a remote-pattern config for Google's CDN to optimise 40 pixels.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={request.pictureUrl}
            alt=""
            width={40}
            height={40}
            className="size-10 shrink-0 rounded-full"
          />
        ) : (
          <span className="size-10 shrink-0 rounded-full bg-surface-2" />
        )}
        <span className="min-w-0">
          <span className="block truncate text-body">
            {request.name ?? "Unnamed account"}
          </span>
          <span className="data block truncate text-footnote text-text-secondary">
            {request.email}
          </span>
        </span>
      </div>

      <p className="mt-2 text-caption text-text-tertiary">
        From your Google account. Nothing else has been shared.
      </p>

      {denied && request.decisionNote ? (
        <p className="mt-6 rounded-card bg-surface-2 px-4 py-3 text-subhead text-text-secondary">
          {request.decisionNote}
        </p>
      ) : null}

      {request.status === "PENDING" ? (
        <RequestNote token={t ?? ""} existingNote={request.note} />
      ) : null}

      {request.status === "PENDING" ? (
        <p className="mt-6 text-footnote text-text-tertiary">
          Requested {houseTime(request.requestedAt, "d MMMM")}. You will not be
          emailed — ask the Social Chair to check the console.
        </p>
      ) : null}

      <a
        href="/sign-in"
        className="mt-8 text-subhead text-accent-text hover:underline"
      >
        Back to sign in
      </a>
    </main>
  );
}

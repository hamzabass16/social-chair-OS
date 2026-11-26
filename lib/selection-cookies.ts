/**
 * The cookies that hold what the operator is looking at: the term and the
 * event. Shared by the actions that set them and by proxy.ts, which sets them
 * from a link's `?term=` or `?event=` so the selectors and the page agree.
 */
export const VIEWED_TERM_COOKIE = "viewed_term";
export const VIEWED_EVENT_COOKIE = "viewed_event";

export const SELECTION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
};

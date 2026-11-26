/**
 * Shown while a route segment's data is in flight.
 *
 * Neon's free tier scales to zero, so the first query after an idle spell waits
 * for the compute to wake and the driver retries through it. That is up to a
 * few seconds, and without this the app looked frozen rather than busy.
 *
 * This covers navigation within the app. The very first document load of a
 * session cannot be covered from here — no HTML has been sent yet — which is
 * why the retry in lib/db matters more than this does.
 */
export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-14 lg:max-w-content lg:px-8">
      <div className="h-9 w-48 animate-pulse rounded-md bg-surface" />
      <div className="mt-3 h-4 w-32 animate-pulse rounded bg-surface" />

      <div className="mt-8 space-y-3">
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            className="h-16 animate-pulse rounded-card bg-surface"
            style={{ animationDelay: `${row * 120}ms` }}
          />
        ))}
      </div>

      <span className="sr-only" role="status">
        Loading
      </span>
    </div>
  );
}

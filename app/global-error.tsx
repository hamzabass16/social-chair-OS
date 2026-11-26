"use client";

import * as React from "react";

import { APP_NAME } from "@/lib/chapter";

/**
 * The last boundary: a failure in the root layout itself.
 *
 * This replaces the whole document, so it renders its own `<html>` and
 * `<body>`. **Nothing from `globals.css` or the font variables is guaranteed
 * here** — if the layout is what broke, the stylesheet it loads may never have
 * arrived — so the colours are inline and literal rather than tokens. That is
 * the one place in this app where a hardcoded hex is right: a boundary that
 * depends on the thing that failed is not a boundary.
 *
 * Deliberately plainer than `app/error.tsx`. If this renders, the app did not
 * boot, and the only useful things on screen are that it is not the reader's
 * fault and the digest that finds the log.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("App failed to render:", error.message, error.digest ?? "", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          background: "#16181C",
          color: "#F2F0EA",
          fontFamily:
            "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
          padding: "5rem 1.5rem",
        }}
      >
        <main style={{ maxWidth: "28rem", margin: "0 auto" }}>
          <h1 style={{ fontSize: "1.375rem", fontWeight: 600, margin: 0 }}>
            {APP_NAME} did not load.
          </h1>
          <p style={{ marginTop: "0.75rem", color: "#9A9AA3", lineHeight: 1.5 }}>
            Not something you did. Reload — if it keeps failing, tell the Social
            Chair and quote the code below.
          </p>
          {error.digest ? (
            <p
              style={{
                marginTop: "0.75rem",
                color: "#6B6B74",
                fontFamily: "ui-monospace, SFMono-Regular, monospace",
                fontSize: "0.8125rem",
              }}
            >
              Digest {error.digest}
            </p>
          ) : null}
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "1.5rem",
              minHeight: "2.75rem",
              padding: "0 1.25rem",
              borderRadius: "0.5rem",
              border: "none",
              background: "#1E5B3E",
              color: "#F2F0EA",
              fontSize: "1rem",
              cursor: "pointer",
            }}
          >
            Reload
          </button>
        </main>
      </body>
    </html>
  );
}

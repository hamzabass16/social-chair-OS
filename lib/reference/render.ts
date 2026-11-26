import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { marked } from "marked";

import { cleanDriveExport } from "@/lib/clean-drive-export";

import type { ReferenceDoc } from "./documents";
import {
  escapeHtmlToken,
  renderHtmlToken,
  safeUrl,
  sanitizeRenderedHtml,
} from "./sanitize";

export type Heading = { id: string; text: string; level: number };

export type RenderedDoc = {
  html: string;
  headings: Heading[];
  /** The "Last Updated:" line the Apps Script maintains, if present. */
  statedUpdate: string | null;
  source: "drive" | "repo";
};

/** Structural data the app owns that a Manual table also duplicates. */
const ANNOTATIONS: { after: RegExp; href: string; label: string }[] = [
  {
    after: /job structure\s*(&|&amp;)\s*roster/i,
    href: "/roster",
    label: "Live job posts and per-event assignment",
  },
  {
    after: /annual party calendar/i,
    href: "/events/new",
    label: "Live calendar, used by the create-event wizard",
  },
  {
    after: /setup\s*(&|&amp;)\s*production/i,
    href: "/equipment",
    label: "Live equipment inventory and pull list",
  },
];

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Renders a mirrored document.
 *
 * The cleaner runs here as well as in the sync pipeline, so a repo copy that has
 * not been through `npm run clean:context` still displays correctly rather than
 * showing raw Drive escapes.
 */
export function renderReferenceDoc(doc: ReferenceDoc): RenderedDoc {
  const raw = readFileSync(join(process.cwd(), "context", doc.file), "utf8");
  return renderMarkdown(cleanDriveExport(raw), "repo");
}

export function renderMarkdown(
  markdown: string,
  source: "drive" | "repo",
): RenderedDoc {
  const headings: Heading[] = [];
  const seen = new Map<string, number>();

  const renderer = new marked.Renderer();

  /*
   * Every raw HTML token — block and inline both arrive here — is escaped, so
   * nothing in a mirrored document can produce markup except a bare `<br>`.
   * See `./sanitize.ts` for why this lives at render rather than in the
   * cleaner, and why it is decided per token.
   */
  renderer.html = ({ text }) => renderHtmlToken(text);

  /*
   * Text is always escaped, whatever marked believes about it.
   *
   * When marked meets an inline `<pre>`, `<code>`, `<kbd>` or `<script>` it
   * enters a raw-block state and marks every later text token `escaped: true`
   * until a matching close — and the default text renderer then emits that text
   * raw. Overriding `html` escaped the `<code>` itself but not the state it
   * set, so `<code> <img/src=x onerror=…>` produced a live handler, and the
   * state carried across paragraphs: one literal `<code>` early in the Manual
   * disarmed escaping for everything after it. Google's `\<` escaping did not
   * help, because `cleanDriveExport` unescapes it. Found by an independent
   * security review; the tests had only tried tags marked recognises.
   */
  const baseText = renderer.text.bind(renderer);
  renderer.text = (token) =>
    baseText(token.type === "text" ? { ...token, escaped: false } : token);

  /*
   * Links and images carry URLs, which the HTML rule above never sees — a
   * markdown link is not an HTML token. A URL outside the allowlist drops the
   * element and keeps what a reader needs: the link's text, or the image's alt.
   * Attributes are escaped so a quote in a URL or title cannot close the
   * attribute and open a new one.
   */
  renderer.link = function ({ href, title, tokens }) {
    const text = this.parser.parseInline(tokens);
    const url = safeUrl(href, "link");
    if (url === null) return text;
    const titleAttr = title ? ` title="${escapeHtmlToken(title)}"` : "";
    return `<a href="${escapeHtmlToken(url)}"${titleAttr}>${text}</a>`;
  };

  renderer.image = ({ href, title, text }) => {
    const url = safeUrl(href, "image");
    if (url === null) return escapeHtmlToken(text);
    const titleAttr = title ? ` title="${escapeHtmlToken(title)}"` : "";
    return `<img src="${escapeHtmlToken(url)}" alt="${escapeHtmlToken(text)}"${titleAttr} loading="lazy" />`;
  };

  renderer.heading = function ({ tokens, depth }) {
    const text = this.parser.parseInline(tokens);
    const base = slugify(text) || `section-${headings.length}`;
    // Repeated headings would otherwise collide in the contents list.
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const id = count === 0 ? base : `${base}-${count}`;
    if (depth <= 3) headings.push({ id, text: text.replace(/<[^>]+>/g, ""), level: depth });
    return `<h${depth} id="${id}">${text}</h${depth}>\n`;
  };

  let html = marked.parse(markdown, { renderer, async: false }) as string;

  // Point duplicated tables at the version the app actually uses. Added at
  // display time — the mirrored content itself is never edited.
  for (const annotation of ANNOTATIONS) {
    const heading = headings.find((h) => annotation.after.test(h.text));
    if (!heading) continue;
    html = html.replace(
      `<h${heading.level} id="${heading.id}">`,
      `<div data-annotation="${heading.id}"></div><h${heading.level} id="${heading.id}">`,
    );
  }

  const stated = markdown.match(/Last Updated:\s*([^\n*]+)/i);

  return {
    // Last, after the annotations are in: the whole page, parsed as a browser
    // would parse it, reduced to the allowlist. See `sanitizeRenderedHtml`.
    html: sanitizeRenderedHtml(html),
    headings,
    statedUpdate: stated ? stated[1].trim() : null,
    source,
  };
}

export function annotationsFor(headings: Heading[]) {
  return ANNOTATIONS.flatMap((annotation) => {
    const heading = headings.find((h) => annotation.after.test(h.text));
    return heading
      ? [{ headingId: heading.id, href: annotation.href, label: annotation.label }]
      : [];
  });
}

import sanitizeHtml from "sanitize-html";

/**
 * What HTML a mirrored document is allowed to produce.
 *
 * **This is the trust boundary, and it is not where you would guess.** The
 * rendered output goes into `dangerouslySetInnerHTML`, and `marked` passes raw
 * HTML through untouched, so anything in a source document reaches the browser
 * as markup. Today the only people who can edit those documents are the Social
 * Chair and the previous one — but that is a **Drive sharing setting, not a
 * property of this code**. It can widen without anyone touching this
 * repository, and once Drive sync runs on a schedule nobody reads the content
 * before it renders.
 *
 * So the rule is an allowlist, and the allowlist is one tag.
 *
 * **Enforced at render, deliberately, not in the cleaner.** `cleanDriveExport`
 * emits `<br>` on purpose — a line break inside a Manual table cell arrives as
 * `&#10;` and a real newline would end the row — so "strip all HTML" is not
 * available. But if the permission lived in the cleaner, a later change there
 * would widen what can reach the browser silently, and the cleaner's job is
 * repairing text rather than deciding what is safe. Here the renderer decides,
 * and the cleaner can emit whatever it likes: anything not on this list is
 * escaped and displays as literal text.
 *
 * **Decided per HTML token, not by rewriting the finished page.** An earlier
 * version escaped everything and then restored `&lt;br&gt;` over the output.
 * That cannot tell a tag the renderer escaped from an entity an author typed —
 * `marked` preserves existing entities rather than re-escaping them — so a
 * document that literally wrote `&lt;br&gt;` became a line break. Deciding at
 * the token means only genuine HTML is ever a candidate; text stays text.
 *
 * Verified by `npm run check:sanitize`.
 */

/**
 * The only tag a document may produce: a bare `<br>`, in any of its spellings.
 * No attributes, so `<br onclick=…>` is not a `<br>` and is escaped whole —
 * no partial parse, no stripping attributes and hoping.
 */
const ALLOWED_TAG = /^<br\s*\/?>$/i;

/** Escapes raw HTML so it renders as the text it looks like. */
export function escapeHtmlToken(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * The renderer's `html` hook. Every raw HTML token in a document — block and
 * inline both — passes through here and nowhere else.
 */
export function renderHtmlToken(text: string) {
  return ALLOWED_TAG.test(text.trim()) ? "<br />" : escapeHtmlToken(text);
}

/**
 * Which URLs a link or an image may point at.
 *
 * **The raw-HTML allowlist above does not cover this, and that gap was real.**
 * A markdown link — `[click](javascript:alert(1))` — is never an HTML token, so
 * it never reaches `renderHtmlToken`; `marked` turned it straight into a live
 * `<a href="javascript:…">`. Anyone able to edit a synced document could plant
 * one. Found by testing the finished renderer rather than trusting the HTML
 * rule to be the whole boundary.
 *
 * **An allowlist of prefixes, not a blocklist of schemes.** Blocking
 * `javascript:` invites `JavaScript:`, `java&#58;script:`, a leading tab, a
 * newline inside the word. None of those *begin* with `https://`, so none of
 * them pass — the check never has to understand the attack to refuse it.
 *
 * Links: web, mail, in-page anchors, and app-relative paths.
 *
 * **Images: raster data URIs only — not even https.** An SVG data URI is out
 * because SVG is a document format, and "an image cannot run script" is a
 * property of how a browser loads it rather than something worth depending on.
 * A remote image is out because loading one tells its host the reader's IP,
 * user-agent and the time they opened the page — a document editor could point
 * an image at a host they control and learn when each operator reads the Manual.
 * A review of this file found that gap while the comment above it already
 * claimed to block exactly that. Nothing legitimate loses anything: the sync
 * strips embedded images, and no document links a remote one.
 */
const SAFE_LINK = /^(https?:\/\/|mailto:|#|\/)/i;
const SAFE_IMAGE = /^data:image\/(png|jpe?g|gif|webp);base64,/i;

/**
 * The last layer: an HTML sanitizer over the finished page.
 *
 * **Why a second layer, and why a library.** Everything above allowlists one
 * of `marked`'s emission paths at a time — raw HTML tokens, then links and
 * images, then text. Two of those were found open on the same day: markdown
 * links rendered `javascript:` hrefs, and a literal `<code>` put marked into a
 * raw-block state that emitted later text unescaped. Each fix closed one path,
 * and marked has more paths than anyone has enumerated. That is the class of
 * bug to fix, not the instance: whatever route marked takes, the *output* is
 * parsed as a browser would parse it and only this vocabulary survives.
 *
 * Hand-writing that parser is the thing never to do on a security boundary, so
 * this is `sanitize-html` over `htmlparser2`. The per-path rules above stay:
 * they decide what a document *means*, and this decides what can *run*.
 *
 * The allowlist is derived from what the real documents emit, not guessed —
 * every tag and attribute below appears in the rendered Manual, beverage spec
 * or the equipment lists it once held, or in a construct they could plausibly add.
 */
const HEADING = { id: ["id"] };

const SANITIZE: sanitizeHtml.IOptions = {
  allowedTags: [
    "p", "br", "hr", "blockquote", "pre", "code",
    "h1", "h2", "h3", "h4", "h5", "h6",
    "strong", "em", "del",
    "ul", "ol", "li",
    "table", "thead", "tbody", "tr", "th", "td",
    "a", "img", "input", "div",
  ],
  allowedAttributes: {
    a: ["href", "title"],
    img: ["src", "alt", "title", "loading"],
    h1: HEADING.id, h2: HEADING.id, h3: HEADING.id,
    h4: HEADING.id, h5: HEADING.id, h6: HEADING.id,
    th: [{ name: "align", multiple: false, values: ["left", "center", "right"] }],
    td: [{ name: "align", multiple: false, values: ["left", "center", "right"] }],
    // Task-list items. A checkbox, disabled, and nothing else — never a field.
    input: [
      { name: "type", multiple: false, values: ["checkbox"] },
      "checked",
      "disabled",
    ],
    // The app's own marker for "this table is live elsewhere".
    div: ["data-annotation"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["https", "data"] },
  allowedSchemesAppliedToAttributes: ["href", "src"],
  allowedClasses: {},
  allowedStyles: {},
  exclusiveFilter: (frame) =>
    /*
     * An image is kept only under the same rule `safeUrl` applies — https, or a
     * raster data URI. The two layers state one policy, not two: when the
     * raw-block bypass was replayed with only this layer on, it stripped the
     * handler but let `<img src="x">` through, because the scheme list alone
     * admits a relative src. Inert, but not what the first layer allows.
     */
    (frame.tag === "img" && !SAFE_IMAGE.test(frame.attribs.src ?? "")) ||
    // A task-list checkbox that is not disabled would be an input field.
    (frame.tag === "input" &&
      (frame.attribs.type !== "checkbox" || frame.attribs.disabled === undefined)),
};

export function sanitizeRenderedHtml(html: string) {
  return sanitizeHtml(html, SANITIZE);
}

/** Returns the URL if it may be used, or null if the element must be dropped. */
export function safeUrl(url: string, kind: "link" | "image") {
  // Strip whitespace and control characters a browser would ignore when
  // resolving a URL, so `\tjavascript:` cannot hide behind a leading tab.
  const cleaned = url.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  return (kind === "link" ? SAFE_LINK : SAFE_IMAGE).test(cleaned)
    ? cleaned
    : null;
}

/**
 * The rendered output of a mirrored document goes into
 * `dangerouslySetInnerHTML`, so what survives the renderer is the whole
 * security boundary for Drive sync. The people who can edit those documents are
 * controlled by a Drive sharing setting, not by this repository, and once sync
 * runs on a schedule nobody reads the content before it renders.
 *
 * So the allowlist gets a test that fails loudly.
 *
 *   npm run check:sanitize
 */
import assert from "node:assert/strict";

import { cleanDriveExport } from "../lib/clean-drive-export";
import { renderMarkdown } from "../lib/reference/render";
import { sanitizeRenderedHtml } from "../lib/reference/sanitize";

const render = (markdown: string) => renderMarkdown(markdown, "drive").html;

/* The one tag the cleaner deliberately emits still works. */
{
  const html = render("Doors at 10<br>Close at 1");
  assert.ok(html.includes("<br />"), `<br> must survive, got: ${html}`);
}

/* …in every spelling the cleaner or an editor might produce. */
for (const form of ["<br>", "<br/>", "<br />", "<BR>"]) {
  const html = render(`a${form}b`);
  assert.ok(
    html.includes("<br />"),
    `${form} should render as a break, got: ${html}`,
  );
}

/*
 * Nothing else does. Each of these is a real way a document could take over the
 * page — a script, an event handler, an external image beacon, an embedded
 * frame.
 */
const attacks: [string, string][] = [
  ["script", "<script>alert(1)</script>"],
  ["img onerror", `<img src=x onerror="alert(1)">`],
  ["svg onload", `<svg onload="alert(1)">`],
  ["iframe", `<iframe src="https://evil.example"></iframe>`],
  ["anchor javascript", `<a href="javascript:alert(1)">click</a>`],
  ["style", `<style>body{display:none}</style>`],
  ["form", `<form action="https://evil.example"><input name="x"></form>`],
  ["br with handler", `<br onclick="alert(1)">`],
  ["object", `<object data="https://evil.example"></object>`],
];

for (const [name, markup] of attacks) {
  const html = render(`Before ${markup} after`);

  assert.ok(
    !/<script|<iframe|<object|<style|<form|<svg|<img/i.test(html),
    `${name}: a live tag survived — ${html}`,
  );
  /*
   * A handler *inside a live tag*. Escaped markup keeps the text `onerror=` —
   * visible and inert, inside `&lt;…&gt;` — so matching the word alone would
   * fail on correct output. What matters is a real `<` that opens an element
   * carrying an `on…=` attribute.
   */
  assert.ok(
    !/<[^>]*\son\w+\s*=/i.test(html),
    `${name}: an event handler survived on a live tag — ${html}`,
  );
  assert.ok(
    html.includes("&lt;"),
    `${name}: expected the markup escaped and visible, got: ${html}`,
  );
}

/*
 * `<br onclick=…>` is not a `<br>`. The allowlist matches the bare tag only, so
 * an attribute-carrying one is escaped whole rather than having its attributes
 * dropped — no partial parse, no second-guessing.
 */
{
  const html = render(`x<br onclick="alert(1)">y`);
  assert.ok(
    !html.includes("<br />"),
    `an attributed <br> must not be allowed through: ${html}`,
  );
}

/*
 * A document that literally writes the entity `&lt;br&gt;` must display the
 * characters, not become a line break.
 *
 * This is the case that broke the first design. `marked` preserves existing
 * entities rather than re-escaping them, so the text arrives as `&lt;br&gt;` —
 * indistinguishable, in the finished HTML, from a tag the renderer had escaped.
 * A pass restoring `<br>` over the output turned it into a real break. Deciding
 * per HTML token means entity text is never a candidate at all.
 */
{
  const html = render("literally &lt;br&gt; please");
  assert.ok(
    !html.includes("<br"),
    `entity text must not become a live break, got: ${html}`,
  );
  assert.ok(
    html.includes("&lt;br&gt;"),
    `the entity must survive as text, got: ${html}`,
  );
}

/*
 * Markdown links and images. These never become HTML tokens, so the tag
 * allowlist above never sees them — `marked` rendered `[x](javascript:…)` as a
 * live link until the URL allowlist existed. Every variant here produced an
 * executable href before the fix.
 */
const hostileUrls = [
  "javascript:alert(1)",
  "JavaScript:alert(1)",
  "  javascript:alert(1)",
  "java\tscript:alert(1)",
  "java&#58;script:alert(1)",
  "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
  "vbscript:msgbox(1)",
  "file:///etc/passwd",
];

for (const url of hostileUrls) {
  const link = render(`[click](${url})`);
  assert.ok(
    !/<a\s/i.test(link),
    `link to ${JSON.stringify(url)} must not render as an anchor: ${link}`,
  );
  assert.ok(link.includes("click"), `the link text must survive: ${link}`);

  const image = render(`![alt text](${url})`);
  assert.ok(
    !/<img\s/i.test(image),
    `image from ${JSON.stringify(url)} must not render: ${image}`,
  );
}

/* An SVG data URI is a document, not a picture. Refused. */
assert.ok(
  !/<img\s/i.test(render("![x](data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=)")),
  "an SVG data URI must not render as an image",
);

/*
 * A remote image is refused too. Loading one tells its host the reader's IP,
 * user-agent and when they opened the page, so a document editor could learn
 * when each operator reads the Manual. Not script execution, which is why the
 * first pass allowed it; found on review.
 */
for (const url of ["https://evil.example/beacon.png", "http://evil.example/b.gif"]) {
  assert.ok(
    !/<img\s/i.test(render(`![x](${url})`)),
    `a remote image (${url}) must not render`,
  );
}

/* The links the documents actually use still work. */
{
  const html = render(
    "[site](https://example.com) [mail](mailto:a@b.com) [top](#top) [app](/roster)",
  );
  for (const href of ["https://example.com", "mailto:a@b.com", "#top", "/roster"]) {
    assert.ok(html.includes(`href="${href}"`), `${href} must survive: ${html}`);
  }
}

/*
 * A query string must reach the browser intact. `&` is escaped once for the
 * attribute, which a browser reads back as `&` — escaped twice it would become
 * a literal `&amp;` in the URL and break the link.
 */
{
  const html = render("[q](https://example.com/search?a=1&b=2)");
  assert.ok(
    html.includes('href="https://example.com/search?a=1&amp;b=2"'),
    `a query string must be escaped exactly once: ${html}`,
  );
}

/*
 * The *names* of the attributes on every element, read the way a browser reads
 * them: a quoted value is one unit, and `&quot;` inside it is not a quote. A
 * substring search for `onmouseover=` would fire on text sitting harmlessly
 * inside a title's value — which is exactly what an escaped attack looks like.
 */
function attributeNames(html: string) {
  const names: string[] = [];
  for (const tag of html.match(/<[a-z][^>]*>/gi) ?? []) {
    const body = tag.replace(/^<[a-z0-9]+/i, "");
    for (const match of body.matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g)) {
      names.push(match[1].toLowerCase());
    }
  }
  return names;
}

/* A quote in a title cannot close the attribute and open another. */
{
  const html = render('[x](https://example.com "a\\" onmouseover=\\"alert(1)")');
  const names = attributeNames(html);
  assert.ok(
    !names.some((name) => name.startsWith("on")),
    `a title must not be able to inject an attribute — got [${names.join(", ")}] in ${html}`,
  );
  assert.deepEqual(
    names.filter((name) => name !== "href" && name !== "title"),
    [],
    `the link should carry href and title only: ${html}`,
  );
}

/* A raster data URI image still renders — the Manual's diagrams are these. */
assert.ok(
  /<img\s[^>]*src="data:image\/png;base64,/i.test(
    render("![diagram](data:image/png;base64,iVBORw0KGgo=)"),
  ),
  "a PNG data URI must render",
);

/*
 * The raw-block bypass, found by an independent review after every check above
 * already passed. A literal `<code>` puts marked into a raw-block state in
 * which later text is emitted unescaped, so a tag marked itself does not
 * recognise — `<img/src=…>`, with a slash where a space would be — reached the
 * page live. It crossed paragraphs, and Google's `\<` escaping did not help
 * because the cleaner unescapes it. These run through the cleaner as a synced
 * document does.
 */
const rawBlock: [string, string][] = [
  ["same line", "Hello <code> <img/src=x onerror=alert(1)>"],
  ["as Drive exports it", "Hello \\<code\\> \\<img/src=x onerror=alert(1)\\>"],
  ["across paragraphs", "Use <code>\n\n## Later\n\nMuch later <img/src=x onerror=alert(1)>"],
  ["svg", "a <code> <svg/onload=alert(1)>"],
  ["details", "a <kbd> <details/open/ontoggle=alert(1)>"],
  ["in a table cell", "| a |\n| --- |\n| <pre> <img/src=x onerror=alert(1)> |"],
];

for (const [name, markdown] of rawBlock) {
  const html = renderMarkdown(cleanDriveExport(markdown), "drive").html;
  const names = attributeNames(html);
  assert.ok(
    !names.some((attr) => attr.startsWith("on")),
    `raw-block ${name}: a live handler survived — ${html}`,
  );
  assert.ok(
    !/<(img|svg|details)[\s/>]/i.test(html),
    `raw-block ${name}: a live element survived — ${html}`,
  );
}

/*
 * The last layer, tested on its own. `sanitizeRenderedHtml` is fed hostile
 * HTML directly — standing in for the next marked emission path nobody has
 * found yet. Whatever reaches it, only the allowlist may leave.
 */
{
  const hostile = [
    `<p>ok</p><script>alert(1)</script>`,
    `<img/src=x onerror=alert(1)>`,
    `<a href="javascript:alert(1)">x</a>`,
    `<a href="jav&#x09;ascript:alert(1)">x</a>`,
    `<iframe src="https://evil.example"></iframe>`,
    `<svg><script>alert(1)</script></svg>`,
    `<p style="background:url(javascript:alert(1))">x</p>`,
    `<img src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=">`,
    `<form action="https://evil.example"><input name="password"></form>`,
    `<input type="text" value="phish">`,
    `<input type="checkbox">`,
    `<td align="left" onclick="alert(1)">x</td>`,
    `<th align="expression(alert(1))">x</th>`,
    `<div data-annotation="x" onmouseover="alert(1)">x</div>`,
    `<math><mtext><table><mglyph><style><img src=x onerror=alert(1)></style></mglyph></table></mtext></math>`,
  ].join("\n");

  const out = sanitizeRenderedHtml(hostile);
  const names = attributeNames(out);

  assert.ok(!/<(script|iframe|svg|form|style|math)\b/i.test(out), `a forbidden element survived: ${out}`);
  assert.ok(!names.some((attr) => attr.startsWith("on")), `a handler survived: ${out}`);
  assert.ok(!names.includes("style"), `a style attribute survived: ${out}`);
  assert.ok(!/javascript:/i.test(out.replace(/&[^;]+;/g, "")), `a javascript: URL survived: ${out}`);
  assert.ok(!/data:image\/svg/i.test(out), `an SVG data URI survived: ${out}`);
  assert.ok(!/type="text"/i.test(out), `a text input survived: ${out}`);
  assert.ok(!/<input(?![^>]*\bdisabled\b)[^>]*>/i.test(out), `an enabled checkbox survived: ${out}`);
  assert.ok(!/align="expression/i.test(out), `an arbitrary align value survived: ${out}`);
  assert.ok(out.includes("<p>ok</p>"), `ordinary markup must survive the sanitizer: ${out}`);
}

/* Ordinary markdown is untouched — this must not have broken the Manual. */
{
  const html = render("# Title\n\n**bold** and [a link](https://example.com)\n");
  assert.ok(html.includes("<h1"), "headings still render");
  assert.ok(html.includes("<strong>"), "bold still renders");
  assert.ok(html.includes('href="https://example.com"'), "links still render");
}

/* Tables are the Manual's whole structure. */
{
  const html = render("| Post | Who |\n| --- | --- |\n| Stairs | Aleks |\n");
  assert.ok(html.includes("<table"), "tables still render");
}

console.log("sanitize: all checks passed");

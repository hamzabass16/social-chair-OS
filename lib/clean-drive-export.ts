/**
 * Repairs the mechanical damage in a Google Docs markdown export.
 *
 * Drive's export escapes punctuation that was never markup, encodes in-cell
 * line breaks as `&#10;`, and occasionally emits UTF-8 that was decoded as
 * Latin-1. None of it is legible when rendered.
 *
 * The same function runs on the repo mirror, in the CLI, and on every Drive
 * sync, which is why it lives here rather than inside the script: importing a
 * CLI to reuse its logic would run the CLI.
 *
 * It repairs; it does not restructure. Some cells in the Manual hold an entire
 * job description, and guessing that structure produces worse output than
 * leaving it alone.
 *
 * Idempotent: running it twice changes nothing the first run already fixed.
 */

/**
 * Punctuation Drive escapes that markdown never needed escaped.
 *
 * `|` is deliberately absent. The Manual escapes pipes *inside* table cells —
 * a post can carry a whole nested table in one cell —
 * and unescaping those turns literal pipes back into column separators, which
 * splits the row. There the escape is load-bearing.
 */
const OVER_ESCAPED = ["*", "[", "]", "#", "_", "<", ">", "`"];

/**
 * A run of characters that looks like UTF-8 read as Latin-1: a lead byte in
 * the C2-F4 range followed by continuation bytes in the 80-BF range.
 */
export const MOJIBAKE = /[Â-ô][-¿]+/g;

function repairMojibake(text: string) {
  return text.replace(MOJIBAKE, (run) => {
    try {
      const bytes = Uint8Array.from(run, (char) => char.charCodeAt(0));
      const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      // Only accept a decode that produced something outside Latin-1, which is
      // what a genuine mis-decode looks like. Anything else was already fine.
      return /[Ā-￿]|[\u{10000}-\u{10ffff}]/u.test(decoded)
        ? decoded
        : run;
    } catch {
      return run;
    }
  });
}

function unescapePunctuation(text: string) {
  let out = text;
  for (const character of OVER_ESCAPED) {
    // Drive double-escapes inside table cells, so collapse \\x before \x.
    out = out.split(`\\\\${character}`).join(character);
    out = out.split(`\\${character}`).join(character);
  }
  return out;
}

/**
 * `&#10;` is a line break Drive crammed into a table cell. A real newline would
 * end the row, so it becomes `<br>`, which markdown renderers pass through.
 */
function repairLineBreaks(text: string) {
  return text.replace(/&#10;/g, "<br>");
}

/** Drive pads with lines containing only spaces; they defeat list grouping. */
function trimBlankLines(text: string) {
  return text
    .split("\n")
    .map((line) => (line.trim() === "" ? "" : line.replace(/\s+$/, "")))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

export function cleanDriveExport(text: string) {
  return trimBlankLines(
    repairLineBreaks(unescapePunctuation(repairMojibake(text))),
  );
}

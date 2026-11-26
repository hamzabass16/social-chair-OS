import Link from "next/link";

import { renderMarkdown } from "@/lib/reference/render";
import type { RunbookSection, Who } from "@/lib/runbook";

/**
 * Sections of a repository document, each collapsible: a runbook's parts under
 * a handover step, each naming who does it from the handover's own chairs, or
 * the guide's pages. Rendered through the same sanitiser as every Drive
 * document; the text is the repository file, so there is one copy.
 */
export function RunbookSections({
  intro,
  sections,
  chairs = { outgoing: "", incoming: "" },
  underCheckbox = false,
  open,
  pages,
}: {
  intro?: string;
  sections: RunbookSection[];
  /** The handover's chairs, named on each part; a document with no parts needs none. */
  chairs?: { outgoing: string; incoming: string };
  /** Inside a handover step: on a phone, run under the checkbox, since the step's text column alone is too narrow. */
  underCheckbox?: boolean;
  /** The section to open, by anchor. */
  open?: string | null;
  /** A link to the real page, by anchor: the guide's "Open …". */
  pages?: Record<string, { href: string; label: string }>;
}) {
  const by: Record<Who, string> = {
    outgoing: `Br. ${chairs.outgoing}, outgoing chair`,
    incoming: `Br. ${chairs.incoming}, incoming chair`,
    both: `Br. ${chairs.outgoing} and Br. ${chairs.incoming}`,
  };
  const block = (key: string, anchor: string | undefined, summary: React.ReactNode, markdown: string) => (
    <details key={key} id={anchor} open={Boolean(anchor) && anchor === open} className="mt-2 scroll-mt-16 rounded-control border border-hairline">
      <summary className="flex min-h-11 cursor-pointer items-center px-3 py-2 text-subhead">{summary}</summary>
      <div className="border-t border-hairline px-3 py-2">
        <div className="reference-body runbook-body" dangerouslySetInnerHTML={{ __html: renderMarkdown(markdown, "repo").html }} />
        {anchor && pages?.[anchor] ? (
          <Link href={pages[anchor].href as never} className="inline-flex min-h-11 items-center text-subhead text-accent-text hover:underline">
            Open {pages[anchor].label}
          </Link>
        ) : null}
      </div>
    </details>
  );
  return (
    <div className={underCheckbox ? "mt-2 -ml-11 lg:ml-0" : "mt-2"}>
      {intro ? block("intro", undefined, <span className="font-medium">Before you start</span>, intro) : null}
      {sections.map((section) =>
        block(
          section.title,
          section.anchor,
          section.part ? (
            <span>
              <span className="font-medium">Part {section.part}</span>
              {section.who ? <span className="text-text-secondary"> · {by[section.who]}</span> : null}
              {section.task ? <span className="block text-footnote text-text-secondary">{section.task[0].toUpperCase() + section.task.slice(1)}</span> : null}
            </span>
          ) : (
            <span className="font-medium">{section.title}</span>
          ),
          section.markdown,
        ),
      )}
    </div>
  );
}

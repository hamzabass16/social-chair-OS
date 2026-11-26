import { readFileSync } from "node:fs";
import { join } from "node:path";

import { AppHeader } from "@/components/app/app-header";
import { RunbookSections } from "@/components/app/runbook-sections";
import { ListSection } from "@/components/ui/list";
import { PageBody } from "@/components/ui/page-body";
import { GUIDE_FILE, routeForAnchor } from "@/lib/guide";
import { renderMarkdown } from "@/lib/reference/render";
import { splitRunbook } from "@/lib/runbook";
import { requireOperator } from "@/lib/session";

export const metadata = { title: "Guide" };

/**
 * Settings → Guide: every page, from the repository's guide, opened at the
 * section the ? beside a page's title asked for. Words and links to the real
 * pages, never screenshots, which go stale.
 */
export default async function GuidePage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  await requireOperator();
  const { open } = await searchParams;
  const { intro, sections } = splitRunbook(readFileSync(join(process.cwd(), GUIDE_FILE), "utf8"));
  const pages = Object.fromEntries(
    sections.flatMap((section) => {
      const href = routeForAnchor(section.anchor);
      return href ? [[section.anchor, { href, label: section.title }]] : [];
    }),
  );

  return (
    <>
      <AppHeader title="Guide" subtitle="Every page: what it is for, when, and the mistakes to avoid" />
      <PageBody>
        <ListSection header="The pages" footer={`Also in the repository at ${GUIDE_FILE}, readable when the app is not.`}>
          <div className="px-4 pb-3">
            {intro ? <div className="reference-body runbook-body pt-3 text-text-secondary" dangerouslySetInnerHTML={{ __html: renderMarkdown(intro, "repo").html }} /> : null}
            <RunbookSections sections={sections} open={open ?? null} pages={pages} />
          </div>
        </ListSection>
      </PageBody>
    </>
  );
}

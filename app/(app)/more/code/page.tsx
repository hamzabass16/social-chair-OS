import { readFileSync } from "node:fs";
import { join } from "node:path";

import { eq } from "drizzle-orm";

import { AppHeader } from "@/components/app/app-header";
import { RunbookSections } from "@/components/app/runbook-sections";
import { PasteBox } from "@/components/app/sync-review";
import { ListSection } from "@/components/ui/list";
import { PageBody } from "@/components/ui/page-body";
import { db } from "@/lib/db";
import { brothers, externalAccounts } from "@/lib/db/schema";
import { splitRunbook } from "@/lib/runbook";
import { requireOperator } from "@/lib/session";

export const metadata = { title: "Working on the code" };

/** The guide, read from the repository file so the app and the repo show one text. */
const GUIDE = "docs/ai-assistants.md";

/**
 * Settings → Working on the code. How a chair who is not a developer sets up a
 * coding assistant and works safely, the first message for every session, and
 * who the technical steward is now.
 */
export default async function WorkingOnTheCodePage() {
  await requireOperator();
  const { intro, sections } = splitRunbook(readFileSync(join(process.cwd(), GUIDE), "utf8"));
  const first = sections.find((section) => section.anchor === "the-first-message");
  const prompt = first?.markdown.match(/```\n?([\s\S]*?)\n?```/)?.[1]?.trim() ?? null;

  const steward = await db.query.externalAccounts.findFirst({ where: eq(externalAccounts.seedKey, "steward"), columns: { ownerBrotherId: true } });
  const holder = steward?.ownerBrotherId
    ? await db.query.brothers.findFirst({ where: eq(brothers.id, steward.ownerBrotherId), columns: { name: true } })
    : null;

  return (
    <>
      <AppHeader title="Working on the code" subtitle="A coding assistant, set up and used safely" />
      <PageBody>
        <ListSection header="The technical steward" footer="The second person who can repair the app. Change who holds the role in Settings → Accounts.">
          <p className="px-4 py-3 text-body">{holder ? `Br. ${holder.name} holds the role now.` : "No one is named. Name the steward in Settings → Accounts."}</p>
        </ListSection>

        {prompt ? (
          <ListSection header="Paste first, every session" footer="The assistant reads the rules, says them back, and waits for your yes before it edits anything.">
            <div className="px-4 pb-3">
              <PasteBox where="the first message of every session with your coding assistant" text={prompt} />
            </div>
          </ListSection>
        ) : null}

        <ListSection header="The guide" footer={`Also in the repository at ${GUIDE}, readable when the app is not.`}>
          <div className="px-4 pb-3">
            <RunbookSections intro={intro} sections={sections.filter((section) => section !== first)} />
          </div>
        </ListSection>
      </PageBody>
    </>
  );
}

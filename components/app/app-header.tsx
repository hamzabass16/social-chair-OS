import * as React from "react";

import { GuideLink } from "@/components/app/guide-link";
import { TermSelector } from "@/components/app/term-selector";
import { PageHeader } from "@/components/ui/page-header";
import { loadTermContext } from "@/lib/terms";

/**
 * Page header with the term lens in the phone nav bar. On desktop the term
 * selector lives at the top of the sidebar instead.
 *
 * This module reads the database. Never import it from a client component —
 * PageBody lives in components/ui/page-body.tsx for that reason.
 */
export async function AppHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  const { options, viewed } = await loadTermContext();

  return (
    <PageHeader
      title={title}
      subtitle={subtitle}
      action={action}
      help={<GuideLink />}
      navAction={
        viewed ? (
          <TermSelector terms={options} viewedTermId={viewed.id} />
        ) : null
      }
    />
  );
}

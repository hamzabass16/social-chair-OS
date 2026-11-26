import { redirect } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import { MetricsScreen } from "@/components/app/metrics-screen";
import { PageBody } from "@/components/ui/page-body";
import { loadCompleteEvents, loadEventFigures } from "@/lib/analytics";
import { inputsOf, loadCustomMetrics } from "@/lib/custom-metrics";
import { requireOperator } from "@/lib/session";

export const metadata = { title: "Custom metrics" };

export default async function MetricsPage() {
  const user = await requireOperator();
  if (user.role !== "ADMIN") redirect("/analytics");
  const [metrics, complete] = await Promise.all([loadCustomMetrics(true), loadCompleteEvents()]);
  // The preview runs against the most recent completed event.
  const latest = complete.at(-1);
  const figures = latest ? await loadEventFigures(latest) : null;
  return (
    <>
      <AppHeader title="Custom metrics" subtitle="Your own figures, from what each event already holds" />
      <PageBody>
        <MetricsScreen
          sample={figures ? { name: figures.name, inputs: inputsOf(figures) } : null}
          rows={metrics.map((metric) => ({ id: metric.id, name: metric.name, formula: metric.formula, format: metric.format, retired: metric.retiredAt !== null }))}
        />
      </PageBody>
    </>
  );
}

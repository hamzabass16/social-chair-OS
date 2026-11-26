"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

import { recordStockCount } from "@/app/(app)/stock/actions";
import { AmountRows, CATEGORY_LABEL } from "@/components/app/stock-screen";
import { SelectRow } from "@/components/ui/select-row";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { formatStock, formatVariance, toBase } from "@/lib/stock";
import type { StockRow } from "@/lib/stock-data";
import { useAction } from "@/lib/use-action";

type Entry = { whole: string; loose: string };

const int = (value: string) => (value.trim() === "" ? 0 : Math.max(0, Math.round(Number(value) || 0)));

/**
 * Every active item, counted as it is found:
 *
 * - a spirit as sealed bottles plus the millilitres left in opened ones;
 * - a mixer as sealed bottles only — an opened one is not kept;
 * - everything else as a count.
 *
 * An item left blank is not counted, rather than counted as zero: a blank means
 * nobody looked, and a zero would wipe out stock that is really there.
 */
export function StockCount({
  items,
  events,
  eventId: initialEvent,
  locked,
}: {
  items: StockRow[];
  events: { id: string; name: string }[];
  eventId: string;
  /** Set when the chosen event is in a past term. */
  locked: string | null;
}) {
  const router = useRouter();
  const [eventId, setEventId] = React.useState(initialEvent);
  const [entries, setEntries] = React.useState<Record<string, Entry>>({});
  const save = useAction();

  const counted = items.filter((item) => {
    const entry = entries[item.id];
    return entry && (entry.whole.trim() !== "" || entry.loose.trim() !== "");
  });

  function set(itemId: string, patch: Partial<Entry>) {
    setEntries((all) => ({ ...all, [itemId]: { ...(all[itemId] ?? { whole: "", loose: "" }), ...patch } }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    void save.run(
      () =>
        recordStockCount({
          eventId: eventId || null,
          lines: counted.map((item) => ({
            itemId: item.id,
            quantity: toBase(int(entries[item.id].whole), int(entries[item.id].loose), item),
          })),
        }),
      { onSuccess: () => router.push("/stock"), refresh: false },
    );
  }

  return (
    <form onSubmit={submit}>
      <ListSection
        footer="Pour out leftover punch. It is never re-served, so it is never counted."
      >
        <SelectRow
          label="After"
          value={eventId}
          onChange={setEventId}
          disabled={Boolean(locked)}
          options={[{ value: "", label: "No event" }, ...events.map((ev) => ({ value: ev.id, label: ev.name }))]}
        />
      </ListSection>

      {locked ? <p className="mb-6 px-4 text-subhead text-text-secondary">{locked}</p> : null}

      <div className="lg:grid lg:grid-cols-3 lg:gap-x-6">
        {(["SPIRIT", "MIXER", "SUPPLY"] as const).map((category) => {
          const rows = items.filter((item) => item.category === category);
          if (rows.length === 0) return null;
          return (
            <ListSection key={category} header={CATEGORY_LABEL[category]}>
              {rows.map((item) => {
                const entry = entries[item.id] ?? { whole: "", loose: "" };
                const touched = entry.whole.trim() !== "" || entry.loose.trim() !== "";
                const found = toBase(int(entry.whole), int(entry.loose), item);
                return (
                  <fieldset key={item.id} disabled={Boolean(locked)} className="border-b border-hairline last:border-b-0">
                    <legend className="sr-only">{item.name}</legend>
                    <div className="px-4 pt-3">
                      <p className="text-body font-medium">{item.name}</p>
                      <p className="mt-0.5 text-footnote text-text-secondary">
                        Ledger expects {formatStock(item.onHand, item)}
                        {touched ? ` · ${formatVariance(found - item.onHand, item)}` : ""}
                      </p>
                    </div>
                    <AmountRows
                      item={category === "MIXER" ? { ...item, unitSize: 1 } : item}
                      whole={entry.whole}
                      loose={entry.loose}
                      onWhole={(whole) => set(item.id, { whole })}
                      onLoose={(loose) => set(item.id, { loose })}
                      wholeLabel={category === "SUPPLY" && item.unitSize === 1 ? "Count" : "Sealed"}
                      looseLabel={category === "SPIRIT" ? "Opened, left" : "Loose"}
                    />
                  </fieldset>
                );
              })}
            </ListSection>
          );
        })}
      </div>

      {save.error ? <p className="mb-2 px-4 text-footnote text-danger">{save.error}</p> : null}
      <div className="px-4 pb-8 lg:max-w-md lg:px-0">
        <Button type="submit" size="lg" loading={save.pending} disabled={Boolean(locked) || counted.length === 0}>
          {counted.length === 0
            ? "Enter what you find"
            : `Record count · ${counted.length} of ${items.length} items`}
        </Button>
      </div>
    </form>
  );
}

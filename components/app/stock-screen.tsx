"use client";

import { Boxes, Plus } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import {
  addDefaultStockItems,
  recordStockMovement,
  saveStockItem,
} from "@/app/(app)/stock/actions";
import { ItemPhotos, PhotoThumb } from "@/components/app/item-photos";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListButtonRow, ListRow, ListSection } from "@/components/ui/list";
import { NumberRow } from "@/components/ui/number-row";
import { SelectRow } from "@/components/ui/select-row";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { PRODUCTS, type ProductId } from "@/lib/beverage";
import type { StockCategory } from "@/lib/db/schema";
import { formatStock, formatVariance, toBase, type ItemShape } from "@/lib/stock";
import type { StockRow } from "@/lib/stock-data";
import { houseTime } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";

type EventOption = { id: string; name: string; date: string };

export const CATEGORY_LABEL: Record<StockCategory, string> = {
  SPIRIT: "Spirits",
  MIXER: "Mixers",
  SUPPLY: "Supplies",
};

const KIND_LABEL = {
  PURCHASE: "Bought",
  USED: "Used",
  COUNT: "Counted",
  CORRECTION: "Corrected",
} as const;

function countDetail(item: StockRow) {
  if (!item.lastCount) return "Never counted";
  const when = `Counted ${houseTime(item.lastCount.at, "d MMM")}`;
  if (item.lastCount.variance === null || item.lastCount.variance === 0) return when;
  return `${when} · ${formatVariance(item.lastCount.variance, item)}`;
}

export function StockScreen({
  items,
  events,
  canEdit,
}: {
  items: StockRow[];
  events: EventOption[];
  canEdit: boolean;
}) {
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<StockRow | "new" | null>(null);
  const seed = useAction();
  const open = items.find((item) => item.id === openId) ?? null;

  if (items.length === 0) {
    return (
      <>
        <EmptyState
          icon={Boxes}
          title="Nothing tracked yet"
          instruction={
            canEdit
              ? "Start from the standard list — every spirit size the plans buy, the two mixers, cups, water, ice, wristbands, green tape and markers — and edit from there."
              : "An admin starts the list."
          }
          action={
            canEdit ? (
              <Button
                loading={seed.pending}
                onClick={() => seed.run(() => addDefaultStockItems())}
              >
                Add the standard list
              </Button>
            ) : null
          }
        />
        {seed.error ? <p className="px-4 text-center text-footnote text-danger">{seed.error}</p> : null}
      </>
    );
  }

  const active = items.filter((item) => item.active);
  const inactive = items.filter((item) => !item.active);

  return (
    <>
      <div className="lg:grid lg:grid-cols-2 lg:gap-x-6">
        {(["SPIRIT", "MIXER", "SUPPLY"] as const).map((category) => {
          const rows = active.filter((item) => item.category === category);
          if (rows.length === 0) return null;
          return (
            <ListSection key={category} header={CATEGORY_LABEL[category]}>
              {rows.map((item) => (
                <ListButtonRow
                  key={item.id}
                  leading={<PhotoThumb photo={item.photos[0]} />}
                  label={item.name}
                  detail={countDetail(item)}
                  value={formatStock(item.onHand, item)}
                  onClick={() => setOpenId(item.id)}
                />
              ))}
            </ListSection>
          );
        })}
      </div>

      {inactive.length > 0 ? (
        <ListSection
          header="Inactive"
          footer="Not counted or planned against. The ledger is kept."
          className="lg:max-w-md"
        >
          {inactive.map((item) => (
            <ListButtonRow
              key={item.id}
              leading={<PhotoThumb photo={item.photos[0]} />}
              label={item.name}
              value={formatStock(item.onHand, item)}
              onClick={() => setOpenId(item.id)}
            />
          ))}
        </ListSection>
      ) : null}

      {canEdit ? (
        <div className="flex flex-wrap gap-3 px-4 lg:px-0">
          <Button asChild>
            <Link href="/stock/count">Count stock</Link>
          </Button>
          <Button variant="secondary" onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden />
            Add item
          </Button>
        </div>
      ) : null}

      <Sheet
        open={open !== null}
        onOpenChange={(next) => !next && setOpenId(null)}
        title={open?.name ?? ""}
        description={open ? `On hand: ${formatStock(open.onHand, open)}` : undefined}
      >
        {open ? (
          <ItemDetail
            key={open.id}
            item={open}
            events={events}
            canEdit={canEdit}
            onEdit={() => {
              setOpenId(null);
              setEditing(open);
            }}
          />
        ) : null}
      </Sheet>

      <Sheet
        open={editing !== null}
        onOpenChange={(next) => !next && setEditing(null)}
        title={editing === "new" ? "Add item" : "Edit item"}
      >
        {editing ? (
          <ItemForm
            key={editing === "new" ? "new" : editing.id}
            item={editing === "new" ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </>
  );
}

/** Whole purchase units plus a loose remainder — how stock is actually counted. */
export function AmountRows({
  item,
  whole,
  loose,
  onWhole,
  onLoose,
  wholeLabel,
  looseLabel,
}: {
  item: ItemShape;
  whole: string;
  loose: string;
  onWhole: (value: string) => void;
  onLoose: (value: string) => void;
  wholeLabel?: string;
  looseLabel?: string;
}) {
  const units = `${item.purchaseUnit[0].toUpperCase()}${item.purchaseUnit.slice(1)}s`;
  return (
    <>
      <NumberRow label={wholeLabel ?? units} value={whole} onChange={onWhole} />
      {item.unitSize > 1 ? (
        <NumberRow
          label={looseLabel ?? "Loose"}
          unit={item.unit === "ML" ? "mL" : ""}
          value={loose}
          onChange={onLoose}
        />
      ) : null}
    </>
  );
}

const int = (value: string) => (value.trim() === "" ? 0 : Math.max(0, Math.round(Number(value) || 0)));

function ItemDetail({
  item,
  events,
  canEdit,
  onEdit,
}: {
  item: StockRow;
  events: EventOption[];
  canEdit: boolean;
  onEdit: () => void;
}) {
  const [kind, setKind] = React.useState<"PURCHASE" | "USED" | "CORRECTION">("PURCHASE");
  const [direction, setDirection] = React.useState<"ADD" | "REMOVE">("ADD");
  const [whole, setWhole] = React.useState("");
  const [loose, setLoose] = React.useState("");
  const [eventId, setEventId] = React.useState("");
  const [note, setNote] = React.useState("");
  const save = useAction();

  const amount = toBase(int(whole), int(loose), item);
  const signed = kind === "CORRECTION" && direction === "REMOVE" ? -amount : amount;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    void save.run(
      () =>
        recordStockMovement({
          itemId: item.id,
          kind,
          quantity: signed,
          eventId: eventId || null,
          note: note.trim() || null,
        }),
      {
        onSuccess: () => {
          setWhole("");
          setLoose("");
          setNote("");
        },
      },
    );
  }

  return (
    <div className="px-4 pb-6">
      <ItemPhotos kind="stock" itemId={item.id} itemName={item.name} photos={item.photos} canEdit={canEdit} />
      {canEdit ? (
        <form onSubmit={submit} className="mb-6">
          <Segmented
            label="What happened"
            value={kind}
            onChange={setKind}
            options={[
              { value: "PURCHASE", label: "Bought" },
              { value: "USED", label: "Used" },
              { value: "CORRECTION", label: "Correct" },
            ]}
          />
          <div className="list-card mt-3 overflow-hidden rounded-card bg-surface-2/40">
            {kind === "CORRECTION" ? (
              <div className="px-4 pt-3">
                <Segmented
                  label="Direction"
                  value={direction}
                  onChange={setDirection}
                  options={[
                    { value: "ADD", label: "Add" },
                    { value: "REMOVE", label: "Remove" },
                  ]}
                />
              </div>
            ) : null}
            <AmountRows item={item} whole={whole} loose={loose} onWhole={setWhole} onLoose={setLoose} />
            <SelectRow
              label="Event"
              value={eventId}
              onChange={setEventId}
              options={[{ value: "", label: "None" }, ...events.map((ev) => ({ value: ev.id, label: ev.name }))]}
            />
            <div className="px-4 py-3">
              <label htmlFor={`${item.id}-note`} className="text-body">
                {kind === "CORRECTION" ? "Why" : "Note"}
              </label>
              <input
                id={`${item.id}-note`}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={200}
                placeholder={kind === "CORRECTION" ? "Required: what was wrong" : "Optional"}
                className="mt-2 h-11 w-full rounded-md bg-surface-2 px-3 text-body placeholder:text-text-secondary"
              />
            </div>
          </div>
          {save.error ? <p className="mt-2 text-footnote text-danger">{save.error}</p> : null}
          <Button type="submit" size="lg" className="mt-3" loading={save.pending} disabled={amount === 0}>
            {amount === 0 ? "Enter an amount" : `Record ${KIND_LABEL[kind].toLowerCase()}: ${formatStock(amount, item)}`}
          </Button>
        </form>
      ) : null}

      <h3 className="section-header mb-2">Ledger</h3>
      {item.ledger.length === 0 ? (
        <p className="text-subhead text-text-secondary">
          Nothing recorded. Record a purchase or a count to start it.
        </p>
      ) : (
        <ol className="list-card overflow-hidden rounded-card bg-surface-2/40">
          {item.ledger.map((entry) => (
            <li key={entry.id}>
              <ListRow
                label={
                  entry.kind === "COUNT"
                    ? `Counted ${formatStock(entry.quantity, item)}`
                    : `${KIND_LABEL[entry.kind]} ${entry.kind === "USED" ? "" : entry.quantity < 0 ? "−" : "+"}${formatStock(Math.abs(entry.quantity), item)}`
                }
                detail={[
                  houseTime(entry.recordedAt, "d MMM yyyy"),
                  entry.eventName,
                  entry.recordedBy,
                  entry.note,
                  entry.kind === "COUNT" && entry.expected !== null
                    ? `${formatStock(entry.expected, item)} expected · ${formatVariance(entry.quantity - entry.expected, item)}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
            </li>
          ))}
        </ol>
      )}

      {canEdit ? (
        <Button variant="ghost" className="mt-4" onClick={onEdit}>
          Edit item
        </Button>
      ) : null}
    </div>
  );
}

function ItemForm({ item, onDone }: { item: StockRow | null; onDone: () => void }) {
  const [name, setName] = React.useState(item?.name ?? "");
  const [category, setCategory] = React.useState<StockCategory>(item?.category ?? "SUPPLY");
  const [product, setProduct] = React.useState<string>(item?.product ?? "vodka-1750");
  const [unit, setUnit] = React.useState<"ML" | "COUNT">(item?.unit ?? "COUNT");
  const [purchaseUnit, setPurchaseUnit] = React.useState(item?.purchaseUnit ?? "");
  const [unitSize, setUnitSize] = React.useState(String(item?.unitSize ?? 1));
  const [active, setActive] = React.useState(item?.active ?? true);
  const save = useAction();
  const spirit = category === "SPIRIT";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    void save.run(
      () =>
        saveStockItem({
          id: item?.id ?? null,
          name: name.trim(),
          category,
          unit: spirit ? "ML" : unit,
          purchaseUnit: spirit ? "bottle" : purchaseUnit.trim(),
          unitSize: spirit ? PRODUCTS[product as ProductId].volumeMl : Math.max(1, int(unitSize)),
          product: spirit ? product : null,
          active,
        }),
      { onSuccess: onDone },
    );
  }

  return (
    <form onSubmit={submit} className="px-4 pb-6">
      <div className="list-card overflow-hidden rounded-card bg-surface-2/40">
        <div className="px-4 py-3">
          <label htmlFor="stock-name" className="text-body">
            Name
          </label>
          <input
            id="stock-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            className="mt-2 h-11 w-full rounded-md bg-surface-2 px-3 text-body"
          />
        </div>
        <div className="px-4 py-3">
          <Segmented
            label="Category"
            value={category}
            onChange={setCategory}
            options={(["SPIRIT", "MIXER", "SUPPLY"] as const).map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
          />
        </div>
        {spirit ? (
          <SelectRow
            label="Product"
            value={product}
            onChange={setProduct}
            options={Object.values(PRODUCTS).map((p) => ({
              value: p.id,
              label: p.name.includes(",") ? p.name : `${p.name}, ${p.short}`,
            }))}
          />
        ) : (
          <>
            <div className="px-4 py-3">
              <Segmented
                label="Measured in"
                value={unit}
                onChange={setUnit}
                options={[
                  { value: "COUNT", label: "Count" },
                  { value: "ML", label: "Millilitres" },
                ]}
              />
            </div>
            <div className="px-4 py-3">
              <label htmlFor="stock-unit" className="text-body">
                Bought as
              </label>
              <input
                id="stock-unit"
                value={purchaseUnit}
                onChange={(e) => setPurchaseUnit(e.target.value)}
                placeholder="bottle, roll, bag"
                maxLength={30}
                className="mt-2 h-11 w-full rounded-md bg-surface-2 px-3 text-body placeholder:text-text-secondary"
              />
            </div>
            <NumberRow
              label={unit === "ML" ? "Size of one" : "How many in one"}
              unit={unit === "ML" ? "mL" : ""}
              value={unitSize}
              onChange={setUnitSize}
              description={unit === "ML" ? "2,000 for a 2 L bottle." : "1 unless it comes in packs."}
            />
          </>
        )}
        <div className="flex min-h-11 items-center gap-3 px-4 py-3">
          <label htmlFor="stock-active" className="min-w-0 flex-1 text-body">
            Active
          </label>
          <Switch id="stock-active" checked={active} onCheckedChange={setActive} />
        </div>
      </div>
      <p className="mt-2 px-4 text-footnote text-text-secondary">
        Items are never deleted. Switch one off to stop counting and planning it; its ledger stays.
      </p>
      {save.error ? <p className="mt-2 text-footnote text-danger">{save.error}</p> : null}
      <Button type="submit" size="lg" className="mt-3" loading={save.pending} disabled={!name.trim()}>
        {item ? "Save" : "Add item"}
      </Button>
    </form>
  );
}

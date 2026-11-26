"use client";

import { Package, Plus } from "lucide-react";
import * as React from "react";

import { recordEquipmentChange, retireEquipmentItem, saveEquipmentItem, saveRental } from "@/app/(app)/equipment/actions";
import { ItemPhotos, PhotoThumb } from "@/components/app/item-photos";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListButtonRow, ListRow, ListSection } from "@/components/ui/list";
import { NumberRow } from "@/components/ui/number-row";
import { Segmented } from "@/components/ui/segmented";
import { SelectRow } from "@/components/ui/select-row";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import type { InventoryRow, RentalRow } from "@/lib/equipment-data";
import { applyChange, CHANGE_LABEL, CONDITION_LABEL, type CountChange, type EquipmentCondition } from "@/lib/equipment";
import { houseTime } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";

type EventOption = { id: string; name: string };

const qty = (n: number | null) => (n === null ? "Not counted" : String(n));
const int = (value: string) => (value.trim() === "" ? null : Math.max(0, Math.round(Number(value) || 0)));

function itemDetail(item: InventoryRow) {
  return [item.location ?? "Location not recorded", item.condition !== "GOOD" ? CONDITION_LABEL[item.condition] : null].filter(Boolean).join(" · ");
}

/**
 * The house's equipment and decorations by party theme, and the rental shop
 * list. Every item opens to its history; an admin records what happened to it
 * there. Nothing is deleted: an item is retired, and its history stays.
 */
export function EquipmentScreen({
  inventory,
  rentals,
  events,
  canEdit,
}: {
  inventory: InventoryRow[];
  rentals: RentalRow[];
  events: EventOption[];
  canEdit: boolean;
}) {
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<InventoryRow | "new" | null>(null);
  const [rental, setRental] = React.useState<RentalRow | "new" | null>(null);
  const open = inventory.find((item) => item.id === openId) ?? null;

  const inUse = inventory.filter((item) => !item.retired);
  const retired = inventory.filter((item) => item.retired);
  const themes = [...new Set(inUse.map((item) => item.theme))].sort((a, b) => (a === "General" ? -1 : b === "General" ? 1 : a.localeCompare(b)));

  return (
    <>
      {inUse.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Nothing recorded yet."
          instruction={canEdit ? "Walk the storage locations. Add each item with its party theme, how many, and where it lives." : "An admin records the house's equipment."}
          action={
            canEdit ? (
              <Button onClick={() => setEditing("new")}>
                <Plus className="size-4" aria-hidden />
                Add item
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="lg:grid lg:grid-cols-2 lg:gap-x-8">
          {themes.map((theme) => (
            <ListSection key={theme} header={theme === "General" ? "In the house · General" : `In the house · ${theme}`}>
              {inUse
                .filter((item) => item.theme === theme)
                .map((item) => (
                  <ListButtonRow key={item.id} leading={<PhotoThumb photo={item.photos[0]} />} label={item.name} detail={itemDetail(item)} value={qty(item.quantity)} onClick={() => setOpenId(item.id)} />
                ))}
            </ListSection>
          ))}
        </div>
      )}

      {canEdit && inUse.length > 0 ? (
        <div className="mb-8 px-4 lg:px-0">
          <Button variant="secondary" onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden />
            Add item
          </Button>
        </div>
      ) : null}

      <ListSection
        className="lg:max-w-2xl"
        header="the rental shop · by scale"
        footer="What a one-floor and a two-floor party need. The pull list rents what the house does not own."
      >
        {rentals.filter((r) => !r.retired).length === 0 ? <ListRow label="Nothing on the list" detail={canEdit ? "Add each item from past the rental shop receipts." : undefined} /> : null}
        {rentals
          .filter((r) => !r.retired)
          .map((r) => {
            const value = `${r.qtyOneFloor ?? "—"} · ${r.qtyTwoFloor ?? "—"}`;
            return canEdit ? (
              <ListButtonRow key={r.id} label={r.name} detail="One floor · two floors" value={value} onClick={() => setRental(r)} />
            ) : (
              <ListRow key={r.id} label={r.name} detail="One floor · two floors" value={value} />
            );
          })}
        {canEdit ? <ListButtonRow label={<span className="text-accent-text">Add a rental line</span>} onClick={() => setRental("new")} /> : null}
      </ListSection>

      {retired.length > 0 || rentals.some((r) => r.retired) ? (
        <ListSection className="lg:max-w-2xl" header="Retired" footer="Kept with their history. Open one to restore it.">
          {retired.map((item) => (
            <ListButtonRow key={item.id} leading={<PhotoThumb photo={item.photos[0]} />} label={item.name} detail={item.theme} value={qty(item.quantity)} onClick={() => setOpenId(item.id)} />
          ))}
          {rentals
            .filter((r) => r.retired)
            .map((r) =>
              canEdit ? <ListButtonRow key={r.id} label={r.name} detail="the rental shop" onClick={() => setRental(r)} /> : <ListRow key={r.id} label={r.name} detail="the rental shop" />,
            )}
        </ListSection>
      ) : null}

      <Sheet
        open={open !== null}
        onOpenChange={(next) => !next && setOpenId(null)}
        title={open?.name ?? ""}
        description={open ? `${open.theme} · ${qty(open.quantity)} · ${CONDITION_LABEL[open.condition]}` : undefined}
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

      <Sheet open={editing !== null} onOpenChange={(next) => !next && setEditing(null)} title={editing === "new" ? "Add item" : "Edit item"}>
        {editing ? <ItemForm key={editing === "new" ? "new" : editing.id} item={editing === "new" ? null : editing} themes={themes} onDone={() => setEditing(null)} /> : null}
      </Sheet>

      <Sheet open={rental !== null} onOpenChange={(next) => !next && setRental(null)} title={rental === "new" ? "Add a rental line" : "Rental line"}>
        {rental ? <RentalForm key={rental === "new" ? "new" : rental.id} line={rental === "new" ? null : rental} onDone={() => setRental(null)} /> : null}
      </Sheet>
    </>
  );
}

const CHANGE_OPTIONS: { value: CountChange; label: string }[] = [
  { value: "ADDED", label: "Added" },
  { value: "USED", label: "Used up" },
  { value: "BROKEN", label: "Broken" },
  { value: "LOST", label: "Lost" },
  { value: "RECOUNTED", label: "Recount" },
];

function historyLabel(entry: InventoryRow["history"][number]) {
  const label = CHANGE_LABEL[entry.kind];
  if (entry.kind === "RECOUNTED") return `Recounted: ${qty(entry.quantityAfter)}`;
  if (entry.kind === "EDITED" || entry.kind === "RETIRED" || entry.kind === "RESTORED") return label;
  return entry.quantity === null ? label : `${label} ${entry.quantity}`;
}

function ItemDetail({ item, events, canEdit, onEdit }: { item: InventoryRow; events: EventOption[]; canEdit: boolean; onEdit: () => void }) {
  const [kind, setKind] = React.useState<CountChange>("RECOUNTED");
  const [amount, setAmount] = React.useState("");
  const [eventId, setEventId] = React.useState("");
  const [note, setNote] = React.useState("");
  const save = useAction();
  const retire = useAction();

  const n = int(amount);
  // The same rule the server applies, shown before it is sent.
  const preview = n === null ? null : applyChange(item, { kind, quantity: n });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (n === null) return;
    void save.run(() => recordEquipmentChange({ itemId: item.id, kind, quantity: n, eventId: eventId || null, note: note.trim() || null }), {
      onSuccess: () => {
        setAmount("");
        setNote("");
      },
    });
  }

  return (
    <div className="px-4 pb-6">
      <ItemPhotos kind="equipment" itemId={item.id} itemName={item.name} photos={item.photos} canEdit={canEdit} />
      {canEdit && !item.retired ? (
        <form onSubmit={submit} className="mb-6">
          {/* A select, not a segmented control: five choices do not fit a phone's width. */}
          <div className="list-card overflow-hidden rounded-card bg-surface-2/40">
            <SelectRow label="What happened" value={kind} onChange={(value) => setKind(value as CountChange)} options={CHANGE_OPTIONS} />
            <NumberRow
              label={kind === "RECOUNTED" ? "How many there are" : "How many"}
              value={amount}
              onChange={setAmount}
              description={preview ? (preview.ok ? `Leaves ${qty(preview.state.quantity)} · ${CONDITION_LABEL[preview.state.condition]}` : preview.error) : undefined}
            />
            <SelectRow label="Event" value={eventId} onChange={setEventId} options={[{ value: "", label: "None" }, ...events.map((ev) => ({ value: ev.id, label: ev.name }))]} />
            <div className="px-4 py-3">
              <label htmlFor={`${item.id}-note`} className="text-body">
                Note
              </label>
              <input
                id={`${item.id}-note`}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={200}
                placeholder="Optional: what happened"
                className="mt-2 h-11 w-full rounded-md bg-surface-2 px-3 text-body placeholder:text-text-secondary"
              />
            </div>
          </div>
          {save.error ? <p className="mt-2 text-footnote text-danger">{save.error}</p> : null}
          <Button type="submit" size="lg" className="mt-3" loading={save.pending} disabled={!preview?.ok}>
            {n === null ? "Enter a number" : `Record: ${CHANGE_OPTIONS.find((o) => o.value === kind)!.label.toLowerCase()} ${n}`}
          </Button>
        </form>
      ) : null}

      <h3 className="section-header mb-2">History</h3>
      {item.history.length === 0 ? (
        <p className="text-subhead text-text-secondary">Nothing recorded. Recount it to start its history.</p>
      ) : (
        <ol className="list-card overflow-hidden rounded-card bg-surface-2/40">
          {item.history.map((entry) => (
            <li key={entry.id}>
              <ListRow
                label={historyLabel(entry)}
                detail={[houseTime(entry.recordedAt, "d MMM yyyy, h:mm a"), entry.recordedBy, entry.eventName, entry.note].filter(Boolean).join(" · ")}
                value={entry.kind === "EDITED" || entry.kind === "RETIRED" || entry.kind === "RESTORED" ? undefined : qty(entry.quantityAfter)}
              />
            </li>
          ))}
        </ol>
      )}

      {canEdit ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {!item.retired ? (
            <Button variant="ghost" onClick={onEdit}>
              Edit item
            </Button>
          ) : null}
          <Button variant="ghost" loading={retire.pending} onClick={() => retire.run(() => retireEquipmentItem({ id: item.id, retire: !item.retired, note: null }))}>
            {item.retired ? "Restore" : "Retire"}
          </Button>
        </div>
      ) : null}
      {retire.error ? <p className="mt-2 text-footnote text-danger">{retire.error}</p> : null}
    </div>
  );
}

const CONDITIONS: EquipmentCondition[] = ["GOOD", "WORN", "BROKEN", "LOST"];

function TextRow({ id, label, value, onChange, placeholder, list }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; list?: string }) {
  return (
    <div className="px-4 py-3">
      <label htmlFor={id} className="text-body">
        {label}
      </label>
      <input
        id={id}
        value={value}
        list={list}
        onChange={(e) => onChange(e.target.value)}
        maxLength={80}
        placeholder={placeholder}
        className="mt-2 h-11 w-full rounded-md bg-surface-2 px-3 text-body placeholder:text-text-secondary"
      />
    </div>
  );
}

function ItemForm({ item, themes, onDone }: { item: InventoryRow | null; themes: string[]; onDone: () => void }) {
  const [name, setName] = React.useState(item?.name ?? "");
  const [theme, setTheme] = React.useState(item?.theme ?? "General");
  const [location, setLocation] = React.useState(item?.location ?? "");
  const [condition, setCondition] = React.useState<EquipmentCondition>(item?.condition ?? "GOOD");
  const [quantity, setQuantity] = React.useState("");
  const save = useAction();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    void save.run(
      () => saveEquipmentItem({ id: item?.id ?? null, name: name.trim(), theme: theme.trim(), location: location.trim() || null, condition, quantity: item ? null : int(quantity) }),
      { onSuccess: onDone },
    );
  }

  return (
    <form onSubmit={submit} className="px-4 pb-6">
      <div className="list-card overflow-hidden rounded-card bg-surface-2/40">
        <TextRow id="equipment-name" label="Item" value={name} onChange={setName} placeholder="Curved stage, party lights" />
        <TextRow id="equipment-theme" label="Party theme" value={theme} onChange={setTheme} placeholder="General, or the theme it was bought for" list="equipment-themes" />
        <datalist id="equipment-themes">
          {[...new Set(["General", ...themes])].map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <TextRow id="equipment-location" label="Location in the house" value={location} onChange={setLocation} placeholder="Basement, attic, Storage room" />
        {item ? null : <NumberRow label="How many" value={quantity} onChange={setQuantity} description="Blank if not counted yet: unknown, never zero." />}
        <div className="px-4 py-3">
          <Segmented label="Condition" value={condition} onChange={setCondition} options={CONDITIONS.map((c) => ({ value: c, label: CONDITION_LABEL[c] }))} />
        </div>
      </div>
      <p className="mt-2 px-4 text-footnote text-text-secondary">
        {item ? "The count changes from the item's own sheet, so every figure has a reason in its history." : "Every change from here on is kept with who made it and when."}
      </p>
      {save.error ? <p className="mt-2 text-footnote text-danger">{save.error}</p> : null}
      <Button type="submit" size="lg" className="mt-3" loading={save.pending} disabled={!name.trim()}>
        {item ? "Save" : "Add item"}
      </Button>
    </form>
  );
}

function RentalForm({ line, onDone }: { line: RentalRow | null; onDone: () => void }) {
  const [name, setName] = React.useState(line?.name ?? "");
  const [one, setOne] = React.useState(line?.qtyOneFloor?.toString() ?? "");
  const [two, setTwo] = React.useState(line?.qtyTwoFloor?.toString() ?? "");
  const [inUse, setInUse] = React.useState(!line?.retired);
  const save = useAction();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    void save.run(() => saveRental({ id: line?.id ?? null, name: name.trim(), qtyOneFloor: int(one), qtyTwoFloor: int(two), retire: !inUse }), { onSuccess: onDone });
  }

  return (
    <form onSubmit={submit} className="px-4 pb-6">
      <div className="list-card overflow-hidden rounded-card bg-surface-2/40">
        <TextRow id="rental-name" label="Item" value={name} onChange={setName} placeholder="Subwoofer" />
        <NumberRow label="One-floor party" value={one} onChange={setOne} description="Blank if not needed." />
        <NumberRow label="Two-floor party" value={two} onChange={setTwo} description="Blank if not needed." />
        {line ? (
          <div className="flex min-h-11 items-center gap-3 px-4 py-3">
            <label htmlFor="rental-in-use" className="min-w-0 flex-1 text-body">
              On the list
            </label>
            <Switch id="rental-in-use" checked={inUse} onCheckedChange={setInUse} />
          </div>
        ) : null}
      </div>
      <p className="mt-2 px-4 text-footnote text-text-secondary">Lines are never deleted. Take one off the list and it is kept under Retired.</p>
      {save.error ? <p className="mt-2 text-footnote text-danger">{save.error}</p> : null}
      <Button type="submit" size="lg" className="mt-3" loading={save.pending} disabled={!name.trim()}>
        {line ? "Save" : "Add line"}
      </Button>
    </form>
  );
}

"use client";

import { format, parseISO } from "date-fns";
import { ArrowRight, TriangleAlert } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { StatBlock } from "@/components/app/event-charts";
import { ListSection } from "@/components/ui/list";
import { NumberRow } from "@/components/ui/number-row";
import { Segmented } from "@/components/ui/segmented";
import { StatusPill } from "@/components/ui/status";
import { Switch } from "@/components/ui/switch";
import {
  shippedOrder,
  BATCH_ABV,
  type BatchMix,
  bulkDecision,
  caseMinimum,
  ETHANOL_PER_BATCH_ML,
  storeChoice,
  type Alternative,
  alcoholNeededMl,
  mixerShortfall,
  type SpiritStock,
  stockPlan,
  BATCH_VOLUME_ML,
  batchesFor,
  batchRecipe,
  coverageText,
  DEFAULTS,
  DRINKS_PER_FULL_CUP,
  DRINKS_PER_HALF_CUP,
  bulkCase,
  grainPlan,
  handleRate,
  mixAbv,
  mixerBottles,
  money,
  onSite,
  planFor,
  type Plan,
  type BeverageFacts,
  type PriceOverrides,
  vodkaPlan,
  PRODUCTS,
  type ProductId,
  SERVING_ML,
  SERVINGS_PER_BATCH,
  SERVINGS_PER_GUEST_DEFAULT,
  SERVINGS_PER_GUEST_LAST_SEASON,
  servings,
  shippingFor,
  type SpiritChoice,
  spiritForTarget,
  rectifiedPlan,
  STANDARD_DRINK_ML,
  swap750,
} from "@/lib/beverage";
import { formatStock } from "@/lib/stock";
import { cn } from "@/lib/utils";

type Floors = "ONE" | "TWO";
type GuestDefault = {
  value: number;
  low: number | null;
  high: number | null;
  source: "FORECAST" | "HISTORY" | "MANUAL";
  label: string;
  reset: string;
};

const count = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (fraction: number, dp = 2) => `${(fraction * 100).toFixed(dp)}%`;
const litres = (ml: number, dp = 2) => `${(ml / 1000).toFixed(dp)} L`;
// A non-breaking space, so "401 mL" never splits across lines.
const NBSP = String.fromCharCode(160);
const mls = (ml: number) => `${Math.round(ml).toLocaleString("en-US")}${NBSP}mL`;
const num = (text: string) => {
  const value = Number(text);
  return Number.isFinite(value) ? value : 0;
};

/** "5 × 1.75 L + 1 × 750 mL" — the way it is said in the aisle. */
function bottles(plan: Plan) {
  return plan.lines.map((l) => `${l.units} × ${l.product.short}`).join(" + ");
}

const SPIRIT_LABEL: Record<SpiritChoice, string> = {
  grain: "Grain spirit",
  rectified: "Rectified spirit",
  vodka: "Vodka",
};

/* ── Inputs ──────────────────────────────────────────────────────────────── */

function TextButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center text-accent-text underline-offset-2 hover:underline"
    >
      {children}
    </button>
  );
}

function MixRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex min-h-11 items-baseline justify-between gap-3 px-4 py-2.5">
      <span className={cn("shrink-0 text-body", strong && "font-semibold")}>{label}</span>
      <span className={cn("data min-w-0 text-right text-subhead", strong ? "text-text" : "text-text-secondary")}>
        {value}
      </span>
    </div>
  );
}

/* ── A. What to buy ──────────────────────────────────────────────────────── */

/** The document's summary, at regular prices. Readable in five seconds. */
function WhatToBuy({ protect, facts }: { protect: boolean; facts: BeverageFacts }) {
  const regular: PriceOverrides = { facts };
  const caseOrder = bulkCase(regular, protect);
  const two = vodkaPlan(DEFAULTS.TWO.batches, regular);
  const one = vodkaPlan(DEFAULTS.ONE.batches, regular);
  const saving = two.cost - grainPlan(DEFAULTS.TWO.batches, regular, protect).cost;
  const swapEach = swap750(two, regular)?.each ?? 0;
  const rectifiedTwo = rectifiedPlan(DEFAULTS.TWO.batches, regular);
  const single = shippedOrder(1, shippingFor(1, regular).amount, regular, protect);
  const singleWorse = single.perAlcoholMl / handleRate(regular) - 1;

  const items: { when: string; what: React.ReactNode }[] = [
    {
      when: "Two or more weeks ahead",
      what: (
        <>
          Grain spirit case from Spirits Direct, <strong className="data text-text">{money(caseOrder.total)}</strong>{" "}
          delivered{protect ? ", shipping protection included" : ", without shipping protection"}. Saves about {`$${Math.round(saving)}`} per two-floor
          party. Order at least {caseMinimum(regular, protect)} bottles
          {protect ? " — an estimate, since protection is quoted only for 1 and 12 bottles" : ""}.
        </>
      ),
    },
    {
      when: "Otherwise",
      what: (
        <>
          City Liquor vodka. Two floors: {bottles(two)},{" "}
          <strong className="data text-text">{money(two.cost)}</strong>. One floor: {bottles(one)},{" "}
          <strong className="data text-text">{money(one.cost)}</strong>. No 750 mL on the shelf? 2 × 375 mL for each,{" "}
          {money(swapEach)} more.
        </>
      ),
    },
    {
      when: "Handles out of stock",
      what: (
        <>
          Rectified spirit 76 — flagship only, call ahead. Two floors: {rectifiedTwo.lines[0].units} bottles,{" "}
          {money(rectifiedTwo.cost)}.
        </>
      ),
    },
    {
      when: "Never",
      what: (
        <>
          Single bottles of Grain spirit. One delivered costs {Math.round(singleWorse * 100)}% more per mL than a City Liquor store
          handle.
        </>
      ),
    },
  ];

  return (
    <ListSection header="What to buy">
      {items.map((item) => (
        <div key={item.when} className="px-4 py-3">
          <p className="text-body font-semibold">{item.when}</p>
          <p className="mt-0.5 text-subhead text-text-secondary">{item.what}</p>
        </div>
      ))}
    </ListSection>
  );
}

/* ── B. Key numbers ──────────────────────────────────────────────────────── */

function KeyNumbers() {
  const items = [
    [pct(BATCH_ABV), "ABV"],
    [litres(BATCH_VOLUME_ML), "per batch"],
    [String(servings(1)), "servings per batch"],
    [DRINKS_PER_HALF_CUP.toFixed(2), "drinks per half cup"],
    [DRINKS_PER_FULL_CUP.toFixed(2), "per full cup"],
  ];
  return (
    <section aria-label="Key numbers" className="mb-8">
      <dl className="flex flex-wrap gap-x-6 gap-y-2 rounded-card bg-surface px-4 py-3">
        {items.map(([value, label]) => (
          <div key={label} className="flex items-baseline gap-1.5">
            <dt className="order-2 text-footnote text-text-secondary">{label}</dt>
            <dd className="data order-1 text-title-3">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/* ── C. Plan card ────────────────────────────────────────────────────────── */

function PlanCard({ plan, extra }: { plan: Plan; extra?: React.ReactNode }) {
  const short = plan.coverage < 1;
  return (
    <section className="rounded-card bg-surface px-4 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-body font-semibold">{plan.label}</h3>
        <span className="data text-title-3">{money(plan.cost)}</span>
      </div>
      <ul className="mt-2 space-y-0.5 text-subhead">
        {plan.lines.map((line) => (
          <li key={line.product.id}>
            <a
              href={line.product.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-baseline gap-2 underline-offset-2 hover:underline"
            >
              <span className="data">
                {line.units} × {line.product.short}
              </span>
              <span className="text-footnote text-text-secondary">{line.product.name.split(",")[0]}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-1 flex flex-wrap items-center gap-2 text-footnote text-text-secondary">
        <StatusPill tone={short ? "danger" : "neutral"}>
          {short ? <TriangleAlert className="size-3" aria-hidden /> : null}
          {coverageText(plan.coverage)} covered
        </StatusPill>
        {mls(plan.alcoholMl)} of alcohol
        {plan.overridden ? <StatusPill tone="warn">Sale price</StatusPill> : null}
      </p>
      <p className="mt-2 text-footnote text-text-secondary">{plan.note}</p>
      {extra}
    </section>
  );
}

/* ── The page ────────────────────────────────────────────────────────────── */

/**
 * A cheaper plan that needs a second store, offered beneath the recommendation
 * with its saving — never in its place.
 */
function CheaperLine({ alternative }: { alternative: Alternative }) {
  return (
    <span className="mt-1 block text-footnote text-text-secondary">
      {money(alternative.saving)} cheaper, needs {alternative.needs}:{" "}
      {alternative.plan.lines.map((l) => `${l.units} × ${l.product.name}`).join(" + ")}, {money(alternative.plan.cost)}.
    </span>
  );
}

/* ── The event's plan: stock first, then only the shortfall ──────────────── */

export type StockView = {
  /** False until the Stock tracker has items; then everything is bought. */
  tracked: boolean;
  spirits: SpiritStock;
  /** mL on hand. Only sealed 2 L bottles count against the need. */
  soda: number;
  punch: number;
};

const bottleShape = (id: ProductId) => ({ unit: "ML" as const, purchaseUnit: "bottle", unitSize: PRODUCTS[id].volumeMl });

/** "3 × vodka 1,583 mL + …" for one kind of batch. */
function mixParts(mix: BatchMix) {
  return mix.parts.map((p) => `${SPIRIT_LABEL[p.spirit]} ${mls(p.ml)}`).join(" + ");
}

/**
 * The T−2 read, built to be read in the store's aisle: what is in the house, what
 * the event needs, and only the shortfall to buy — the exact bottles, then
 * how every batch is mixed from what there will be.
 */
function EventPlan({
  eventName,
  batches,
  stock,
  prices,
}: {
  eventName: string;
  batches: number;
  stock: StockView;
  prices: PriceOverrides;
}) {
  const plan = stockPlan(batches, stock.spirits, prices);
  const mixers = mixerShortfall(batches, { soda: stock.soda, punch: stock.punch });
  const swap = plan.purchase ? swap750(plan.purchase, prices) : null;
  const spiritBottles = plan.purchase?.lines.reduce((sum, l) => sum + l.units, 0) ?? 0;
  const toBuy = spiritBottles + mixers.buy.soda + mixers.buy.punch;
  // Never overstate what stock covers: truncated, like coverage.
  const inStock = Math.floor((plan.stockEthanolMl / ETHANOL_PER_BATCH_ML) * 10) / 10;

  return (
    <section id="plan" className="scroll-mt-24">
      <h2 className="section-header mb-2 px-4">Plan · {eventName}</h2>
      <div className="mb-3 grid grid-cols-3 overflow-hidden rounded-card bg-surface">
        <StatBlock label="In stock" value={inStock.toFixed(1)} detail="batches of spirit" />
        <StatBlock label="Needed" value={String(batches)} detail="batches" />
        <StatBlock label="To buy" value={toBuy === 0 ? "None" : String(toBuy)} detail="bottles in all" tone="accent" />
      </div>

      <ListSection
        header="To buy"
        footer={
          plan.purchase ? (
            <>
              {plan.purchase.note}
              {swap ? ` No 750 mL on the shelf? ${swap.swaps * 2} × 375 mL instead, ${money(swap.extra)} more.` : ""}{" "}
              {plan.cheaper ? <CheaperLine alternative={plan.cheaper} /> : null}
              <a
                href="https://cityliquor.example/en/stores"
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center text-accent-text underline-offset-2 hover:underline"
              >
                Check a store&apos;s stock on store.com
              </a>
            </>
          ) : undefined
        }
      >
        {toBuy === 0 ? (
          <MixRow label="Nothing. Stock covers this event." value="" />
        ) : (
          <>
            {plan.purchase?.lines.map((line) => (
              <MixRow
                key={line.product.id}
                label={`${line.units} × ${line.product.name}`}
                value={money(line.units * line.price)}
              />
            ))}
            {mixers.buy.soda > 0 ? <MixRow label={`${mixers.buy.soda} × Soda, 2 L`} value="" /> : null}
            {mixers.buy.punch > 0 ? <MixRow label={`${mixers.buy.punch} × Fruit punch, 2 L`} value="" /> : null}
            {plan.purchase ? <MixRow label="Spirit" value={money(plan.purchase.cost)} strong /> : null}
          </>
        )}
      </ListSection>

      <ListSection
        header="From stock"
        footer={
          stock.tracked ? (
            "Opened bottles count by what is left in them. Mixers count sealed bottles only."
          ) : (
            <>
              Stock is not tracked yet, so everything is bought.{" "}
              <Link href="/stock" className="inline-flex min-h-11 items-center text-accent-text underline-offset-2 hover:underline">
                Start the tracker
              </Link>
            </>
          )
        }
      >
        {plan.drawn.length === 0 && mixers.have.soda + mixers.have.punch === 0 ? (
          <MixRow label="Nothing on hand" value="" />
        ) : (
          <>
            {plan.drawn.map((d) => (
              <MixRow key={d.product} label={PRODUCTS[d.product].name} value={formatStock(Math.round(d.ml), bottleShape(d.product))} />
            ))}
            {mixers.have.soda > 0 ? (
              <MixRow label="Soda, 2 L" value={`${Math.min(mixers.have.soda, mixers.need.soda)} of ${mixers.need.soda}`} />
            ) : null}
            {mixers.have.punch > 0 ? (
              <MixRow label="Fruit punch, 2 L" value={`${Math.min(mixers.have.punch, mixers.need.punch)} of ${mixers.need.punch}`} />
            ) : null}
          </>
        )}
      </ListSection>

      <ListSection
        header="How each batch is mixed"
        footer={`Every batch is ${litres(BATCH_VOLUME_ML, 0)} at ${pct(BATCH_ABV)}: the spirit, 4 L of soda, 4 L of punch, and the water shown.${
          plan.leftover.length > 0
            ? ` Left over after mixing: ${plan.leftover.map((l) => `${mls(l.ml)} of ${SPIRIT_LABEL[l.spirit]}`).join(", ")}, back to stock.`
            : ""
        }`}
      >
        {plan.mixes.map((mix, index) => (
          <div key={index} className="flex items-start gap-3 px-4 py-3">
            <span className="data w-8 shrink-0 text-body">{mix.count}×</span>
            <div className="min-w-0 flex-1">
              <p className="text-body">{mixParts(mix)}</p>
              <p className="mt-0.5 text-footnote text-text-secondary">
                Water {litres(mix.waterMl)}
                {mix.parts.length > 1 ? " · blended: the spirits meet in this batch" : ""}
              </p>
            </div>
          </div>
        ))}
      </ListSection>
    </section>
  );
}

export type NextEvent = { name: string; date: string; batches: number; source: string };

/**
 * The T−14 call. Spirits Direct takes about two weeks, so this is the last
 * point the case is still an option: stock against the next two events.
 */
function NextTwo({
  events,
  stock,
  prices,
  protect,
}: {
  events: NextEvent[];
  stock: StockView;
  prices: PriceOverrides;
  protect: boolean;
}) {
  const stockEthanol = (Object.entries(stock.spirits) as [ProductId, number][]).reduce(
    (sum, [id, ml]) => sum + ml * PRODUCTS[id].abv,
    0,
  );
  const decision = bulkDecision(
    events.map((e) => e.batches),
    stockEthanol,
    prices,
    protect,
  );

  return (
    <section id="bulk" className="scroll-mt-24">
      <ListSection
        header="The case · next two events"
        footer="Spirits Direct takes about two weeks and needs a credit card. After T−14, only City Liquor is left."
      >
        {events.length === 0 ? (
          <div className="px-4 py-3 text-subhead text-text-secondary">
            No upcoming events in the active term.{" "}
            <Link href="/events" className="inline-flex min-h-11 items-center text-accent-text underline-offset-2 hover:underline">
              Create the next events
            </Link>{" "}
            to check stock against them.
          </div>
        ) : (
          <>
            {events.map((event) => (
              <MixRow
                key={event.name + event.date}
                label={`${event.name} · ${format(parseISO(event.date), "EEE d MMM")}`}
                value={`${event.batches} batches`}
              />
            ))}
            <MixRow
              label="In stock"
              value={`${(Math.floor((stockEthanol / ETHANOL_PER_BATCH_ML) * 10) / 10).toFixed(1)} batches`}
            />
            <div className="px-4 py-3">
              <p className="text-body font-medium">
                {decision.verdict === "covered"
                  ? "Stock covers both. No order."
                  : decision.verdict === "store"
                    ? `${decision.bottles} bottles short — under the ${decision.minimum} a case order needs to beat City Liquor. Buy at T−2.`
                    : `Order the case. ${decision.bottles} bottles short across the two.`}
              </p>
              {decision.verdict === "case" ? (
                <p className="mt-1 text-footnote text-text-secondary">
                  {money(bulkCase(prices, protect).total)} delivered for 12 bottles{protect ? ", protected" : ""}. About ${Math.round(decision.saving)} less than
                  the same shortfall at City Liquor
                  {decision.rest ? `, with City Liquor covering what 12 bottles cannot` : ""}. Spare bottles carry to the events after.
                </p>
              ) : null}
            </div>
          </>
        )}
      </ListSection>
    </section>
  );
}

const OVERRIDABLE: ProductId[] = ["vodka-1750", "vodka-750", "vodka-375", "rectified-700", "grain-750"];

export function BeverageCalculator({
  eventName,
  eventFloors,
  guestDefaults,
  walkIns,
  stock,
  nextTwo,
  facts,
}: {
  facts: BeverageFacts;
  eventName: string | null;
  eventFloors: Floors | null;
  guestDefaults: Record<Floors, GuestDefault>;
  walkIns: { value: number; label: string };
  stock: StockView;
  nextTwo: NextEvent[];
}) {
  // Null means "the default", so a default that moves with the floors follows
  // them until the chair types over it.
  const [floorsChoice, setFloors] = React.useState<Floors>(eventFloors ?? "TWO");
  const floors = eventFloors ?? floorsChoice;
  const [guestsInput, setGuests] = React.useState<string | null>(null);
  const [walkInsInput, setWalkIns] = React.useState<string | null>(null);
  const [perGuestInput, setPerGuest] = React.useState<string | null>(null);
  const [kegsInput, setKegs] = React.useState<string | null>(null);
  const [overrides, setOverrides] = React.useState<Partial<Record<ProductId, string>>>({});
  const [spirit, setSpirit] = React.useState<SpiritChoice>("vodka");
  const [recipeBatchesInput, setRecipeBatches] = React.useState<string | null>(null);
  // On by default: the document accepts it. Off shows the figures without it.
  const [protect, setProtect] = React.useState(true);

  const guestDefault = guestDefaults[floors];
  const guests = guestsInput ?? String(guestDefault.value);
  const walkInsText = walkInsInput ?? String(walkIns.value);
  const perGuest = perGuestInput ?? String(SERVINGS_PER_GUEST_DEFAULT);
  const kegs = kegsInput ?? String(DEFAULTS[floors].kegs);

  // Sale prices: for this calculation only, never persisted.
  const prices: PriceOverrides = { facts };
  for (const id of OVERRIDABLE) {
    const text = overrides[id];
    if (text && num(text) > 0) prices[id] = num(text);
  }
  const onSale = OVERRIDABLE.some((id) => prices[id] !== undefined);

  const people = num(guests) + num(walkInsText);
  const batches = batchesFor(num(guests), num(walkInsText), num(perGuest));
  const grain = grainPlan(batches, prices, protect);
  const store = vodkaPlan(batches, prices);
  const rectified = rectifiedPlan(batches, prices);
  // Recommended is one ordinary store; anything cheaper is offered beneath.
  const { cheaper } = storeChoice(alcoholNeededMl(batches), prices);
  const swap = swap750(store, prices);
  const mixers = mixerBottles(batches);
  const recipe = batchRecipe(spirit);
  const site = onSite(batches, num(kegs));

  const recipeBatches = Math.max(1, Math.round(num(recipeBatchesInput ?? String(batches))));
  const recipePlan = planFor(spirit, recipeBatches, prices, protect);
  const recipeMixers = mixerBottles(recipeBatches);

  return (
    <>
      <p className="mb-6 flex flex-wrap items-center justify-between gap-x-3 text-subhead text-text-secondary">
        <span>What to buy and how to make it. The analysis is in Reference.</span>
        <Link
          href="/reference/beverage"
          className="inline-flex min-h-11 shrink-0 items-center gap-1 text-accent-text underline-offset-2 hover:underline"
        >
          Full analysis <ArrowRight className="size-4" aria-hidden />
        </Link>
      </p>

      <WhatToBuy protect={protect} facts={facts} />
      <KeyNumbers />

      {/* ── C. Calculator ── */}
      {/*
        Phone order: inputs, the batch count, the three plans, then mixers and
        on-site. Laptop: inputs beside the results, and the plans across the
        full width so they really sit side by side.
      */}
      <div className="lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-x-8">
        <div className="lg:row-span-2">
          <ListSection
            header={eventName ? `Size it · ${eventName}` : "Size it"}
            footer="Guests means everyone expected inside: approved guests plus expected walk-ins."
          >
            {eventFloors === null ? (
              <div className="px-4 py-3">
                <Segmented
                  label="Floors"
                  value={floorsChoice}
                  onChange={(next) => setFloors(next)}
                  options={[
                    { value: "ONE", label: "One floor" },
                    { value: "TWO", label: "Two floors" },
                  ]}
                />
              </div>
            ) : null}
            <NumberRow
              label="Approved guests"
              value={guests}
              onChange={setGuests}
              description={guestsInput === null ? guestDefault.label : "Edited ·"}
              action={
                guestsInput !== null ? (
                  <TextButton onClick={() => setGuests(null)}>{guestDefault.reset}</TextButton>
                ) : undefined
              }
            />
            <NumberRow label="Expected walk-ins" value={walkInsText} onChange={setWalkIns} description={walkIns.label} />
            <NumberRow
              label="Servings per guest"
              value={perGuest}
              onChange={setPerGuest}
              step={0.05}
              decimal
              description={`Default ${SERVINGS_PER_GUEST_DEFAULT}: a planning figure, about ${SERVINGS_PER_GUEST_LAST_SEASON} each over roughly 350 people. Nobody has counted the walk-ins yet.`}
            />
            <NumberRow
              label="Kegs"
              value={kegs}
              onChange={setKegs}
              description={`The Manual's lower bound for ${floors === "ONE" ? "one floor, of 2 to 3" : "two floors, of 3 to 4"}.`}
            />
            <div className="flex min-h-11 items-center gap-3 px-4 py-3">
              <label htmlFor="shipping-protection" className="min-w-0 flex-1">
                <span className="block text-body">Shipping protection</span>
                <span className="block text-footnote text-text-secondary">
                  On grain spirit orders. Insures the glass in transit: {money(facts.protection[12])} on 12 bottles, {money(facts.protection[1])} on one.
                </span>
              </label>
              <Switch id="shipping-protection" checked={protect} onCheckedChange={setProtect} />
            </div>
          </ListSection>

          <details className="mb-8 rounded-card bg-surface">
            <summary className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-3 text-body">
              Something on sale?
              <span className="ml-auto text-footnote text-text-secondary">
                {onSale ? "Sale prices in use" : "Regular prices"}
              </span>
            </summary>
            <div className="border-t border-hairline">
              <p className="px-4 pt-3 text-footnote text-text-secondary">
                For this calculation only — nothing is saved. Leave a field blank for the regular price.
              </p>
              {OVERRIDABLE.map((id) => (
                <NumberRow
                  key={id}
                  label={PRODUCTS[id].name}
                  value={overrides[id] ?? ""}
                  onChange={(v) => setOverrides((current) => ({ ...current, [id]: v }))}
                  step={0.01}
                  decimal
                  unit="$"
                  description={`Regular ${money(PRODUCTS[id].price)}`}
                />
              ))}
              {onSale ? (
                <p className="px-4 pb-3">
                  <TextButton onClick={() => setOverrides({})}>Back to regular prices</TextButton>
                </p>
              ) : null}
            </div>
          </details>
        </div>

        <div>
          <ListSection header="What that comes to">
            <div aria-live="polite">
              <StatBlock
                label="Batches"
                value={String(batches)}
                detail={`${count(people)} people × ${num(perGuest)} servings ÷ ${SERVINGS_PER_BATCH.toFixed(2)}, rounded up`}
                tone="accent"
                large
              />
            </div>
            <div className="grid grid-cols-2 border-t border-hairline">
              <StatBlock label="Servings" value={count(servings(batches))} detail="half cups of punch" />
              <StatBlock label="Standard drinks" value={count(site.punchDrinks)} detail="from the punch" />
            </div>
          </ListSection>
        </div>

        <div className="lg:order-last lg:col-span-2">
          {onSale ? (
            <p className="mb-3 flex items-center gap-2 rounded-card bg-warn/10 px-4 py-2.5 text-footnote text-text">
              <TriangleAlert className="size-4 shrink-0 text-warn" aria-hidden />
              Sale prices in use for this calculation only.
            </p>
          ) : null}

          <h2 className="section-header mb-2 px-4">Spirit, three ways</h2>
          <div className="mb-8 grid gap-3 lg:grid-cols-3">
            <PlanCard
              plan={grain}
              extra={<p className="mt-1 text-footnote text-text-secondary">Order two weeks ahead; minimum 9 bottles.</p>}
            />
            <PlanCard
              plan={store}
              extra={
                <>
                  {swap ? (
                    <p className="mt-1 text-footnote text-text-secondary">
                      No 750 mL on the shelf? {swap.swaps * 2} × 375 mL instead: {money(swap.cost)}, {money(swap.extra)} more.
                    </p>
                  ) : null}
                  {cheaper ? <CheaperLine alternative={cheaper} /> : null}
                </>
              }
            />
            <PlanCard plan={rectified} />
          </div>
        </div>

        <div>
          <ListSection
            header="Mixers"
            footer={`Water is for ${SPIRIT_LABEL[spirit]}, the spirit chosen in the recipe below. Buy within 48 hours so the Soda keeps its fizz.`}
          >
            <MixRow label="Soda" value={`${mixers.soda} × 2 L`} />
            <MixRow label="Fruit punch" value={`${mixers.punch} × 2 L`} />
            <MixRow label="Water" value={litres(recipe.waterMl * batches, 1)} />
          </ListSection>

          <ListSection
            header="On site"
            footer="Kegs included. They carry most of the alcohol in the house; the punch is the smaller decision."
          >
            <MixRow label="Standard drinks" value={count(site.totalDrinks)} />
            <MixRow label="Per person" value={people > 0 ? (site.totalDrinks / people).toFixed(1) : "—"} />
          </ListSection>
        </div>
      </div>

      {/* ── The event's plan, and the case ── */}
      <div className="lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-x-8">
        {eventName ? (
          <EventPlan eventName={eventName} batches={batches} stock={stock} prices={prices} />
        ) : (
          <ListSection header="Plan">
            <p className="px-4 py-3 text-subhead text-text-secondary">
              Select an event to plan it against stock: what is on hand, and only the shortfall to buy.
            </p>
          </ListSection>
        )}
        <NextTwo events={nextTwo} stock={stock} prices={prices} protect={protect} />
      </div>

      {/* ── D. Recipe ── */}
      <div className="lg:grid lg:grid-cols-2 lg:gap-x-8">
        <ListSection
          header="Punch · one batch"
          footer="Pour cups half full: a half cup is about one standard drink, a full cup two, and nobody can taste the difference. One named brother mixes every batch; nobody tops it up during the event."
        >
          <div className="px-4 py-3">
            <Segmented
              label="Spirit"
              value={spirit}
              onChange={setSpirit}
              options={[
                { value: "grain", label: "Grain spirit" },
                { value: "rectified", label: "Rectified spirit" },
                { value: "vodka", label: "Vodka" },
              ]}
            />
          </div>
          <MixRow label={SPIRIT_LABEL[spirit]} value={mls(recipe.spiritMl)} />
          <MixRow label="Soda" value="4 L · 2 × 2 L" />
          <MixRow label="Fruit punch" value="4 L · 2 × 2 L" />
          <MixRow label="Water" value={litres(recipe.waterMl)} />
          <MixRow label="Makes" value={`${litres(BATCH_VOLUME_ML)} at ${pct(recipe.abv)}`} strong />
          <div className="px-4 py-3">
            <p className="section-header mb-1.5">Mixing order</p>
            <ol className="list-decimal space-y-0.5 pl-5 text-subhead text-text-secondary">
              <li>Fruit punch first.</li>
              <li>Then the spirit, and stir thoroughly — an unstirred cooler is strongest in the first cups.</li>
              <li>Pour the Soda slowly, to keep the carbonation.</li>
              <li>Ice and frozen fruit just before doors.</li>
            </ol>
          </div>
        </ListSection>

        <ListSection header="Scaled to the event" footer="Bottles to buy, not litres.">
          <NumberRow
            label="Batches"
            value={String(recipeBatches)}
            onChange={setRecipeBatches}
            description={recipeBatchesInput === null ? "Following the calculator." : "Edited ·"}
            action={
              recipeBatchesInput !== null ? (
                <TextButton onClick={() => setRecipeBatches(null)}>Match the calculator</TextButton>
              ) : undefined
            }
          />
          <MixRow label={SPIRIT_LABEL[spirit]} value={`${bottles(recipePlan)} · ${money(recipePlan.cost)}`} />
          <MixRow label="Soda" value={`${recipeMixers.soda} × 2 L`} />
          <MixRow label="Fruit punch" value={`${recipeMixers.punch} × 2 L`} />
          <MixRow label="Water" value={litres(recipe.waterMl * recipeBatches, 1)} />
        </ListSection>
      </div>

      {/* ── E. ABV calculator ── */}
      <AbvCalculator />
    </>
  );
}

/* ── E. ABV calculator ───────────────────────────────────────────────────── */

function AbvCalculator() {
  const [mode, setMode] = React.useState<"forward" | "reverse">("forward");
  const [spiritAbv, setSpiritAbv] = React.useState("95");
  const [spiritMl, setSpiritMl] = React.useState("750");
  const [otherMl, setOtherMl] = React.useState("10000");
  const [target, setTarget] = React.useState((BATCH_ABV * 100).toFixed(2));
  const [totalL, setTotalL] = React.useState(String(BATCH_VOLUME_ML / 1000));

  const forward = mixAbv(num(spiritAbv) / 100, num(spiritMl), num(otherMl));
  const reverse = spiritForTarget(num(target) / 100, num(totalL) * 1000, num(spiritAbv) / 100);

  const verdict = (abv: number) => {
    const halfCup = (SERVING_ML * abv) / STANDARD_DRINK_ML;
    if (Math.abs(abv - BATCH_ABV) < 0.00005) return { strong: false, text: `Matches the house batch, ${pct(BATCH_ABV)}.` };
    if (abv > BATCH_ABV) {
      return {
        strong: true,
        text: `Stronger than the house ${pct(BATCH_ABV)}. A half cup is now ${halfCup.toFixed(2)} standard drinks.`,
      };
    }
    return { strong: false, text: `Weaker than the house ${pct(BATCH_ABV)}. A half cup is ${halfCup.toFixed(2)} standard drinks.` };
  };

  const says = verdict(mode === "forward" ? forward.abv : num(target) / 100);

  return (
    <ListSection
      header="ABV calculator"
      footer={`Checks any mix against the house ${pct(BATCH_ABV)}.`}
      className="lg:max-w-2xl"
    >
      <div className="px-4 py-3">
        <Segmented
          label="Direction"
          value={mode}
          onChange={setMode}
          options={[
            { value: "forward", label: "Mix → ABV" },
            { value: "reverse", label: "ABV → spirit" },
          ]}
        />
      </div>
      <NumberRow label="Spirit ABV" value={spiritAbv} onChange={setSpiritAbv} unit="%" decimal step={0.5} />
      {mode === "forward" ? (
        <>
          <NumberRow label="Spirit" value={spiritMl} onChange={setSpiritMl} unit="mL" step={25} />
          <NumberRow label="Everything else" value={otherMl} onChange={setOtherMl} unit="mL" step={250} />
          <div aria-live="polite">
            <MixRow label="Finished ABV" value={pct(forward.abv)} strong />
            <MixRow label="Alcohol" value={mls(forward.alcoholMl)} />
            <MixRow label="Per half cup" value={`${forward.drinksPerHalfCup.toFixed(2)} drinks`} />
            <MixRow label="Per full cup" value={`${forward.drinksPerFullCup.toFixed(2)} drinks`} />
            <MixRow label="Servings" value={count(forward.servings)} />
            <Verdict strong={says.strong} text={says.text} />
          </div>
        </>
      ) : (
        <>
          <NumberRow label="Target ABV" value={target} onChange={setTarget} unit="%" decimal step={0.1} />
          <NumberRow label="Total volume" value={totalL} onChange={setTotalL} unit="L" decimal step={0.25} />
          <div aria-live="polite">
            {reverse.impossible ? (
              <Verdict strong text="That spirit cannot reach that strength in that volume." />
            ) : (
              <>
                <MixRow label="Spirit needed" value={mls(reverse.spiritMl)} strong />
                <MixRow label="Everything else" value={mls(reverse.otherMl)} />
                <Verdict strong={says.strong} text={says.text} />
              </>
            )}
          </div>
        </>
      )}
    </ListSection>
  );
}

function Verdict({ strong, text }: { strong: boolean; text: string }) {
  return (
    <p className="flex items-start gap-2 px-4 py-3 text-subhead text-text">
      {strong ? <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden /> : null}
      <span>{text}</span>
    </p>
  );
}

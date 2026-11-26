import { ComparisonBars, StatBlock } from "@/components/app/event-charts";
import { ListSection } from "@/components/ui/list";
import { loadPastArrivals, loadPosts } from "@/lib/arrival-data";
import { clock, conversion, hourLabel, recommendation, timing, type InsightEvent } from "@/lib/insights";
import { MIN_EVENTS_WITH_POSTS, postEffects } from "@/lib/posts";

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Math.round(v * 100)}%`);

/** "A", "A and B", "A, B and C". */
const names = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);

/**
 * What the arrival history supports now, computed, each with the events it
 * covers — and what it cannot say yet, with how that changes.
 */
export async function InsightsSection() {
  const [past, posts] = await Promise.all([loadPastArrivals(), loadPosts()]);
  if (past.length === 0) return null;
  const events: InsightEvent[] = past.map((entry) => ({ id: entry.id, name: entry.name, date: entry.date, approvalReliable: entry.approvalReliable, rows: entry.rows }));
  const t = timing(events);
  const c = clock(events);
  const v = conversion(events);
  const advice = recommendation(t, c);
  // A post counts once its event has happened: before then there is no final curve to measure against.
  const pastIds = new Set(past.map((entry) => entry.id));
  const upcomingPosts = posts.filter((post) => !pastIds.has(post.eventId)).length;
  const effect = postEffects(
    posts.filter((post) => pastIds.has(post.eventId)).map((post) => ({ eventId: post.eventId, channel: post.channel, postedAt: post.postedAt })),
    past.map((entry) => ({ id: entry.id, date: entry.date, submissions: entry.rows.filter((row) => row.submittedAt).map((row) => ({ at: row.submittedAt!, n: row.guys + row.girls })) })),
  );
  const peakHour = c ? Math.max(...c.byHour) : 0;

  return (
    <>
      {advice ? (
        <ListSection header="When to promote" footer="One recommendation, from the history below. It is inferred from when guests submitted, not measured from post performance.">
          <p className="px-4 py-3 text-body">{advice}</p>
        </ListSection>
      ) : null}

      {t ? (
        <ListSection header="Timing" footer={`The median of ${t.n} ${t.n === 1 ? "event" : "events"}: ${names(t.events)}. Share of each event's final invites.`}>
          <div className="grid grid-cols-2 gap-px bg-hairline lg:grid-cols-4">
            <div className="bg-surface"><StatBlock label="By T−7" value={pct(t.byT7)} /></div>
            <div className="bg-surface"><StatBlock label="By T−3" value={pct(t.byT3)} /></div>
            <div className="bg-surface"><StatBlock label="By T−1" value={pct(t.byT1)} /></div>
            <div className="bg-surface"><StatBlock label="Final 48 hours" value={pct(t.final48)} tone="accent" /></div>
          </div>
          <div className="border-t border-hairline px-4 py-3 text-subhead">
            The busiest day is <span className="data">T−{t.peakDay.daysBefore}</span>, with {pct(t.peakDay.share)} of the final total.{" "}
            {t.steepFrom !== null
              ? <>The curve starts rising steeply at <span className="data">T−{t.steepFrom}</span>, the first day to bring a tenth of the total.</>
              : "No single day brings a tenth of the total."}
          </div>
        </ListSection>
      ) : null}

      {c ? (
        <ListSection header="Hour and weekday" footer={`${c.submissions.toLocaleString()} submissions across ${c.n} ${c.n === 1 ? "event" : "events"}: ${names(c.events)}. House time.`}>
          <figure className="px-4 py-3">
            <figcaption className="section-header mb-1">Submissions by hour</figcaption>
            <p className="mb-2 text-subhead">
              The peak window is {hourLabel(c.peakWindow.from)} to {hourLabel(c.peakWindow.to)}, with {pct(c.peakWindow.share)} of submissions.
            </p>
            <div className="flex h-16 items-end gap-0.5" role="img" aria-label={`Submissions by hour of day, peaking between ${hourLabel(c.peakWindow.from)} and ${hourLabel(c.peakWindow.to)}.`}>
              {c.byHour.map((share, hour) => {
                const inPeak = (hour - c.peakWindow.from + 24) % 24 < 4;
                return (
                  <div
                    key={hour}
                    title={`${hourLabel(hour)}: ${pct(share)}`}
                    className={inPeak ? "flex-1 rounded-t-sm bg-[var(--accent-text)]" : "flex-1 rounded-t-sm bg-text-tertiary"}
                    style={{ height: `${peakHour ? Math.max(2, (share / peakHour) * 100) : 0}%` }}
                  />
                );
              })}
            </div>
            <div className="data mt-1 flex justify-between text-caption text-text-tertiary" aria-hidden>
              <span>12 AM</span>
              <span>6 AM</span>
              <span>Noon</span>
              <span>6 PM</span>
              <span>11 PM</span>
            </div>
            <details className="mt-2">
              <summary className="flex min-h-11 cursor-pointer items-center text-footnote text-text-secondary hover:text-text">Table view</summary>
              <table className="w-full text-footnote">
                <tbody className="data tabular-nums">
                  {c.byHour.map((share, hour) => (
                    <tr key={hour} className="border-t border-hairline">
                      <td className="py-1">{hourLabel(hour)}</td>
                      <td className="py-1 text-right">{pct(share)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </figure>
          <ComparisonBars
            className="border-t border-hairline"
            title="Submissions by weekday"
            format={(value) => pct(value)}
            rows={c.byWeekday.map((day) => ({ label: day.day, value: day.share, current: true }))}
          />
        </ListSection>
      ) : null}

      {v ? (
        <ListSection
          header="Approval by when they submitted"
          footer={`Approved of submitted headcount, across ${v.n} ${v.n === 1 ? "event" : "events"} with reliable approval data: ${names(v.events)}.`}
        >
          {v.finding ? <p className="px-4 pt-3 text-subhead">{v.finding}</p> : null}
          <ComparisonBars
            title="Approval rate"
            format={(value) => pct(value)}
            rows={v.buckets.filter((bucket) => bucket.rate !== null).map((bucket) => ({ label: bucket.label, sublabel: `${bucket.submitted.toLocaleString()} submitted`, value: bucket.rate!, current: true }))}
          />
        </ListSection>
      ) : null}

      <ListSection
        header="What it can't say yet"
        footer="The data shows when guests submitted, not what made them submit. Log each post from the event page or the timeline."
      >
        {effect.ready ? (
          effect.channels.map((channel) => (
            <p key={channel.channel} className="px-4 py-2 text-subhead">
              {channel.sentence}
            </p>
          ))
        ) : (
          <p className="px-4 py-3 text-subhead text-text-secondary">
            Which posts move invites needs posts logged on at least {MIN_EVENTS_WITH_POSTS} events.{" "}
            {effect.eventsWithPosts === 0
              ? "None logged yet."
              : `${effect.posts} ${effect.posts === 1 ? "post" : "posts"} logged on ${effect.eventsWithPosts} event so far.`}
            {upcomingPosts ? ` ${upcomingPosts} more on events still to come count once they have happened.` : ""}
          </p>
        )}
      </ListSection>
    </>
  );
}

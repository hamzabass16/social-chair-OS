import { median } from "@/lib/arrival";
import { resolveDueAt } from "@/lib/timeline";

/*
 * The post log, pure. Submission times say when guests submitted, not what
 * made them; logging each post is how the app learns which posts move invites.
 * `npm run check:insights` covers it.
 */

export const CHANNELS = {
  INSTAGRAM_POST: { label: "Instagram post", plural: "Instagram posts" },
  INSTAGRAM_STORY: { label: "Instagram story", plural: "Stories" },
  INSTAGRAM_REEL: { label: "Reel", plural: "Reels" },
  DM_PUSH: { label: "DM push", plural: "DM pushes" },
  POSTER: { label: "Poster", plural: "Posters" },
} as const;
export type Channel = keyof typeof CHANNELS;

/** Before this many events have logged posts, there is nothing to compare. */
export const MIN_EVENTS_WITH_POSTS = 2;
const WINDOW_MS = 24 * 3600 * 1000;

/** Noon on the event's day, house time: the fixed point every offset is measured from. */
const anchorOf = (date: string) => resolveDueAt(date, 0, "12:00")!.getTime();

/** T−n, fractional, for a chart marker. */
export function daysBeforeOf(date: string, at: Date) {
  return Math.max(0, (anchorOf(date) - at.getTime()) / (24 * 3600 * 1000));
}

export type PostEvent = { id: string; date: string; submissions: { at: Date; n: number }[] };
export type LoggedPost = { eventId: string; channel: Channel; postedAt: Date };

export type PostEffect =
  | { ready: false; eventsWithPosts: number; posts: number }
  | {
      ready: true;
      eventsWithPosts: number;
      channels: { channel: Channel; posts: number; lift: number; sentence: string }[];
    };

/**
 * Invites in the 24 hours after each post, against the median of the same 24
 * hours — the same distance from doors — in every other event with guest data.
 * The difference is the post's lift; a channel's lift is the mean over its posts.
 */
export function postEffects(posts: LoggedPost[], events: PostEvent[]): PostEffect {
  const withPosts = new Set(posts.map((post) => post.eventId));
  if (withPosts.size < MIN_EVENTS_WITH_POSTS) return { ready: false, eventsWithPosts: withPosts.size, posts: posts.length };

  const inWindow = (event: PostEvent, offset: number) => {
    const start = anchorOf(event.date) - offset;
    return event.submissions.filter((s) => s.at.getTime() >= start && s.at.getTime() < start + WINDOW_MS).reduce((sum, s) => sum + s.n, 0);
  };
  const byId = new Map(events.map((event) => [event.id, event]));
  const lifts = new Map<Channel, number[]>();
  for (const post of posts) {
    const own = byId.get(post.eventId);
    if (!own) continue;
    const offset = anchorOf(own.date) - post.postedAt.getTime();
    const others = events.filter((event) => event.id !== own.id && event.submissions.length > 0).map((event) => inWindow(event, offset));
    const baseline = median(others);
    if (baseline === null) continue;
    lifts.set(post.channel, [...(lifts.get(post.channel) ?? []), inWindow(own, offset) - baseline]);
  }
  const channels = [...lifts].map(([channel, values]) => {
    const lift = values.reduce((a, b) => a + b, 0) / values.length;
    const signed = `${lift >= 0 ? "+" : "−"}${Math.abs(Math.round(lift))}`;
    return {
      channel,
      posts: values.length,
      lift,
      sentence: `${CHANNELS[channel].plural}: ${signed} invites in the next 24 hours on average, across ${values.length} ${values.length === 1 ? "post" : "posts"}.`,
    };
  });
  return { ready: true, eventsWithPosts: withPosts.size, channels: channels.sort((a, b) => b.lift - a.lift) };
}

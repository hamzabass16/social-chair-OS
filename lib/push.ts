import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import webpush from "web-push";

import { db } from "@/lib/db";
import { pushSubscriptions, users } from "@/lib/db/schema";

/*
 * Web Push, ADMIN only, opt-in per device.
 *
 * The VAPID keys identify this app to every browser's push service. A
 * subscription is bound to the public key it was made with: a new chair's
 * deployment makes its own pair, each device turns notifications on again,
 * and the old registrations are removed when their push service refuses them.
 */

export type PushPayload = {
  /** Lock-screen text: titles and counts only, never guest data. */
  title: string;
  body: string;
  /** Where a tap lands. */
  url: string;
};

export function vapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY ?? null;
}

function configure() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return false;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

type Row = typeof pushSubscriptions.$inferSelect;

/**
 * Send to each row. A 404 or 410 means the push service has dropped the
 * endpoint for good — uninstalled, permission revoked — so the row goes. A 401
 * or 403 means the service refuses this deployment's VAPID keys for it: the
 * subscription was made under another key pair (a new chair's deployment makes
 * its own), so it can never work again and goes too; the device turns
 * notifications on again. Anything else is kept and counted: a push service
 * having a bad minute is not a reason to forget a device.
 */
async function deliver(rows: Row[], payload: PushPayload) {
  if (!configure()) return { devices: rows.length, sent: 0, removed: 0, failed: rows.length, configured: false };
  let failed = 0;
  const gone: string[] = [];
  const delivered: string[] = [];
  await Promise.all(
    rows.map(async (row) => {
      try {
        await webpush.sendNotification(
          { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
          JSON.stringify(payload),
          { TTL: 60 * 60 * 12, urgency: "normal" },
        );
        delivered.push(row.id);
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410 || status === 401 || status === 403) {
          gone.push(row.id);
          if (status === 401 || status === 403) console.error(`Push to ${row.device} refused (${status}): made under other VAPID keys; removed`);
        }
        else {
          failed++;
          // Wrong or rotated VAPID keys fail every device, every day: say so.
          const body = (error as { body?: string }).body;
          console.error(`Push to ${row.device} failed`, status ?? error, body?.slice(0, 300) ?? "");
        }
      }
    }),
  );
  if (gone.length > 0) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, gone));
  // Only the devices that took it: a failed one never reads as "last sent today".
  if (delivered.length > 0) {
    await db.update(pushSubscriptions).set({ lastSentAt: new Date() }).where(inArray(pushSubscriptions.id, delivered));
  }
  return { devices: rows.length, sent: delivered.length, removed: gone.length, failed, configured: true };
}

/** Every device of every active ADMIN. */
export async function sendToAdmins(payload: PushPayload) {
  const rows = await db
    .select({ subscription: pushSubscriptions })
    .from(pushSubscriptions)
    .innerJoin(users, eq(users.id, pushSubscriptions.userId))
    .where(and(eq(users.role, "ADMIN"), eq(users.active, true)));
  return deliver(
    rows.map((row) => row.subscription),
    payload,
  );
}

/** One device of one user — the Settings test button. */
export async function sendToDevice(userId: string, endpoint: string, payload: PushPayload) {
  const rows = await db.query.pushSubscriptions.findMany({
    where: and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)),
  });
  return deliver(rows, payload);
}

/** "iPhone · Safari" — enough to tell two devices apart in the list. */
export function describeDevice(userAgent: string) {
  const device = /iPhone/.test(userAgent)
    ? "iPhone"
    : /iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && /Mobile\//.test(userAgent))
      ? "iPad"
      : /Android/.test(userAgent)
        ? "Android"
        : /Macintosh/.test(userAgent)
          ? "Mac"
          : /Windows/.test(userAgent)
            ? "Windows"
            : /Linux/.test(userAgent)
              ? "Linux"
              : "Device";
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /Firefox\//.test(userAgent)
      ? "Firefox"
      : /Chrome\//.test(userAgent) || /CriOS\//.test(userAgent)
        ? "Chrome"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : null;
  return browser ? `${device} · ${browser}` : device;
}

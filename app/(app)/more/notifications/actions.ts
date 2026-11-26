"use server";

import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";

import { db } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";
import { describeDevice, sendToDevice } from "@/lib/push";
import { requireAdmin } from "@/lib/session";

export type NotificationResult = { ok: true } | { ok: false; error: string };

// What PushSubscription.toJSON() gives: an https endpoint and two base64url keys.
const endpoint = z.string().url().startsWith("https://").max(1000);
const key = z.string().regex(/^[A-Za-z0-9_-]+={0,2}$/).max(200);
const subscription = z.object({ endpoint, keys: z.object({ p256dh: key, auth: key }) });

async function operator() {
  const admin = await requireAdmin();
  // The local smoke shim has no user row to hang a device on.
  return admin.id === "preview" ? null : admin;
}

/**
 * Keyed on the endpoint: the same browser subscribing again replaces its row,
 * and a device handed to another operator becomes theirs.
 */
export async function saveSubscription(input: z.input<typeof subscription>): Promise<NotificationResult> {
  const admin = await operator();
  if (!admin) return { ok: false, error: "Sign in with Google to turn notifications on." };
  const parsed = subscription.safeParse(input);
  if (!parsed.success) return { ok: false, error: "The browser returned a subscription this app cannot use." };

  const device = describeDevice((await headers()).get("user-agent") ?? "");
  const values = {
    userId: admin.id,
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh,
    auth: parsed.data.keys.auth,
    device,
  };
  await db
    .insert(pushSubscriptions)
    .values(values)
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { ...values, createdAt: new Date() } });
  return { ok: true };
}

/** Only ever the caller's own device. */
export async function removeSubscription(input: string): Promise<NotificationResult> {
  const admin = await operator();
  if (!admin) return { ok: true };
  const parsed = endpoint.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That device is not recognised." };
  await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, admin.id), eq(pushSubscriptions.endpoint, parsed.data)));
  return { ok: true };
}

export async function sendTest(input: string): Promise<NotificationResult> {
  const admin = await operator();
  if (!admin) return { ok: false, error: "Sign in with Google to turn notifications on." };
  const parsed = endpoint.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That device is not recognised." };

  const outcome = await sendToDevice(admin.id, parsed.data, {
    title: "Social OS",
    body: "Notifications are on for this device. The digest comes each morning when there is something to do.",
    url: "/more/notifications",
  });
  if (!outcome.configured) return { ok: false, error: "The VAPID keys are not set on this deployment. See .env.example." };
  if (outcome.devices === 0) return { ok: false, error: "This device is not registered. Turn notifications off and on again." };
  if (outcome.removed > 0) return { ok: false, error: "The push service has dropped this device. Turn notifications on again." };
  if (outcome.sent === 0) return { ok: false, error: "The push service did not accept it. Try again in a minute." };
  return { ok: true };
}

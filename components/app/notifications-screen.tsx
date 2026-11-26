"use client";

import { BellOff, BellRing, Share, Smartphone } from "lucide-react";
import * as React from "react";

import { removeSubscription, saveSubscription, sendTest } from "@/app/(app)/more/notifications/actions";
import { Button } from "@/components/ui/button";
import { ListRow, ListSection } from "@/components/ui/list";
import { useAction } from "@/lib/use-action";

type Device = { endpoint: string; device: string; added: string; lastSent: string | null };

/**
 * What this device can do, found out in the browser — the server cannot know.
 *
 * iPhone is the case that matters: Web Push there needs iOS 16.4 or later AND
 * the app opened from the Home Screen. In a Safari tab `PushManager` simply
 * does not exist, so "unsupported" on an iPhone almost always means "add it to
 * the Home Screen first", and saying so is the whole fix.
 */
type Standing =
  | { kind: "checking" }
  | { kind: "ios-tab" }
  | { kind: "unsupported"; ios: boolean }
  | { kind: "blocked"; ios: boolean }
  | { kind: "off" }
  | { kind: "on"; endpoint: string };

function isIos() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

async function readStanding(): Promise<Standing> {
  const ios = isIos();
  const capable = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!capable) return ios && !isStandalone() ? { kind: "ios-tab" } : { kind: "unsupported", ios };
  if (Notification.permission === "denied") return { kind: "blocked", ios };
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager.getSubscription();
  return subscription ? { kind: "on", endpoint: subscription.endpoint } : { kind: "off" };
}

/** The VAPID public key, from base64url to the bytes `subscribe` wants. */
function keyBytes(base64url: string) {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

export function NotificationsScreen({ publicKey, devices }: { publicKey: string | null; devices: Device[] }) {
  const [standing, setStanding] = React.useState<Standing>({ kind: "checking" });
  const [local, setLocal] = React.useState<string | null>(null);
  const [tested, setTested] = React.useState(false);
  const toggle = useAction();
  const test = useAction();
  const remove = useAction();

  React.useEffect(() => {
    readStanding().then(setStanding, (error) => {
      console.error("Reading notification support failed", error);
      setStanding({ kind: "unsupported", ios: isIos() });
    });
  }, []);

  async function enable() {
    setLocal(null);
    try {
      // Asked first, straight from the tap: iOS refuses a permission prompt that
      // is not the direct result of a user gesture.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStanding(permission === "denied" ? { kind: "blocked", ios: isIos() } : { kind: "off" });
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey!) }));
      const json = subscription.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const result = await toggle.run(() => saveSubscription(json));
      if (result?.ok) setStanding({ kind: "on", endpoint: subscription.endpoint });
      else await subscription.unsubscribe();
    } catch (error) {
      console.error("Push subscription failed", error);
      setLocal("This browser would not subscribe. Try again; if it keeps failing, this browser cannot receive them.");
    }
  }

  /*
   * The server first: if it cannot forget the device, the browser keeps its
   * subscription and the screen still says On, which is the truth. Only then
   * does the browser let go.
   */
  async function disable(endpoint: string) {
    setLocal(null);
    const result = await toggle.run(() => removeSubscription(endpoint));
    if (!result?.ok) return;
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      await (await registration?.pushManager.getSubscription())?.unsubscribe();
    } catch (error) {
      // The server has forgotten it, so no digest is sent to it either way.
      console.error("Browser unsubscribe failed", error);
    }
    setStanding({ kind: "off" });
    setTested(false);
  }

  const error = local ?? toggle.error ?? test.error;
  const here = standing.kind === "on" ? standing.endpoint : null;
  const others = devices.filter((device) => device.endpoint !== here);

  return (
    <>
      <ListSection
        header="This device"
        footer="A digest each morning, only when there is something to do: overdue tasks, today's tasks, the run sheet on the night, results to import. Titles and counts only — never guest data on a lock screen."
      >
        <div className="px-4 py-4">
          {publicKey === null ? (
            <p className="text-subhead">
              Notifications are not configured on this deployment. Set <code className="data">VAPID_PUBLIC_KEY</code>,{" "}
              <code className="data">VAPID_PRIVATE_KEY</code> and <code className="data">VAPID_SUBJECT</code> — see{" "}
              <code className="data">.env.example</code>.
            </p>
          ) : standing.kind === "checking" ? (
            <p className="text-subhead text-text-secondary">Checking this device…</p>
          ) : standing.kind === "ios-tab" ? (
            <div className="flex items-start gap-3">
              <Share className="mt-0.5 size-5 shrink-0 text-accent-text" aria-hidden />
              <div className="text-subhead">
                <p className="font-medium">Add Social OS to the Home Screen first.</p>
                <p className="mt-1 text-text-secondary">
                  iPhone only sends notifications to apps opened from the Home Screen. In Safari, tap Share, then Add to
                  Home Screen. Open Social OS from there and come back to Settings → Notifications. Needs iOS 16.4 or
                  later.
                </p>
              </div>
            </div>
          ) : standing.kind === "unsupported" ? (
            <p className="text-subhead">
              {standing.ios
                ? "This iPhone cannot receive notifications. Update to iOS 16.4 or later, then open Social OS from the Home Screen."
                : "This browser cannot receive notifications. Use Safari, Chrome, Edge or Firefox."}
            </p>
          ) : standing.kind === "blocked" ? (
            <div className="flex items-start gap-3">
              <BellOff className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
              <p className="text-subhead">
                Notifications are blocked for this app.{" "}
                {standing.ios
                  ? "Allow them in Settings → Notifications → Social OS, then come back."
                  : "Allow them in the browser's site settings, then reload this page."}
              </p>
            </div>
          ) : standing.kind === "off" ? (
            <div className="flex flex-col items-start gap-3">
              <p className="text-subhead text-text-secondary">Off on this device.</p>
              <Button onClick={enable} loading={toggle.pending}>
                <BellRing className="size-4" aria-hidden />
                Turn on notifications
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="flex items-center gap-2 text-subhead">
                <BellRing className="size-4 text-ok" aria-hidden />
                On for this device.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  loading={test.pending}
                  onClick={() =>
                    test.run(() => sendTest(standing.endpoint), { refresh: false, onSuccess: () => setTested(true) })
                  }
                >
                  Send a test
                </Button>
                <Button variant="ghost" loading={toggle.pending} onClick={() => disable(standing.endpoint)}>
                  Turn off
                </Button>
              </div>
              {tested ? (
                <p className="text-footnote text-text-secondary" role="status">
                  Sent. It should arrive within a few seconds.
                </p>
              ) : null}
            </div>
          )}
          {error ? (
            <p className="mt-3 text-footnote text-danger" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </ListSection>

      {others.length > 0 ? (
        <ListSection header="Your other devices" footer="Remove one you no longer have. It stops receiving the digest.">
          {others.map((device) => (
            <ListRow
              key={device.endpoint}
              leading={<Smartphone className="size-4 shrink-0 text-text-secondary" aria-hidden />}
              label={device.device}
              detail={`Added ${device.added}${device.lastSent ? ` · last sent ${device.lastSent}` : ""}`}
              trailing={
                <Button variant="ghost" size="sm" loading={remove.pending} onClick={() => remove.run(() => removeSubscription(device.endpoint))}>
                  Remove
                </Button>
              }
            />
          ))}
          {remove.error ? <p className="px-4 pb-3 text-footnote text-danger">{remove.error}</p> : null}
        </ListSection>
      ) : null}
    </>
  );
}

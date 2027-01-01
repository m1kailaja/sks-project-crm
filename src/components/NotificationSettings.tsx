import { useEffect, useState } from "react";
import { Bell, BellOff, Check, Copy, LoaderCircle } from "lucide-react";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";

declare global {
  interface Navigator {
    brave?: {
      isBrave: () => Promise<boolean>;
    };
  }
}

const BRAVE_PRIVACY_SETTINGS_ADDRESS = "brave://settings/privacy";

function decodeApplicationServerKey(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = window.atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function NotificationSettings() {
  const { t } = useLanguage();
  const [configured, setConfigured] = useState(false);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pushServiceHelp, setPushServiceHelp] = useState<"brave" | "network" | null>(null);
  const [settingsAddressCopied, setSettingsAddressCopied] = useState(false);

  useEffect(() => {
    let active = true;
    void api.getPushSettings().then((settings) => {
      if (!active) return;
      setConfigured(settings.configured);
      setPublicKey(settings.public_key);
      setSubscribed(settings.subscribed);
    }).catch((reason: unknown) => {
      if (active) {
        setError(reason instanceof Error ? reason.message : t("Could not load notification settings."));
      }
    });
    return () => {
      active = false;
    };
  }, [t]);

  async function toggleNotifications() {
    setError(null);
    setPushServiceHelp(null);
    setSettingsAddressCopied(false);
    setBusy(true);
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        throw new Error(t("This browser does not support push notifications."));
      }

      if (subscribed) {
        const registration = await navigator.serviceWorker.ready;
        const existing = await registration.pushManager.getSubscription();
        if (existing) {
          await api.deletePushSubscription(existing.endpoint);
          await existing.unsubscribe();
        }
        setSubscribed(false);
        return;
      }

      if (!configured || !publicKey) {
        throw new Error(t("Push notifications are not configured on the server yet."));
      }
      let permission = Notification.permission;
      if (permission === "default") permission = await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error(t("Allow notifications in your browser settings to turn reminders on."));
      }

      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription = existing ?? await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeApplicationServerKey(publicKey) as BufferSource,
      });
      const serialized = subscription.toJSON();
      if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys.auth) {
        throw new Error(t("The browser returned an incomplete notification subscription."));
      }
      await api.savePushSubscription({
        endpoint: serialized.endpoint,
        keys: {
          p256dh: serialized.keys.p256dh,
          auth: serialized.keys.auth,
        },
      });
      setSubscribed(true);
    } catch (reason) {
      if (
        reason instanceof Error
        && (reason.name === "AbortError" || /push service error/i.test(reason.message))
      ) {
        const isBrave = await navigator.brave?.isBrave().catch((detectionError: unknown) => {
          console.error("Could not detect Brave while handling push registration.", detectionError);
          return false;
        }) ?? false;
        if (isBrave) {
          setPushServiceHelp("brave");
        } else {
          console.error("Push registration failed in a non-Brave browser.", reason);
          setPushServiceHelp("network");
        }
      } else {
        setError(reason instanceof Error ? reason.message : t("Could not update notification settings."));
      }
    } finally {
      setBusy(false);
    }
  }

  async function copyBraveSettingsAddress() {
    try {
      await navigator.clipboard.writeText(BRAVE_PRIVACY_SETTINGS_ADDRESS);
      setSettingsAddressCopied(true);
    } catch (reason) {
      console.error("Could not copy Brave privacy settings address.", reason);
      setError(t("Could not copy automatically. Select and copy the address."));
    }
  }

  return (
    <section className="grid gap-5">
      <div>
        <h2 className="text-[20px] font-semibold tracking-[-0.02em]">{t("Notifications")}</h2>
        <p className="mt-1 text-[14px] text-muted-foreground">
          {t("Get a gentle reminder 30 minutes after scheduled classes, one day before deadlines at 09.00 WIB, and when a PM approves or requests changes.")}
        </p>
      </div>

      <div className="flex flex-col gap-4 rounded-2xl bg-muted p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-card text-[var(--fy-text)]">
            {subscribed ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
          </span>
          <div>
            <p className="font-semibold">{t("Class, deadline, and review reminders")}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {!configured
                ? t("Push notifications are not configured on the server yet.")
                : subscribed
                  ? t("Reminders are enabled on this device.")
                  : t("Reminders are off on this device.")}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy || (!configured && !subscribed)}
          onClick={() => void toggleNotifications()}
          className="fy-focus inline-flex h-10 flex-none cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--fy-700)] px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
          {subscribed ? t("Turn reminders off") : t("Turn reminders on")}
        </button>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl bg-[var(--fy-rose-bg)] px-4 py-3 text-sm text-[var(--fy-rose)]">
          {error}
        </p>
      ) : null}
      {pushServiceHelp === "brave" ? (
        <div role="alert" className="rounded-xl bg-[var(--fy-rose-bg)] px-4 py-3 text-sm text-[var(--fy-rose)]">
          <p>{t("Brave needs Google push messaging enabled before it can register notifications.")}</p>
          <p className="mt-2">{t("Open this address in Brave's address bar:")}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="select-all rounded bg-background px-2 py-1 text-foreground">
              {BRAVE_PRIVACY_SETTINGS_ADDRESS}
            </code>
            <button
              type="button"
              onClick={() => void copyBraveSettingsAddress()}
              className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs text-foreground"
            >
              {settingsAddressCopied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {t(settingsAddressCopied ? "Copied" : "Copy")}
            </button>
          </div>
          <p className="mt-2">
            {t('Enable "Use Google services for push messaging", restart Brave, then try again.')}
          </p>
        </div>
      ) : pushServiceHelp === "network" ? (
        <p role="alert" className="rounded-xl bg-[var(--fy-rose-bg)] px-4 py-3 text-sm text-[var(--fy-rose)]">
          {t("Push registration failed. Check your network, VPN, or DNS settings, then retry.")}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {t("Push alerts require browser permission and work best when this app is installed or open over HTTPS.")}
      </p>
    </section>
  );
}

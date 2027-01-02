import { useEffect, useState } from "react";
import { Bell, BellOff, Check, Copy, LoaderCircle, Send } from "lucide-react";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import {
  disableDevicePush,
  enableDevicePush,
  getDevicePushState,
  resolveNotificationPermission,
} from "@/lib/push-subscription";
import type { Member } from "@/lib/types";

declare global {
  interface Navigator {
    standalone?: boolean;
    brave?: {
      isBrave: () => Promise<boolean>;
    };
  }
}

const BRAVE_PRIVACY_SETTINGS_ADDRESS = "brave://settings/privacy";
const NOTIFICATIONS_REFRESH_EVENT = "sks-notifications-refresh";

export function NotificationSettings({ me }: { me?: Member }) {
  const { t } = useLanguage();
  const [configured, setConfigured] = useState(false);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [localEndpoint, setLocalEndpoint] = useState<string | null>(null);
  const [serverSubscribed, setServerSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pushServiceHelp, setPushServiceHelp] = useState<"brave" | "network" | null>(null);
  const [settingsAddressCopied, setSettingsAddressCopied] = useState(false);
  const [testTitle, setTestTitle] = useState("");
  const [testBody, setTestBody] = useState("");
  const [testBusy, setTestBusy] = useState<string | null>(null);
  const [testStatus, setTestStatus] = useState<string | null>(null);

  const isPM = me?.role === "pm" || me?.is_system_admin === 1;
  const isAdmin = me?.is_system_admin === 1;
  const localSubscribed = localEndpoint !== null;
  const subscribed = localSubscribed && serverSubscribed;
  const browserPermission =
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported";

  function getEnvironmentError(): string | null {
    if (!window.isSecureContext) {
      return t("Notifications require HTTPS outside localhost. A phone using a local network address needs HTTPS.");
    }
    const appleMobile =
      /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const installed = navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
    if (appleMobile && !installed) {
      return t("On iPhone or iPad, add this app to the Home Screen and open the installed app to use notifications.");
    }
    if ("Notification" in window && Notification.permission === "denied") {
      return t("Notifications are blocked by browser or operating system settings. Allow them for this site, then retry.");
    }
    return null;
  }

  async function refreshPushState(
    onLocalSubscription?: (endpoint: string | null) => void
  ) {
    const registration = "serviceWorker" in navigator
      ? await navigator.serviceWorker.getRegistration()
      : undefined;
    const state = await getDevicePushState(
      registration && "PushManager" in window ? registration.pushManager : null,
      api,
      (subscription) => onLocalSubscription?.(subscription?.endpoint ?? null)
    );
    return { ...state, localEndpoint: state.subscription?.endpoint ?? null };
  }

  function applyPushState(state: Awaited<ReturnType<typeof refreshPushState>>) {
    setConfigured(state.settings.configured);
    setPublicKey(state.settings.public_key);
    setLocalEndpoint(state.localEndpoint);
    setServerSubscribed(state.serverSubscribed);
  }

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const state = await refreshPushState((endpoint) => {
          if (active) setLocalEndpoint(endpoint);
        });
        if (!active) return;
        applyPushState(state);
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : t("Could not load notification settings."));
        }
      }
    })();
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
      if (!("serviceWorker" in navigator)) {
        throw new Error(t("This browser does not support push notifications."));
      }

      if (localSubscribed) {
        const registration = await navigator.serviceWorker.getRegistration();
        await disableDevicePush(registration?.pushManager ?? null, api, localEndpoint ?? undefined);
        setLocalEndpoint(null);
        setServerSubscribed(false);
        return;
      }

      const environmentError = getEnvironmentError();
      if (environmentError) throw new Error(environmentError);
      if (!("PushManager" in window) || !("Notification" in window)) {
        throw new Error(t("This browser does not support push notifications."));
      }
      if (!configured || !publicKey) {
        throw new Error(t("Push notifications are not configured on the server yet."));
      }
      const permission = await resolveNotificationPermission(
        Notification.permission,
        () => Notification.requestPermission()
      );
      if (permission !== "granted") {
        throw new Error(t("Notifications are blocked by browser or operating system settings. Allow them for this site, then retry."));
      }

      await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      const registration = await navigator.serviceWorker.ready;
      const subscription = await enableDevicePush(registration.pushManager, publicKey, api);
      setLocalEndpoint(subscription.endpoint);
      setServerSubscribed(true);
    } catch (reason) {
      setServerSubscribed(false);
      try {
        applyPushState(await refreshPushState(setLocalEndpoint));
      } catch (refreshError) {
        console.error("Could not refresh device push status after an error.", refreshError);
      }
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

  async function sendLocalDeviceTest() {
    setError(null);
    setTestStatus(null);
    setTestBusy("local");
    try {
      const environmentError = getEnvironmentError();
      if (environmentError) throw new Error(environmentError);
      if (!("Notification" in window) || !("serviceWorker" in navigator)) {
        throw new Error(t("This browser does not support notifications."));
      }
      const permission = await resolveNotificationPermission(
        Notification.permission,
        () => Notification.requestPermission()
      );
      if (permission !== "granted") {
        throw new Error(t("Notifications are blocked by browser or operating system settings. Allow them for this site, then retry."));
      }
      const registration = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      await registration.showNotification(testTitle.trim() || "SKS Project", {
        body: testBody.trim() || t("Device notification test succeeded."),
        icon: "/icons/sks-logo.webp",
        badge: "/icons/sks-logo.webp",
        tag: `local-test-${Date.now()}`,
        data: { url: "/?tab=settings" },
      });
      setTestStatus(t("Local device notification triggered."));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not trigger local notification."));
    } finally {
      setTestBusy(null);
    }
  }

  async function sendServerTest(scope: "self" | "workspace" | "all") {
    setError(null);
    setTestStatus(null);
    setTestBusy(scope);
    try {
      const res = await api.sendTestNotification({
        scope,
        title: testTitle.trim() || undefined,
        body: testBody.trim() || undefined,
      });
      window.dispatchEvent(new Event(NOTIFICATIONS_REFRESH_EVENT));
      setTestStatus(
        t("Sent in-app to {inApp} of {total} users (Web Push delivered: {push}, failed: {failed}).", {
          inApp: res.in_app_sent,
          total: res.total_recipients,
          push: res.push_delivered,
          failed: res.push_failed,
        }) + (res.push_errors.length ? ` ${t("Push diagnostic")}: ${res.push_errors[0]}` : "")
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not send test notification."));
    } finally {
      setTestBusy(null);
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
                  : localSubscribed
                    ? t("This device subscription is not registered on the server yet.")
                  : t("Reminders are off on this device.")}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy || (!configured && !localSubscribed)}
          onClick={() => void toggleNotifications()}
          className="fy-focus inline-flex h-10 flex-none cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--fy-700)] px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
          {localSubscribed ? t("Turn reminders off") : t("Turn reminders on")}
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted/60 px-4 py-3 text-xs text-muted-foreground">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <span>{t("Permission")}: <strong className="text-foreground">{browserPermission}</strong></span>
          <span>{t("Local subscription")}: <strong className="text-foreground">{localSubscribed ? t("Present") : t("Missing")}</strong></span>
          <span>{t("Server subscription")}: <strong className="text-foreground">{serverSubscribed ? t("Registered") : t("Not registered")}</strong></span>
          <span>{t("Server VAPID")}: <strong className="text-foreground">{configured ? t("Configured") : t("Missing")}</strong></span>
        </div>
        <button
          type="button"
          disabled={testBusy !== null}
          onClick={() => void sendLocalDeviceTest()}
          className="fy-focus inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-card px-3 text-xs font-semibold text-foreground shadow-[inset_0_0_0_1px_var(--border)] hover:bg-[var(--fy-soft)] disabled:opacity-50"
        >
          {testBusy === "local" ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Bell className="h-3.5 w-3.5" />}
          {t("Test on this device")}
        </button>
      </div>

      {isPM ? (
        <div className="grid gap-3 rounded-2xl border border-border bg-muted/40 p-4">
          <div>
            <p className="font-semibold">{t(isAdmin ? "Admin & PM Notification Testing" : "PM Notification Testing")}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t("Send a test in-app + mobile push notification to verify delivery across devices.")}
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              value={testTitle}
              onChange={(e) => setTestTitle(e.target.value)}
              placeholder={t("Optional title (default: Test Notification)")}
              className="h-9 rounded-xl text-sm"
            />
            <Input
              value={testBody}
              onChange={(e) => setTestBody(e.target.value)}
              placeholder={t("Optional message")}
              className="h-9 rounded-xl text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={testBusy !== null}
              onClick={() => void sendServerTest("self")}
              className="fy-ghost fy-focus inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold disabled:opacity-50"
            >
              {testBusy === "self" ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {t("Test to me")}
            </button>
            <button
              type="button"
              disabled={testBusy !== null}
              onClick={() => void sendServerTest("workspace")}
              className="fy-ghost fy-focus inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold disabled:opacity-50"
            >
              {testBusy === "workspace" ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {t("Test to this group")}
            </button>
            {isAdmin ? (
              <button
                type="button"
                disabled={testBusy !== null}
                onClick={() => void sendServerTest("all")}
                className="fy-primary fy-focus inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-50"
              >
                {testBusy === "all" ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                {t("Test notification to all users")}
              </button>
            ) : null}
          </div>
          {testStatus ? (
            <p role="status" className="rounded-xl bg-[var(--fy-soft)] px-3 py-2 text-xs font-medium text-foreground">
              {testStatus}
            </p>
          ) : null}
        </div>
      ) : testStatus ? (
        <p role="status" className="rounded-xl bg-[var(--fy-soft)] px-3 py-2 text-xs font-medium text-foreground">
          {testStatus}
        </p>
      ) : null}

      <p className="text-xs text-muted-foreground">
        {t("Push alerts require browser permission and work best when this app is installed or open over HTTPS.")}
      </p>
    </section>
  );
}

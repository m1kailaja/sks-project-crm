export interface PushSubscriptionAdapter {
  endpoint: string;
  toJSON(): PushSubscriptionJSON;
  unsubscribe(): Promise<boolean>;
}

export interface PushManagerAdapter {
  getSubscription(): Promise<PushSubscriptionAdapter | null>;
  subscribe(options: PushSubscriptionOptionsInit): Promise<PushSubscriptionAdapter>;
}

export interface PushSubscriptionApi {
  getPushSettings(endpoint?: string): Promise<{
    configured: boolean;
    public_key: string | null;
    device_subscribed: boolean;
  }>;
  savePushSubscription(subscription: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }): Promise<unknown>;
  deletePushSubscription(endpoint: string): Promise<unknown>;
}

export async function resolveNotificationPermission(
  permission: NotificationPermission,
  requestPermission: () => Promise<NotificationPermission>
): Promise<NotificationPermission> {
  return permission === "default" ? requestPermission() : permission;
}

export async function getDevicePushState(
  pushManager: PushManagerAdapter | null,
  api: PushSubscriptionApi,
  onLocalSubscription?: (subscription: PushSubscriptionAdapter | null) => void
): Promise<{
  subscription: PushSubscriptionAdapter | null;
  settings: Awaited<ReturnType<PushSubscriptionApi["getPushSettings"]>>;
  serverSubscribed: boolean;
}> {
  const subscription = pushManager ? await pushManager.getSubscription() : null;
  onLocalSubscription?.(subscription);
  const settings = await api.getPushSettings(subscription?.endpoint);
  return {
    subscription,
    settings,
    serverSubscribed: Boolean(subscription && settings.device_subscribed),
  };
}

function decodeApplicationServerKey(value: string): ArrayBuffer {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return buffer;
}

export async function enableDevicePush(
  pushManager: PushManagerAdapter,
  publicKey: string,
  api: PushSubscriptionApi
): Promise<PushSubscriptionAdapter> {
  const existing = await pushManager.getSubscription();
  const subscription = existing ?? await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeApplicationServerKey(publicKey),
  });
  const serialized = subscription.toJSON();
  if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys.auth) {
    throw new Error("The browser returned an incomplete notification subscription.");
  }
  await api.savePushSubscription({
    endpoint: serialized.endpoint,
    keys: {
      p256dh: serialized.keys.p256dh,
      auth: serialized.keys.auth,
    },
  });
  return subscription;
}

export async function disableDevicePush(
  pushManager: PushManagerAdapter | null,
  api: PushSubscriptionApi,
  knownEndpoint?: string
): Promise<boolean> {
  const subscription = pushManager ? await pushManager.getSubscription() : null;
  const endpoint = subscription?.endpoint ?? knownEndpoint;
  if (!endpoint) return false;
  await api.deletePushSubscription(endpoint);
  if (subscription && !await subscription.unsubscribe()) {
    throw new Error("The browser could not remove this device's push subscription.");
  }
  return true;
}

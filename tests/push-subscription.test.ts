import { describe, expect, it, vi } from "vitest";
import {
  disableDevicePush,
  enableDevicePush,
  getDevicePushState,
  resolveNotificationPermission,
  type PushManagerAdapter,
  type PushSubscriptionAdapter,
  type PushSubscriptionApi,
} from "../src/lib/push-subscription";

const publicKey = "AQIDBA";

function makeSubscription(endpoint: string): PushSubscriptionAdapter {
  return {
    endpoint,
    toJSON: () => ({
      endpoint,
      keys: { p256dh: "p".repeat(65), auth: "a".repeat(24) },
    }),
    unsubscribe: vi.fn(async () => true),
  };
}

function makeApi(deviceSubscribed = false): PushSubscriptionApi {
  return {
    getPushSettings: vi.fn(async () => ({
      configured: true,
      public_key: publicKey,
      device_subscribed: deviceSubscribed,
    })),
    savePushSubscription: vi.fn(async () => ({ subscribed: true })),
    deletePushSubscription: vi.fn(async () => ({ unsubscribed: true })),
  };
}

describe("device push subscription", () => {
  it("requests permission only when permission is undecided and respects denial", async () => {
    const requestPermission = vi.fn(async () => "granted" as NotificationPermission);
    await expect(resolveNotificationPermission("default", requestPermission)).resolves.toBe("granted");
    await expect(resolveNotificationPermission("denied", requestPermission)).resolves.toBe("denied");
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it("checks the server against the current local endpoint, not another device", async () => {
    const subscription = makeSubscription("https://fcm.googleapis.com/current-device");
    const manager: PushManagerAdapter = {
      getSubscription: vi.fn(async () => subscription),
      subscribe: vi.fn(),
    };
    const api = makeApi(false);
    const onLocalSubscription = vi.fn();

    const state = await getDevicePushState(manager, api, onLocalSubscription);

    expect(state.subscription).toBe(subscription);
    expect(state.settings.device_subscribed).toBe(false);
    expect(api.getPushSettings).toHaveBeenCalledWith(subscription.endpoint);
    expect(onLocalSubscription).toHaveBeenCalledWith(subscription);
  });

  it("reports no local subscription and never treats a server row as this device", async () => {
    const manager: PushManagerAdapter = {
      getSubscription: vi.fn(async () => null),
      subscribe: vi.fn(),
    };
    const api = makeApi(true);
    const onLocalSubscription = vi.fn();

    const state = await getDevicePushState(manager, api, onLocalSubscription);

    expect(state.subscription).toBeNull();
    expect(state.serverSubscribed).toBe(false);
    expect(api.getPushSettings).toHaveBeenCalledWith(undefined);
    expect(onLocalSubscription).toHaveBeenCalledWith(null);
  });

  it("reuses and synchronizes an existing local subscription without creating a duplicate", async () => {
    const subscription = makeSubscription("https://fcm.googleapis.com/current-device");
    const manager: PushManagerAdapter = {
      getSubscription: vi.fn(async () => subscription),
      subscribe: vi.fn(),
    };
    const api = makeApi();

    await expect(enableDevicePush(manager, publicKey, api)).resolves.toBe(subscription);

    expect(manager.subscribe).not.toHaveBeenCalled();
    expect(api.savePushSubscription).toHaveBeenCalledWith({
      endpoint: subscription.endpoint,
      keys: { p256dh: "p".repeat(65), auth: "a".repeat(24) },
    });
  });

  it("creates and saves a subscription when this device has none", async () => {
    const subscription = makeSubscription("https://fcm.googleapis.com/new-device");
    const manager: PushManagerAdapter = {
      getSubscription: vi.fn()
        .mockResolvedValueOnce(null),
      subscribe: vi.fn(async () => subscription),
    };
    const api = makeApi();

    await expect(enableDevicePush(manager, publicKey, api)).resolves.toBe(subscription);

    expect(manager.subscribe).toHaveBeenCalledTimes(1);
    expect(api.savePushSubscription).toHaveBeenCalledTimes(1);
  });

  it("surfaces API save failures without creating another subscription on retry", async () => {
    const subscription = makeSubscription("https://fcm.googleapis.com/new-device");
    let localSubscription: PushSubscriptionAdapter | null = null;
    const manager: PushManagerAdapter = {
      getSubscription: vi.fn(async () => localSubscription),
      subscribe: vi.fn(async () => {
        localSubscription = subscription;
        return subscription;
      }),
    };
    const api = makeApi();
    vi.mocked(api.savePushSubscription).mockRejectedValueOnce(new Error("API unavailable"));

    await expect(enableDevicePush(manager, publicKey, api)).rejects.toThrow("API unavailable");
    await expect(enableDevicePush(manager, publicKey, api)).resolves.toBe(subscription);

    expect(manager.subscribe).toHaveBeenCalledTimes(1);
    expect(api.savePushSubscription).toHaveBeenCalledTimes(2);
  });

  it("removes only the current endpoint and preserves the local subscription if the API fails", async () => {
    const subscription = makeSubscription("https://fcm.googleapis.com/current-device");
    const otherDevice = "https://fcm.googleapis.com/other-device";
    const manager: PushManagerAdapter = {
      getSubscription: vi.fn(async () => subscription),
      subscribe: vi.fn(),
    };
    const api = makeApi();

    await expect(disableDevicePush(manager, api)).resolves.toBe(true);

    expect(api.deletePushSubscription).toHaveBeenCalledWith(subscription.endpoint);
    expect(api.deletePushSubscription).not.toHaveBeenCalledWith(otherDevice);
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();

    const failingApi = makeApi();
    vi.mocked(failingApi.deletePushSubscription).mockRejectedValue(new Error("API unavailable"));
    await expect(disableDevicePush(manager, failingApi)).rejects.toThrow("API unavailable");
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
  });
});

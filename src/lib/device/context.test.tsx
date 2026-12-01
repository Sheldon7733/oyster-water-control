import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeviceSnapshot } from "./types";
import { DeviceProvider, useDevice } from "./context";

const mocks = vi.hoisted(() => {
  const base: DeviceSnapshot = { name: "OYSTER", hardwareId: "OYSTER-ESP32-AABBCC", firmware: null, wifiSsid: null, state: "READY", runtimeSeconds: 42, connection: "online", lastSeenAt: new Date().toISOString(), bleConnected: true, reportedOutputs: {}, eoSmpsEnabled: false, alarms: [], commands: [] };
  const ble = { kind: "ble" as const, connect: vi.fn(async () => {}), isConnected: () => true, load: vi.fn(async () => base), send: vi.fn(), provisionCloud: vi.fn(), provisionWifi: vi.fn() };
  const cloud = { kind: "cloud" as const, load: vi.fn(async () => ({ ...base, bleConnected: false })), send: vi.fn(), cloudRegistration: vi.fn(async () => ({ identityVerified: true, accountDevice: "registered" as const, externalRegistration: "unverified" as const, telemetry: "live" as const, lastSeenAt: base.lastSeenAt, remoteEnabled: true, blockers: [] })) };
  return { base, ble, cloud, list: vi.fn(), create: vi.fn(() => cloud), register: vi.fn(), rotate: vi.fn() };
});
vi.mock("./bleService", () => ({ createBleService: () => mocks.ble }));
vi.mock("./cloud", () => ({ createCloudService: mocks.create, listCloudDevices: mocks.list, claimReleasedUnit: vi.fn(async () => false), registerCloudDevice: mocks.register, rotateCloudDeviceToken: mocks.rotate }));

let current: ReturnType<typeof useDevice> | null = null;
function Probe() { current = useDevice(); return null; }
function getContext() { if (!current) throw new Error("Provider not rendered"); return current; }
function mount() { return render(<DeviceProvider><Probe /></DeviceProvider>); }
const ownerDevice = { id: "owner-uuid", name: "OYSTER", hardware_id: "OYSTER-ESP32-AABBCC" };
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); current = null;
  mocks.list.mockResolvedValue([ownerDevice]); mocks.ble.load.mockResolvedValue(mocks.base); mocks.cloud.load.mockResolvedValue({ ...mocks.base, bleConnected: false });
});
afterEach(cleanup);

describe("deliberate cloud selection through DeviceProvider", () => {
  it("opens a single authorized cloud unit on a fresh login without pairing", async () => {
    mount(); await waitFor(() => expect(getContext().selection).toEqual({ mode: "cloud", id: "owner-uuid" }));
    expect(mocks.ble.connect).not.toHaveBeenCalled(); expect(mocks.cloud.send).not.toHaveBeenCalled();
  });
  it("keeps the device chooser for a fresh login with multiple authorized units", async () => {
    mocks.list.mockResolvedValue([ownerDevice, { ...ownerDevice, id: "second-unit" }]);
    mount(); await waitFor(() => expect(getContext().ready).toBe(true));
    expect(getContext().selection.mode).toBe("none");
  });
  it("uses existing registration without rotating device credentials during setup", async () => {
    localStorage.setItem("oyster.selection", JSON.stringify({ mode: "ble" })); mount();
    await waitFor(() => expect(getContext().ready).toBe(true));
    await act(async () => { await getContext().setupRemote(() => {}); });
    expect(getContext().selection).toEqual({ mode: "cloud", id: "owner-uuid" });
    expect(mocks.register).not.toHaveBeenCalled(); expect(mocks.rotate).not.toHaveBeenCalled();
  });
  it("keeps BLE selected after an owned cloud registration check until explicit choice", async () => {
    localStorage.setItem("oyster.selection", JSON.stringify({ mode: "ble" })); mount();
    await waitFor(() => expect(getContext().snapshot?.runtimeSeconds).toBe(42));
    let checked: Awaited<ReturnType<ReturnType<typeof useDevice>["checkCloud"]>> | undefined;
    await act(async () => { checked = await getContext().checkCloud(); });
    expect(checked?.device?.id).toBe("owner-uuid");
    expect(getContext().selection.mode).toBe("ble");
    await act(async () => { await getContext().useWifiControl("owner-uuid"); });
    await waitFor(() => expect(getContext().service?.kind).toBe("cloud"));
    expect(JSON.parse(localStorage.getItem("oyster.selection") ?? "{}")).toEqual({ mode: "cloud", id: "owner-uuid" });
    expect(mocks.ble.send).not.toHaveBeenCalled(); expect(mocks.cloud.send).not.toHaveBeenCalled(); expect(mocks.ble.connect).not.toHaveBeenCalled();
  });
  it("reopens a saved owned cloud UUID without any Bluetooth connection", async () => {
    localStorage.setItem("oyster.selection", JSON.stringify({ mode: "cloud", id: "owner-uuid" })); mount();
    await waitFor(() => expect(getContext().snapshot?.runtimeSeconds).toBe(42));
    expect(getContext().service?.kind).toBe("cloud");
    expect(mocks.ble.connect).not.toHaveBeenCalled(); expect(mocks.ble.load).not.toHaveBeenCalled(); expect(mocks.cloud.send).not.toHaveBeenCalled();
  });
  it("rejects a UUID absent from the current owner's list without changing BLE selection", async () => {
    localStorage.setItem("oyster.selection", JSON.stringify({ mode: "ble" })); mount();
    await waitFor(() => expect(getContext().ready).toBe(true));
    await act(async () => { await expect(getContext().useWifiControl("other-owner-uuid")).rejects.toThrow("not registered"); });
    expect(getContext().selection.mode).toBe("ble"); expect(mocks.cloud.send).not.toHaveBeenCalled();
  });
  it("does not open a stored cloud UUID that no longer belongs to the owner", async () => {
    localStorage.setItem("oyster.selection", JSON.stringify({ mode: "cloud", id: "other-owner-uuid" })); mount();
    await waitFor(() => expect(getContext().ready).toBe(true));
    expect(getContext().selection.mode).toBe("none"); expect(mocks.cloud.load).not.toHaveBeenCalled();
  });
  it("ignores a late BLE snapshot after explicitly choosing cloud", async () => {
    localStorage.setItem("oyster.selection", JSON.stringify({ mode: "ble" })); mount();
    await waitFor(() => expect(getContext().snapshot?.runtimeSeconds).toBe(42));
    let release: ((snapshot: DeviceSnapshot) => void) | undefined;
    mocks.ble.load.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    let pending: Promise<void> | undefined;
    act(() => { pending = getContext().refresh(); });
    await act(async () => { await getContext().useWifiControl("owner-uuid"); });
    await waitFor(() => expect(getContext().snapshot?.bleConnected).toBe(false));
    await act(async () => { release?.({ ...mocks.base, runtimeSeconds: 999 }); await pending; });
    expect(getContext().snapshot?.runtimeSeconds).toBe(42); expect(getContext().snapshot?.bleConnected).toBe(false);
  });
  it("fails closed and exposes a read error when cloud telemetry cannot be loaded", async () => {
    localStorage.setItem("oyster.selection", JSON.stringify({ mode: "cloud", id: "owner-uuid" })); mount();
    await waitFor(() => expect(getContext().snapshot?.connection).toBe("online"));
    mocks.cloud.load.mockRejectedValueOnce(new Error("Status unavailable"));
    await act(async () => { await getContext().refresh(); });
    expect(getContext().snapshot).toBeNull(); expect(getContext().error).toBe("Status unavailable");
  });
});
it("expires a live cloud report even while the next status request is stalled", async () => {
  const snapshot = { ...mocks.base, wifiConnected: true, reportExpiresAt: Date.now() + 350, bleConnected: false };
  mocks.cloud.load.mockResolvedValueOnce(snapshot).mockImplementation(() => new Promise(() => {}));
  mount();
  await waitFor(() => expect(getContext().snapshot?.connection).toBe("online"));
  act(() => { void getContext().refresh(); });
  await waitFor(() => expect(getContext().snapshot).toMatchObject({connection: "offline", state: "OFFLINE", wifiConnected: null}));
  expect(mocks.cloud.send).not.toHaveBeenCalled();
});

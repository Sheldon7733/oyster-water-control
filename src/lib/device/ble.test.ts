import { beforeEach, describe, expect, it, vi } from "vitest";
import { connectOyster, createJsonReceiver, parseStatus, PROV_STATUS_CHAR_UUID, INFO_CHAR_UUID, WIFI_CHAR_UUID } from "./ble";

const firmwareStatus = { device_id: "ESP32-1", state: "RUNNING", runtime_seconds: 126, wifi_connected: false, ip: "", polymer_low: true, settling_tank_high: true, service_mode: false };
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

describe("firmware BLE status", () => {
  it("parses real runtime, alarms and disconnected Wi-Fi without making BLE offline", () => {
    expect(parseStatus(JSON.stringify(firmwareStatus))).toMatchObject({ state: "RUNNING", runtimeSeconds: 126, wifiConnected: false, polymerLow: true, settlingTankHigh: true });
  });
  it("does not invent status from provisioning messages", () => {
    expect(parseStatus('{"wifi":"connected"}')).toBeNull();
    expect(parseStatus('{"state":"RUNNING"}')).toBeNull();
  });
  it("reassembles fragmented JSON with a NUL terminator", () => {
    const accepted = vi.fn();
    const receive = createJsonReceiver(accepted);
    receive('{"state":"RUN'); receive('NING","runtime_seconds":12}\0');
    expect(accepted).toHaveBeenCalledWith('{"state":"RUNNING","runtime_seconds":12}');
  });
});

describe("live subscription and provisioning", () => {
  beforeEach(() => vi.restoreAllMocks());
  it("subscribes before first status, keeps the link after Wi-Fi confirmation and writes plain commands", async () => {
    let listener: ((event: unknown) => void) | undefined;
    const statusChar = {
      addEventListener: vi.fn((_type, cb) => { listener = cb; }), removeEventListener: vi.fn(),
      startNotifications: vi.fn(async () => { listener?.({ target: { value: encode(firmwareStatus) } }); }),
      readValue: vi.fn(async () => encode(firmwareStatus)),
    };
    const commandChar = { writeValue: vi.fn(async (_value: Uint8Array) => {}) };
    const wifiChar = { writeValue: vi.fn(async () => { listener?.({ target: { value: encode({ ...firmwareStatus, wifi_connected: true, ip: "192.168.1.20", ssid: "network" }) } }); listener?.({ target: { value: encode({ wifi: "connected", ssid: "network" }) } }); }) };
    const service = { getCharacteristic: vi.fn(async (id: string) => id === INFO_CHAR_UUID ? { readValue: async () => encode({ device_id: "ESP32-1", firmware: "1.0", device_name: "OYSTER" }) } : id === PROV_STATUS_CHAR_UUID ? statusChar : id === WIFI_CHAR_UUID ? wifiChar : commandChar) };
    const device = { gatt: { connected: true, connect: async () => ({ getPrimaryService: async () => service }), disconnect: vi.fn() }, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
    Object.defineProperty(navigator, "bluetooth", { configurable: true, value: { requestDevice: async () => device } });
    const link = await connectOyster();
    expect(link.lastStatus?.runtimeSeconds).toBe(126);
    const update = vi.fn(); link.onStatus(update);
    await link.sendWifi("network", "password", vi.fn());
    expect(link.lastStatus?.wifiConnected).toBe(true);
    expect(link.connected).toBe(true);
    expect(device.gatt.disconnect).not.toHaveBeenCalled();
    await link.sendCommand("START");
    expect(new TextDecoder().decode(commandChar.writeValue.mock.calls[0]?.[0])).toBe("START");
    expect(update).toHaveBeenCalled();
  });
  it("ignores generic cloud-configured reports and confirms only cloud_credentials_saved without disturbing old Wi-Fi status", async () => {
    let listener: ((event: unknown) => void) | undefined;
    const emit = (value: unknown) => listener?.({ target: { value: encode(value) } });
    const statusChar = { addEventListener: vi.fn((_type, cb) => { listener = cb; }), removeEventListener: vi.fn(), startNotifications: vi.fn(), readValue: async () => encode(firmwareStatus) };
    const wifiChar = { writeValue: vi.fn(async () => { emit({ cloud: "configured", cloud_configured: true }); }) };
    const service = { getCharacteristic: async (id: string) => id === INFO_CHAR_UUID ? { readValue: async () => encode({ id: "ESP32-1" }) } : id === PROV_STATUS_CHAR_UUID ? statusChar : id === WIFI_CHAR_UUID ? wifiChar : { writeValue: vi.fn() } };
    const device = { gatt: { connected: true, connect: async () => ({ getPrimaryService: async () => service }), disconnect: vi.fn() }, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
    Object.defineProperty(navigator, "bluetooth", { configurable: true, value: { requestDevice: async () => device } });
    const link = await connectOyster();
    let saved = false;
    const provisioning = link.sendCloudCredentials("12345678-1234-4234-8234-123456789abc", "a".repeat(64), vi.fn()).then(() => { saved = true; });
    await vi.waitFor(() => expect(wifiChar.writeValue).toHaveBeenCalledTimes(1));
    expect(saved).toBe(false);
    emit({ ...firmwareStatus, wifi_connected: true });
    await Promise.resolve(); expect(saved).toBe(false);
    emit({ reason: "cloud_credentials_saved" });
    await provisioning;
    expect(saved).toBe(true); expect(link.lastStatus?.runtimeSeconds).toBe(126); expect(link.connected).toBe(true);
    expect(device.gatt.disconnect).not.toHaveBeenCalled();
  });
});
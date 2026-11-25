// ESP32 firmware BLE contract. Wi-Fi setup and live control share one GATT link.
export const OYSTER_SERVICE_UUID = "6f797374-6572-4000-8000-00000000a001";
export const INFO_CHAR_UUID = "6f797374-6572-4000-8000-00000000a002";
export const WIFI_CHAR_UUID = "6f797374-6572-4000-8000-00000000a003";
export const PROV_STATUS_CHAR_UUID = "6f797374-6572-4000-8000-00000000a004";
export const COMMAND_CHAR_UUID = "6f797374-6572-4000-8000-00000000a005";
/* eslint-disable @typescript-eslint/no-explicit-any */
export function bleSupport(): { ok: true } | { ok: false; reason: string } {
  if (typeof window === "undefined") return { ok: false, reason: "Not available." };
  if (!window.isSecureContext) return { ok: false, reason: "Bluetooth needs a secure (https) page." };
  if (!(navigator as any).bluetooth) return { ok: false, reason: "This browser can't use Bluetooth. Use Chrome on Android or desktop. iPhone Safari does not support it." };
  return { ok: true };
}
export interface BleStatus {
  deviceId: string | null;
  wifiConnected: boolean | null;
  wifiSsid?: string | null;
  ip: string | null;
  state: string;
  runtimeSeconds: number;
  polymerLow: boolean;
  settlingTankHigh: boolean;
  serviceMode: boolean | null;
  receivedAt: number;
}
export function parseStatus(raw: string): BleStatus | null {
  try {
    const j = JSON.parse(raw.replace(/\0/g, "").trim());
    if (typeof j.state !== "string" || !j.state.trim()) return null;
    const runtime = Number(j.runtime_seconds);
    if (!Number.isFinite(runtime) || runtime < 0) return null;
    return { deviceId: j.device_id ?? j.id ?? null, wifiConnected: typeof j.wifi_connected === "boolean" ? j.wifi_connected : null,
      wifiSsid: typeof j.ssid === "string" ? j.ssid : null,
      ip: typeof j.ip === "string" ? j.ip : null, state: j.state.trim().toUpperCase(), runtimeSeconds: runtime,
      polymerLow: j.polymer_low === true, settlingTankHigh: j.settling_tank_high === true,
      serviceMode: typeof j.service_mode === "boolean" ? j.service_mode : null, receivedAt: Date.now() };
  } catch { return null; }
}
// Handles complete JSON and JSON fragmented across notification values, including NUL/newline endings.
export function createJsonReceiver(accept: (raw: string) => void) {
  let buffer = "";
  return (chunk: string) => {
    const cleaned = chunk.replace(/\0/g, "");
    if (cleaned.trimStart().startsWith("{") && buffer) buffer = "";
    buffer += cleaned;
    if (buffer.length > 16384) { buffer = ""; return; }
    try { JSON.parse(buffer.trim()); } catch { return; }
    const complete = buffer.trim(); buffer = ""; accept(complete);
  };
}
export interface BleLink {
  info: { id: string; fw?: string; name?: string };
  readonly connected: boolean;
  readonly lastStatus: BleStatus | null;
  readonly statusIssue: string | null;
  onStatus(cb: (s: BleStatus) => void): void;
  onDisconnect(cb: () => void): void;
  sendWifi(ssid: string, password: string, onStep: (msg: string) => void): Promise<void>;
  sendCloudCredentials(deviceId: string, deviceToken: string, onStep: (msg: string) => void): Promise<void>;
  sendCommand(cmd: string): Promise<void>;
  disconnect(): void;
}
export async function connectOyster(): Promise<BleLink> {
  const support = bleSupport();
  if (!support.ok) throw new Error(support.reason);
  let device: any;
  try {
    device = await (navigator as any).bluetooth.requestDevice({ filters: [{ namePrefix: "OYSTER" }, { services: [OYSTER_SERVICE_UUID] }], optionalServices: [OYSTER_SERVICE_UUID] });
  } catch (e: any) {
    if (e?.name === "NotFoundError") throw new Error("No device was selected.");
    if (e?.name === "SecurityError") throw new Error("Bluetooth is blocked here. Open the app in its own browser tab and try again.");
    throw new Error(e?.message ?? "Bluetooth scan failed.");
  }
  try {
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(OYSTER_SERVICE_UUID);
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const infoChar = await service.getCharacteristic(INFO_CHAR_UUID);
    let info: { id: string; fw?: string; name?: string };
    try {
      const j = JSON.parse(dec.decode(await infoChar.readValue()).replace(/\0/g, "").trim());
      if (!(j.id ?? j.device_id)) throw new Error();
      info = { id: String(j.id ?? j.device_id), fw: j.fw ?? j.firmware, name: j.name ?? j.device_name };
    } catch { throw new Error("Device sent unreadable information."); }
    const statusChar = await service.getCharacteristic(PROV_STATUS_CHAR_UUID);
    const commandChar = await service.getCharacteristic(COMMAND_CHAR_UUID);
    let status: BleStatus | null = null;
    let issue: string | null = null;
    const statusCbs: ((s: BleStatus) => void)[] = [];
    const disconnectCbs: (() => void)[] = [];
    const messageCbs = new Set<(j: any) => void>();
    const receive = createJsonReceiver((raw) => {
      const j = JSON.parse(raw);
      messageCbs.forEach(cb => cb(j));
      const parsed = parseStatus(raw);
      if (parsed) { status = parsed; issue = null; statusCbs.forEach(cb => cb(parsed)); }
      else if (j.state !== undefined) issue = "Unit status is unreadable. Check state and runtime_seconds in firmware.";
    });
    const onValue = (ev: any) => receive(dec.decode(ev.target.value));
    statusChar.addEventListener("characteristicvaluechanged", onValue);
    device.addEventListener("gattserverdisconnected", () => {
      statusChar.removeEventListener("characteristicvaluechanged", onValue);
      disconnectCbs.forEach(cb => cb());
    });
    // Listener is installed BEFORE enabling CCCD notifications.
    await statusChar.startNotifications();
    try { receive(dec.decode(await statusChar.readValue())); } catch { /* notify remains active */ }
    return {
      info,
      get connected() { return !!device.gatt?.connected; },
      get lastStatus() { return status; },
      get statusIssue() { return issue; },
      onStatus(cb) { statusCbs.push(cb); if (status) cb(status); },
      onDisconnect(cb) { disconnectCbs.push(cb); },
      async sendCommand(cmd) {
        if (!device.gatt?.connected) throw new Error("Bluetooth is disconnected from the unit.");
        await commandChar.writeValue(enc.encode(cmd));
      },
      async sendCloudCredentials(deviceId, deviceToken, onStep) {
        if (!device.gatt?.connected) throw new Error("Connect over Bluetooth before provisioning cloud credentials.");
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(deviceId)) {
          throw new Error("The cloud device UUID is invalid.");
        }
        if (!/^[0-9a-f]{64}$/i.test(deviceToken)) throw new Error("The device token format is invalid.");
        const wifiChar = await service.getCharacteristic(WIFI_CHAR_UUID);
        let callback: ((j: any) => void) | undefined;
        let disconnected: (() => void) | undefined;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const result = new Promise<void>((resolve, reject) => {
          timer = setTimeout(() => reject(new Error("Cloud credential save was not confirmed within 15 seconds. Retry on the same unit; older firmware may not support save confirmation.")), 15000);
          callback = (j) => {
            if (j.reason === "cloud_credentials_saved") resolve();
            if (j.wifi === "failed" || j.cloud === "failed") reject(new Error("ESP32 rejected cloud credentials."));
          };
          disconnected = () => reject(new Error("Bluetooth disconnected during cloud provisioning."));
          messageCbs.add(callback);
          device.addEventListener("gattserverdisconnected", disconnected);
        });
        try {
          onStep("Sending device credentials over Bluetooth…");
          await Promise.all([
            wifiChar.writeValue(enc.encode(JSON.stringify({ cloud_device_id: deviceId, cloud_device_token: deviceToken }))),
            result,
          ]);
          onStep("ESP32 saved cloud credentials securely.");
        } finally {
          clearTimeout(timer);
          if (callback) messageCbs.delete(callback);
          if (disconnected) device.removeEventListener("gattserverdisconnected", disconnected);
        }
      },
      async sendWifi(ssid, password, onStep) {
        if (!device.gatt?.connected) throw new Error("Bluetooth is disconnected from the unit.");
        const wifiChar = await service.getCharacteristic(WIFI_CHAR_UUID);
        // Require a fresh post-write confirmation, not a previously cached Wi-Fi state.
        let callback: ((j: any) => void) | undefined;
        let disconnected: (() => void) | undefined;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const result = new Promise<void>((resolve, reject) => {
          timer = setTimeout(() => reject(new Error("Device didn't confirm Wi-Fi within 45 seconds.")), 45000);
          callback = (j) => {
            if (j.wifi === "connecting") onStep("Device is joining Wi-Fi…");
            // Only the explicit provisioning result with the requested SSID proves the new network joined and saved.
            if (j.wifi === "connected" && j.ssid === ssid && j.state === undefined && !j.reason) resolve();
            if (j.wifi === "failed") reject(new Error("Device could not join or save that Wi-Fi network."));
          };
          disconnected = () => reject(new Error("Bluetooth disconnected during Wi-Fi setup."));
          messageCbs.add(callback);
          device.addEventListener("gattserverdisconnected", disconnected);
        });
        try {
          onStep("Sending Wi-Fi details to device…");
          // Always await rejection as well, even if the write fails first.
          await Promise.all([wifiChar.writeValue(enc.encode(JSON.stringify({ ssid, password }))), result]);
        } finally {
          clearTimeout(timer);
          if (callback) messageCbs.delete(callback);
          if (disconnected) device.removeEventListener("gattserverdisconnected", disconnected);
        }
      },
      disconnect() { if (device.gatt?.connected) device.gatt.disconnect(); },
    };
  } catch (e) { if (device.gatt?.connected) device.gatt.disconnect(); throw e; }
}

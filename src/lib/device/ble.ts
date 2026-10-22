// Web Bluetooth provisioning and live link for OYSTER ESP32 units.
// The UUIDs below are the contract the ESP32 firmware implements (see README).
export const OYSTER_SERVICE_UUID = "6f797374-6572-4000-8000-00000000a001";
export const INFO_CHAR_UUID = "6f797374-6572-4000-8000-00000000a002"; // read: {"id","fw","name"}
export const WIFI_CHAR_UUID = "6f797374-6572-4000-8000-00000000a003"; // write: {"ssid","password"}
export const PROV_STATUS_CHAR_UUID = "6f797374-6572-4000-8000-00000000a004"; // read+notify: provisioning + live status JSON
export const COMMAND_CHAR_UUID = "6f797374-6572-4000-8000-00000000a005"; // write: plain command strings (START, STOP, …)

/* eslint-disable @typescript-eslint/no-explicit-any */
type BtDevice = any;

export function bleSupport(): { ok: true } | { ok: false; reason: string } {
  if (typeof window === "undefined") return { ok: false, reason: "Not available." };
  if (!window.isSecureContext) return { ok: false, reason: "Bluetooth needs a secure (https) page." };
  if (!(navigator as any).bluetooth)
    return {
      ok: false,
      reason: "This browser can't use Bluetooth. Use Chrome on Android or desktop. iPhone Safari does not support it.",
    };
  return { ok: true };
}

export interface BleSession {
  device: BtDevice;
  info: { id: string; fw?: string; name?: string };
  sendWifi(ssid: string, password: string, onStep: (msg: string) => void): Promise<void>;
  disconnect(): void;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

async function requestOysterDevice(): Promise<BtDevice> {
  const bt = (navigator as any).bluetooth;
  try {
    return await bt.requestDevice({
      filters: [{ namePrefix: "OYSTER" }, { services: [OYSTER_SERVICE_UUID] }],
      optionalServices: [OYSTER_SERVICE_UUID],
    });
  } catch (e: any) {
    if (e?.name === "NotFoundError") throw new Error("No device was selected.");
    if (e?.name === "SecurityError")
      throw new Error("Bluetooth is blocked here. Open the app in its own browser tab and try again.");
    throw new Error(e?.message ?? "Bluetooth scan failed.");
  }
}

async function connectGatt(device: BtDevice) {
  const server = await device.gatt.connect();
  const service = await server.getPrimaryService(OYSTER_SERVICE_UUID).catch(() => {
    throw new Error("This device doesn't look like an OYSTER controller.");
  });
  return service;
}

// Firmware info JSON may use id/device_id, fw/firmware, name/device_name.
function parseInfo(raw: string): { id: string; fw?: string; name?: string } {
  try {
    const j = JSON.parse(raw);
    const id = j.id ?? j.device_id;
    if (!id) throw new Error();
    return { id: String(id), fw: j.fw ?? j.firmware ?? undefined, name: j.name ?? j.device_name ?? undefined };
  } catch {
    throw new Error("Device sent unreadable information.");
  }
}

async function readInfo(service: any) {
  const infoRaw = await (await service.getCharacteristic(INFO_CHAR_UUID)).readValue();
  return parseInfo(dec.decode(infoRaw));
}

export async function pairOyster(): Promise<BleSession> {
  const device = await requestOysterDevice();
  const service = await connectGatt(device);
  const info = await readInfo(service);

  return {
    device,
    info,
    disconnect: () => device.gatt?.connected && device.gatt.disconnect(),
    async sendWifi(ssid, password, onStep) {
      const statusChar = await service.getCharacteristic(PROV_STATUS_CHAR_UUID);
      const wifiChar = await service.getCharacteristic(WIFI_CHAR_UUID);
      const result = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Device didn't confirm Wi-Fi within 45 seconds.")), 45_000);
        statusChar.addEventListener("characteristicvaluechanged", (ev: any) => {
          try {
            const msg = JSON.parse(dec.decode(ev.target.value));
            if (msg.wifi === "connecting") onStep("Device is joining Wi-Fi…");
            if (msg.wifi === "connected") {
              clearTimeout(timer);
              resolve();
            }
            if (msg.wifi === "failed") {
              clearTimeout(timer);
              reject(new Error(msg.error ?? "Device could not join that Wi-Fi network."));
            }
          } catch {
            /* ignore malformed notification */
          }
        });
      });
      await statusChar.startNotifications();
      onStep("Sending Wi-Fi details to device…");
      await wifiChar.writeValue(enc.encode(JSON.stringify({ ssid, password })));
      await result;
    },
  };
}

// ---- Live link: status notifications + command writes ----

/** Live status JSON the firmware emits on the status characteristic (~every 2 s). */
export interface BleStatus {
  deviceId: string | null;
  wifiConnected: boolean;
  ip: string | null;
  /** Raw firmware state string, e.g. RUNNING, CLEAN_PUMP_RUNNING, STOPPED. */
  state: string;
  runtimeSeconds: number;
  polymerLow: boolean;
  settlingTankHigh: boolean;
  serviceMode: boolean;
  receivedAt: number;
}

export interface BleLink {
  info: { id: string; fw?: string; name?: string };
  readonly connected: boolean;
  /** Latest status received, if any. */
  readonly lastStatus: BleStatus | null;
  onStatus(cb: (s: BleStatus) => void): void;
  onDisconnect(cb: () => void): void;
  /** Write a plain command string (START, STOP, CLEAN, EC_PUMP_ON, …) to the command characteristic. */
  sendCommand(cmd: string): Promise<void>;
  disconnect(): void;
}

function parseStatus(raw: string): BleStatus | null {
  try {
    const j = JSON.parse(raw);
    if (typeof j.state !== "string") return null; // provisioning messages etc.
    return {
      deviceId: j.device_id ?? j.id ?? null,
      wifiConnected: !!j.wifi_connected,
      ip: j.ip ?? null,
      state: j.state,
      runtimeSeconds: Number(j.runtime_seconds) || 0,
      polymerLow: !!j.polymer_low,
      settlingTankHigh: !!j.settling_tank_high,
      serviceMode: !!j.service_mode,
      receivedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

/** Pair with an OYSTER unit and open a live link (status notifications + command writes). Must be called from a user tap. */
export async function connectOyster(): Promise<BleLink> {
  const device = await requestOysterDevice();
  const service = await connectGatt(device);
  const info = await readInfo(service);
  const statusChar = await service.getCharacteristic(PROV_STATUS_CHAR_UUID);
  const commandChar = await service.getCharacteristic(COMMAND_CHAR_UUID).catch(() => {
    throw new Error("This unit has no command channel — check its firmware version.");
  });

  let status: BleStatus | null = null;
  const statusCbs: ((s: BleStatus) => void)[] = [];
  const disconnectCbs: (() => void)[] = [];

  statusChar.addEventListener("characteristicvaluechanged", (ev: any) => {
    const s = parseStatus(dec.decode(ev.target.value));
    if (s) {
      status = s;
      statusCbs.forEach((cb) => cb(s));
    }
  });
  await statusChar.startNotifications();
  // Some firmwares also expose the current status as a one-off read.
  try {
    const raw = await statusChar.readValue();
    const s = parseStatus(dec.decode(raw));
    if (s) {
      status = s;
      statusCbs.forEach((cb) => cb(s));
    }
  } catch {
    /* read not supported — notifications will deliver status */
  }

  device.addEventListener("gattserverdisconnected", () => disconnectCbs.forEach((cb) => cb()));

  return {
    info,
    get connected() {
      return !!device.gatt?.connected;
    },
    get lastStatus() {
      return status;
    },
    onStatus(cb) {
      statusCbs.push(cb);
      if (status) cb(status);
    },
    onDisconnect(cb) {
      disconnectCbs.push(cb);
    },
    async sendCommand(cmd) {
      if (!device.gatt?.connected) throw new Error("Bluetooth is disconnected from the unit.");
      await commandChar.writeValue(enc.encode(cmd));
    },
    disconnect: () => device.gatt?.connected && device.gatt.disconnect(),
  };
}

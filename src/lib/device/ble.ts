// Web Bluetooth provisioning for OYSTER ESP32 units.
// The UUIDs below are the contract the ESP32 firmware must implement (see README).
export const OYSTER_SERVICE_UUID = "6f797374-6572-4000-8000-00000000a001";
export const INFO_CHAR_UUID = "6f797374-6572-4000-8000-00000000a002"; // read: {"id","fw","name"}
export const WIFI_CHAR_UUID = "6f797374-6572-4000-8000-00000000a003"; // write: {"ssid","password"}
export const PROV_STATUS_CHAR_UUID = "6f797374-6572-4000-8000-00000000a004"; // notify: {"wifi":"connecting|connected|failed","error"?}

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

export async function pairOyster(): Promise<BleSession> {
  const bt = (navigator as any).bluetooth;
  let device: BtDevice;
  try {
    device = await bt.requestDevice({
      filters: [{ namePrefix: "OYSTER" }, { services: [OYSTER_SERVICE_UUID] }],
      optionalServices: [OYSTER_SERVICE_UUID],
    });
  } catch (e: any) {
    if (e?.name === "NotFoundError") throw new Error("No device was selected.");
    if (e?.name === "SecurityError")
      throw new Error("Bluetooth is blocked here. Open the app in its own browser tab and try again.");
    throw new Error(e?.message ?? "Bluetooth scan failed.");
  }
  const server = await device.gatt.connect();
  const service = await server.getPrimaryService(OYSTER_SERVICE_UUID).catch(() => {
    throw new Error("This device doesn't look like an OYSTER controller.");
  });
  const infoRaw = await (await service.getCharacteristic(INFO_CHAR_UUID)).readValue();
  let info: BleSession["info"];
  try {
    info = JSON.parse(dec.decode(infoRaw));
    if (!info.id) throw new Error();
  } catch {
    throw new Error("Device sent unreadable information.");
  }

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

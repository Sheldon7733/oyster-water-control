import type { CloudProvisioningResult } from "./cloud";
import type { DeviceService } from "./types";

export interface OwnedCloudDevice { id: string; name: string; hardware_id: string; wifi_ssid?: string | null; access?: "owner" | "shared" }

export function matchingOwnedDevice(devices: OwnedCloudDevice[], hardwareId: string) {
  return devices.find(d => d.hardware_id.toLowerCase() === hardwareId.toLowerCase()) ?? null;
}

/** Session-only secret storage. No token getter, persistence, UI state, or logging. */
export class CloudCredentialRetry {
  private pending: { hardwareId: string; result: CloudProvisioningResult } | null = null;

  get device() { return this.pending ? { hardwareId: this.pending.hardwareId, id: this.pending.result.device.id } : null; }

  save(hardwareId: string, result: CloudProvisioningResult) {
    if (result.device.hardware_id.toLowerCase() !== hardwareId.toLowerCase() || result.device.id !== result.provisioning.device_id) {
      throw new Error("Registration does not match the paired unit. Credentials were not sent.");
    }
    this.pending = { hardwareId, result };
  }

  async send(service: DeviceService, onStep: (message: string) => void) {
    const pending = this.pending;
    if (!pending || service.kind !== "ble" || !service.provisionCloud) throw new Error("Connect to the registered ESP32 over Bluetooth to retry.");
    const snapshot = await service.load();
    if (!snapshot.bleConnected || snapshot.hardwareId.toLowerCase() !== pending.hardwareId.toLowerCase()) {
      throw new Error("Reconnect to the same registered ESP32 before retrying. Credentials were not sent.");
    }
    // Do not forward arbitrary firmware messages, which could contain credentials.
    onStep("Sending cloud credentials over Bluetooth…");
    try {
      await service.provisionCloud(pending.result.provisioning.device_id, pending.result.provisioning.device_token, () => {});
      const current = await service.load();
      if (!current.bleConnected || current.hardwareId.toLowerCase() !== pending.hardwareId.toLowerCase()) {
        throw new Error("Device changed during provisioning.");
      }
    } catch {
      throw new Error("Cloud credential save was not confirmed. Keep this session open, reconnect to the same ESP32, and retry. Older firmware may need an update to confirm saving.");
    }
    if (this.pending === pending) this.pending = null;
    onStep("ESP32 confirmed cloud credentials saved.");
  }
}

/** A waiting refresh never outlives the command's expiry or a 70-second budget. */
export function waitingRefreshDelay(commands: import("./types").DeviceCommand[], startedAt: number, now = Date.now()) {
  return now - startedAt < 70_000 && commands.some(c => c.status === "pending" && new Date(c.expiresAt).getTime() > now) ? 750 : 5_000;
}
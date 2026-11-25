import { describe, expect, it, vi } from "vitest";
import { CloudCredentialRetry, matchingOwnedDevice, waitingRefreshDelay } from "./cloud-workflows";
import type { CloudProvisioningResult } from "./cloud";
import type { DeviceCommand, DeviceService, DeviceSnapshot } from "./types";

const hardwareId = "OYSTER-ESP32-AABBCC";
const result: CloudProvisioningResult = {
  device: { id: "owned-uuid", name: "OYSTER", hardware_id: hardwareId },
  provisioning: { device_id: "owned-uuid", device_token: "synthetic-test-credential", endpoint: "test", note: "" },
};
const snapshot: DeviceSnapshot = { hardwareId, name: "OYSTER", firmware: null, wifiSsid: null, state: "READY", runtimeSeconds: 0, connection: "online", lastSeenAt: null, bleConnected: true, reportedOutputs: {}, eoSmpsEnabled: false, alarms: [], commands: [] };
function fixture() {
  const write = vi.fn(async () => {});
  const load = vi.fn(async () => snapshot);
  const service: DeviceService = { kind: "ble", load, send: vi.fn(), provisionCloud: write };
  const retry = new CloudCredentialRetry(); retry.save(hardwareId, result);
  return { retry, service, write, load };
}

describe("owned cloud hardware matching", () => {
  it("matches only the registered hardware identity, including case differences", () => {
    expect(matchingOwnedDevice([result.device], hardwareId.toLowerCase())?.id).toBe("owned-uuid");
    expect(matchingOwnedDevice([result.device], "OYSTER-ESP32-DDEEFF")).toBeNull();
  });
});

describe("private hardware-bound credential retry", () => {
  it("does not expose credentials through its metadata", () => {
    expect(fixture().retry.device).toEqual({ hardwareId, id: "owned-uuid" });
  });
  it("rejects a registration response bound to a different hardware ID", () => {
    const retry = new CloudCredentialRetry();
    expect(() => retry.save("OYSTER-ESP32-DDEEFF", result)).toThrow("does not match");
    expect(retry.device).toBeNull();
  });
  it("rejects mismatched registration and provisioning UUIDs", () => {
    expect(() => new CloudCredentialRetry().save(hardwareId, { ...result, provisioning: { ...result.provisioning, device_id: "other-uuid" } })).toThrow("does not match");
  });
  it("never writes credentials to another connected ESP32", async () => {
    const f = fixture(); f.load.mockResolvedValue({ ...snapshot, hardwareId: "OYSTER-ESP32-DDEEFF" });
    await expect(f.retry.send(f.service, vi.fn())).rejects.toThrow("same registered ESP32");
    expect(f.write).not.toHaveBeenCalled();
    expect(f.retry.device?.id).toBe("owned-uuid");
  });
  it("never writes when Bluetooth is disconnected", async () => {
    const f = fixture(); f.load.mockResolvedValue({ ...snapshot, bleConnected: false });
    await expect(f.retry.send(f.service, vi.fn())).rejects.toThrow("same registered ESP32");
    expect(f.write).not.toHaveBeenCalled();
  });
  it("retains retry after failure, sanitizes firmware errors, and clears only after success", async () => {
    const f = fixture(); f.write.mockRejectedValueOnce(new Error("synthetic-test-credential"));
    const steps = vi.fn();
    await expect(f.retry.send(f.service, steps)).rejects.toThrow("save was not confirmed");
    expect(f.retry.device?.id).toBe("owned-uuid");
    await f.retry.send(f.service, steps);
    expect(f.write).toHaveBeenCalledTimes(2);
    expect(f.retry.device).toBeNull();
    expect(steps.mock.calls.flat().join(" ")).not.toContain("synthetic-test-credential");
    expect(f.service.send).not.toHaveBeenCalled();
  });
});

describe("bounded command waiting refresh", () => {
  const command: DeviceCommand = { id: "command", command: "START", payload: {}, status: "pending", createdAt: new Date(0).toISOString(), expiresAt: new Date(60_000).toISOString() };
  it("refreshes faster only during a pending unexpired command", () => {
    expect(waitingRefreshDelay([command], 0, 1000)).toBe(2000);
    expect(waitingRefreshDelay([{ ...command, status: "acknowledged" }], 0, 1000)).toBe(10_000);
  });
  it("stops fast waiting at the 60-second command expiry", () => {
    expect(waitingRefreshDelay([command], 0, 60_000)).toBe(10_000);
  });
  it("caps fast waiting at 70 seconds even if expiry is invalidly extended", () => {
    expect(waitingRefreshDelay([{ ...command, expiresAt: new Date(999_999).toISOString() }], 0, 70_000)).toBe(10_000);
  });
});
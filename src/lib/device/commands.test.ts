import { describe, expect, it } from "vitest";
import { applyStopPriority, cloudCommandAllowed, connectionFromLastSeen, effectiveStatus } from "./commands";
import type { DeviceCommand, DeviceSnapshot } from "./types";

const cmd = (command: DeviceCommand["command"], status: DeviceCommand["status"] = "pending", expiresAt = "2999-01-01T00:00:00Z"): DeviceCommand => ({
  id: command + status,
  command,
  payload: {},
  status,
  createdAt: "2026-01-01T00:00:00Z",
  expiresAt,
});

describe("command rules", () => {
  it("STOP supersedes queued START and CLEAN", () => {
    const q = applyStopPriority([cmd("START"), cmd("CLEAN")], cmd("STOP"));
    expect(q.map((c) => c.status)).toEqual(["superseded", "superseded", "pending"]);
  });

  it("STOP does not touch already acknowledged commands", () => {
    const q = applyStopPriority([cmd("START", "acknowledged")], cmd("STOP"));
    expect(q[0]?.status).toBe("acknowledged");
  });

  it("stale pending commands count as expired", () => {
    expect(effectiveStatus(cmd("START", "pending", "2020-01-01T00:00:00Z"))).toBe("expired");
  });

  it("device without any report is never shown as online", () => {
    expect(connectionFromLastSeen(null)).toBe("never_reported");
  });

  it("uses exactly the 15-second freshness window", () => {
    const now = Date.now();
    expect(connectionFromLastSeen(new Date(now - 15_000).toISOString(), now)).toBe("online");
    expect(connectionFromLastSeen(new Date(now - 15_001).toISOString(), now)).toBe("offline");
    expect(connectionFromLastSeen(new Date(now + 1).toISOString(), now)).toBe("offline");
  });
});

const snapshot: DeviceSnapshot = { name: "OYSTER", hardwareId: "ESP32", firmware: null, wifiSsid: null, state: "READY", runtimeSeconds: 0, connection: "online", lastSeenAt: null, reportedOutputs: {}, eoSmpsEnabled: false, alarms: [], commands: [] };
describe("cloud Home control rules", () => {
  it.each(["START", "CLEAN", "STOP"] as const)("requires online for %s", command => {
    expect(cloudCommandAllowed(snapshot, command)).toBe(true);
    expect(cloudCommandAllowed({ ...snapshot, connection: "offline" }, command)).toBe(false);
    expect(cloudCommandAllowed(null, command)).toBe(false);
  });
  it.each(["START", "CLEAN"] as const)("requires READY and no live same-kind pending %s", command => {
    expect(cloudCommandAllowed({ ...snapshot, state: "RUNNING" }, command)).toBe(false);
    expect(cloudCommandAllowed({ ...snapshot, commands: [cmd(command)] }, command)).toBe(false);
    expect(cloudCommandAllowed({ ...snapshot, commands: [cmd(command, "pending", "2020-01-01T00:00:00Z")] }, command)).toBe(true);
    expect(cloudCommandAllowed({ ...snapshot, commands: [cmd(command === "START" ? "CLEAN" : "START")] }, command)).toBe(true);
  });
  it("keeps STOP available in any live state with a pending STOP", () => {
    for (const state of ["READY", "RUNNING", "CLEANING", "FAULT", "OFFLINE"] as const) {
      expect(cloudCommandAllowed({ ...snapshot, state, commands: [cmd("STOP")] }, "STOP")).toBe(true);
    }
  });
  it("never enables cloud manual outputs or service exit", () => {
    expect(cloudCommandAllowed(snapshot, "SET_OUTPUT")).toBe(false);
    expect(cloudCommandAllowed(snapshot, "ALL_OFF")).toBe(false);
  });
});

it("allows remote manual commands only on compatible online firmware and stopped state", () => {
  const capable = {...snapshot, remoteService:true, rawState:"STOPPED", serviceMode:true};
  expect(cloudCommandAllowed(capable,"SET_OUTPUT")).toBe(true);
  expect(cloudCommandAllowed(capable,"ALL_OFF")).toBe(true);
  expect(cloudCommandAllowed(capable,"START")).toBe(false);
  expect(cloudCommandAllowed({...capable, rawState:"RUNNING"},"SET_OUTPUT")).toBe(false);
  expect(cloudCommandAllowed({...capable, connection:"offline"},"ALL_OFF")).toBe(false);
});

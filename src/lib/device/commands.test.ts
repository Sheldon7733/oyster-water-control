import { describe, expect, it } from "vitest";
import { applyStopPriority, connectionFromLastSeen, effectiveStatus } from "./commands";
import type { DeviceCommand } from "./types";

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
    expect(q[0]!.status).toBe("acknowledged");
  });

  it("stale pending commands count as expired", () => {
    expect(effectiveStatus(cmd("START", "pending", "2020-01-01T00:00:00Z"))).toBe("expired");
  });

  it("device without any report is never shown as online", () => {
    expect(connectionFromLastSeen(null)).toBe("never_reported");
  });
});

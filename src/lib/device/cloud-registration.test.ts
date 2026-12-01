import { describe, expect, it } from "vitest";
import { telemetryState } from "./cloud-registration";

describe("real cloud report freshness", () => {
  const now = Date.parse("2026-10-29T09:42:00Z");
  it("never invents telemetry when no device has reported", () => {
    expect(telemetryState(null, now)).toBe("never_reported");
  });
  it("requires a report within the existing 15-second reporting window", () => {
    expect(telemetryState(new Date(now - 15_000).toISOString(), now)).toBe("live");
    expect(telemetryState(new Date(now - 15_001).toISOString(), now)).toBe("stale");
  });
  it("does not treat invalid or future timestamps as live telemetry", () => {
    expect(telemetryState("invalid", now)).toBe("stale");
    expect(telemetryState(new Date(now + 1).toISOString(), now)).toBe("stale");
  });
});
export interface CloudRegistrationStatus {
  identityVerified: boolean;
  accountDevice: "registered" | "not_registered";
  externalRegistration: "unverified";
  telemetry: "live" | "stale" | "never_reported";
  lastSeenAt: string | null;
  remoteEnabled: boolean;
  blockers: string[];
}

export const REMOTE_DISABLED_MESSAGE = "Remote control is unavailable: the unit has not reported in the last 90 seconds. Use Bluetooth near the unit.";

export function telemetryState(lastSeenAt: string | null, now = Date.now()): CloudRegistrationStatus["telemetry"] {
  if (!lastSeenAt) return "never_reported";
  const age = now - Date.parse(lastSeenAt);
  return Number.isFinite(age) && age >= 0 && age <= 90_000 ? "live" : "stale";
}
import { connectionFromLastSeen } from "./commands";

export interface CloudRegistrationStatus {
  identityVerified: boolean;
  accountDevice: "registered" | "not_registered";
  externalRegistration: "unverified";
  telemetry: "live" | "stale" | "never_reported";
  lastSeenAt: string | null;
  remoteEnabled: boolean;
  blockers: string[];
}

export const REMOTE_DISABLED_MESSAGE = "Remote control is unavailable: the unit has not reported in the last 15 seconds. Use Bluetooth near the unit.";

export function telemetryState(lastSeenAt: string | null, now = Date.now()): CloudRegistrationStatus["telemetry"] {
  const connection = connectionFromLastSeen(lastSeenAt, now);
  return connection === "online" ? "live" : connection === "offline" ? "stale" : "never_reported";
}

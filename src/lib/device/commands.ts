import { OUTPUTS, type CommandKind, type DeviceCommand, type DeviceSnapshot, type OutputKey } from "./types";

export const COMMAND_TTL_MS = 60_000;
/** Device counts as online only if it reported within this window. */
export const ONLINE_WINDOW_MS = 90_000;

/** A pending command past its expiry is treated as expired, whatever the DB says. */
export function effectiveStatus(cmd: DeviceCommand, now = Date.now()): DeviceCommand["status"] {
  if (cmd.status === "pending" && new Date(cmd.expiresAt).getTime() <= now) return "expired";
  return cmd.status;
}

/** STOP takes priority: queued START/CLEAN are superseded when STOP is queued. */
export function applyStopPriority(queue: DeviceCommand[], incoming: DeviceCommand): DeviceCommand[] {
  if (incoming.command !== "STOP") return [...queue, incoming];
  return [
    ...queue.map((c) =>
      c.status === "pending" && (c.command === "START" || c.command === "CLEAN")
        ? { ...c, status: "superseded" as const }
        : c,
    ),
    incoming,
  ];
}

export function connectionFromLastSeen(lastSeenAt: string | null, now = Date.now()) {
  if (!lastSeenAt) return "never_reported" as const;
  const age = now - new Date(lastSeenAt).getTime();
  return Number.isFinite(age) && age >= 0 && age <= ONLINE_WINDOW_MS ? ("online" as const) : ("offline" as const);
}

/** Cloud normal controls use telemetry, not the BLE-only service-mode flag. */
export function cloudCommandAllowed(snapshot: DeviceSnapshot | null, command: CommandKind) {
  if (snapshot?.connection !== "online") return false;
  if (command === "STOP") return true;
  if (command === "ALL_OFF") return snapshot.remoteService === true;
  if (command === "SET_OUTPUT") return snapshot.remoteService === true && snapshot.rawState === "STOPPED" && !snapshot.commands.some(c => effectiveStatus(c) === "pending");
  if (snapshot.serviceMode === true || (snapshot.remoteService && snapshot.serviceMode !== false) || snapshot.commands.some(c => ["SET_OUTPUT", "ALL_OFF"].includes(c.command) && effectiveStatus(c) === "pending")) return false;
  return (command === "START" || command === "CLEAN") && snapshot.state === "READY"
    && !snapshot.commands.some(c => c.command === command && effectiveStatus(c) === "pending");
}

/** Latest requested state per output (from SET_OUTPUT commands that are still live or acked). */
export function requestedOutputs(commands: DeviceCommand[], now = Date.now()) {
  const out: Partial<Record<OutputKey, { on: boolean; status: DeviceCommand["status"] }>> = {};
  const sorted = [...commands].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const c of sorted) {
    if (c.command === "ALL_OFF" && ["sent", "confirmed", "acknowledged"].includes(c.status)) {
      for (const o of OUTPUTS) out[o.key] = { on: false, status: c.status };
    }
    if (c.command !== "SET_OUTPUT" || !c.payload.output) continue;
    out[c.payload.output] = { on: !!c.payload.on, status: effectiveStatus(c, now) };
  }
  return out;
}

export function deviceMode(snapshot: DeviceSnapshot | null) {
  if (snapshot?.connection !== "online" || typeof snapshot.serviceMode !== "boolean") return "UNKNOWN";
  return snapshot.serviceMode ? "SERVICE" : "AUTO";
}

export function automaticControlsAllowed(snapshot: DeviceSnapshot | null) {
  return deviceMode(snapshot) === "AUTO" && !snapshot?.commands.some(c => c.command === "ALL_OFF" && c.status === "sent");
}

export function formatRuntime(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// Cloud service uses the separate OYSTER device API. User identity is verified
// server-side by the API against the existing Lovable Cloud auth project.
import { supabase } from "@/integrations/supabase/client";
import { cloudCommandAllowed, connectionFromLastSeen, ONLINE_WINDOW_MS } from "./commands";
import { REMOTE_DISABLED_MESSAGE } from "./cloud-registration";
import type { Alarm, DeviceCommand, DeviceService, DeviceSnapshot, DeviceState } from "./types";

const DEVICE_API = "https://puxbbdjwlnnxuniwnzjr.supabase.co/functions/v1/oyster-device";
const DEVICE_API_KEY = "sb_publishable_B_1voRAUTz6f_m-5QX51ng_c6uDMgLB";

class TemporaryStatusError extends Error {}

async function appApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data, error } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (error || !token) throw new Error("Sign in again to access cloud device controls.");
  const response = await fetch(`${DEVICE_API}/${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      apikey: DEVICE_API_KEY,
      Authorization: `Bearer ${token}`,
      "x-oyster-app-apikey": import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'],
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => {
    if (response.ok) throw new TemporaryStatusError("Incomplete device response.");
    return {};
  });
  if (!response.ok) {
    const message = typeof body?.error === "string" ? body.error : "Cloud device request failed.";
    if (response.status >= 500 || response.status === 408) throw new TemporaryStatusError(message);
    throw new Error(message);
  }
  return body as T;
}

type CloudStatusResponse = {
  server_time?: string;
  device: {
    id: string; name: string; hardware_id: string; firmware_version: string | null;
    wifi_ssid: string | null; eo_smps_enabled: boolean;
  };
  status: {
    state: string; runtime_seconds: number; outputs: Record<string, boolean>;
    last_seen_at: string | null;
    service_mode?: boolean | null; raw_state?: string | null; remote_service?: boolean; local_ip?: string | null;
  } | null;
  alarms: Array<{ id: string; code: string; severity: string; message: string; active: boolean; raised_at: string; cleared_at: string | null }>;
  commands: Array<{ id: string; command: string; payload: unknown; status: string; created_at: string; expires_at: string; device_message: string | null }>;
};

export function createCloudService(deviceId: string): DeviceService {
  // Retain newly queued requests until the status endpoint reads them back.
  const submitted = new Map<string, DeviceCommand>();
  const listeners = new Set<() => void>();
  // Reuse the display's authenticated read for one tap, including an in-flight read.
  // The command endpoint independently checks access and controller state.
  let recentRead: { startedAt: number; result: Promise<DeviceSnapshot> } | null = null;
  async function readStatus(startedAt: number): Promise<DeviceSnapshot> {
    const path = `app-status?device_id=${encodeURIComponent(deviceId)}`;
    // Only reads can be replayed. Never retry a command or an authorization failure.
    async function read() {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        return await appApi<CloudStatusResponse>(path, { signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    }
    const result = await read().catch(async error => {
      if (!(error instanceof TemporaryStatusError || error instanceof TypeError || error?.name === "AbortError")) throw error;
      await new Promise(resolve => setTimeout(resolve, 300));
      startedAt = Date.now();
      return read();
    });
    const d = result.device;
    const st = result.status;
    // A new heartbeat can arrive between starting the GET and receiving its response.
    // With no server clock, use the actual report timestamp as the absolute deadline.
    const seen = st?.last_seen_at ?? null;
    const receivedAt = Date.now();
    const serverNow = result.server_time ? Date.parse(result.server_time) : receivedAt;
    const anchor = result.server_time ? startedAt : receivedAt;
    const reportExpiresAt = seen ? anchor + ONLINE_WINDOW_MS - (serverNow - Date.parse(seen)) : 0;
    const fresh = connectionFromLastSeen(seen, serverNow);
    const connection = fresh === "online" && (Date.now() >= reportExpiresAt || st?.state === "OFFLINE" ||
      (typeof navigator !== "undefined" && navigator.onLine === false)) ? "offline" : fresh;
    const serverCommands = (result.commands ?? []).map(toCommand);
    for (const command of serverCommands) submitted.delete(command.id);
    return {
      name: d.name,
      hardwareId: d.hardware_id,
      firmware: d.firmware_version,
      wifiSsid: d.wifi_ssid,
      reportExpiresAt,
      wifiConnected: connection === "online" ? true : null,
      rawState: st?.raw_state ?? null,
      serviceMode: st?.service_mode ?? null,
      remoteService: st?.remote_service === true,
      ip: st?.local_ip ?? null,
      state: connection === "online" ? ((st?.state as DeviceState) ?? "OFFLINE") : "OFFLINE",
      runtimeSeconds: st?.runtime_seconds ?? 0,
      connection,
      lastSeenAt: st?.last_seen_at ?? null,
      reportedOutputs: (st?.outputs as DeviceSnapshot["reportedOutputs"]) ?? {},
      eoSmpsEnabled: d.eo_smps_enabled,
      alarms: (result.alarms ?? []).map((a): Alarm => ({
        id: a.id, code: a.code, severity: a.severity as Alarm["severity"],
        message: a.message, active: a.active, raisedAt: a.raised_at, clearedAt: a.cleared_at,
      })),
      commands: [...serverCommands, ...submitted.values()],
    };
  }

  return {
    kind: "cloud",
    onUpdate(cb) {
      listeners.add(cb);
      return () => { listeners.delete(cb); };
    },
    load() {
      const startedAt = Date.now();
      const result = readStatus(startedAt);
      recentRead = { startedAt, result };
      return result;
    },
    async cloudRegistration() {
      try {
        const current = await this.load();
        const telemetry = current.connection === "online" ? "live" : current.lastSeenAt ? "stale" : "never_reported";
        return {
          identityVerified: true,
          accountDevice: "registered" as const,
          externalRegistration: "unverified" as const,
          telemetry,
          lastSeenAt: current.lastSeenAt,
          remoteEnabled: telemetry === "live",
          blockers: current.connection === "online"
            ? ["Test the first remote command with actuator power isolated."]
            : [REMOTE_DISABLED_MESSAGE],
        };
      } catch (error) {
        return {
          identityVerified: true,
          accountDevice: "not_registered" as const,
          externalRegistration: "unverified" as const,
          telemetry: "never_reported" as const,
          lastSeenAt: null,
          remoteEnabled: false as const,
          blockers: [error instanceof Error ? error.message : "Cloud device registration has not been verified."],
        };
      }
    },
    async send(command, payload = {}) {
      const manual = command === "SET_OUTPUT" || command === "ALL_OFF";

      const now = Date.now();
      const readAge = recentRead ? now - recentRead.startedAt : Infinity;
      const read = recentRead && readAge >= 0 && readAge < 2_000 ? recentRead.result : this.load();
      recentRead = null;
      const current = await read;
      if (current.connection !== "online" || Date.now() >= (current.reportExpiresAt ?? 0) ||
          (typeof navigator !== "undefined" && navigator.onLine === false)) throw new Error(REMOTE_DISABLED_MESSAGE);
      if (!cloudCommandAllowed(current, command)) {
        throw new Error(manual ? "Remote Service Mode requires compatible firmware, fresh status and a stopped unit." : "Start and Clean require READY status, AUTO mode and no conflicting pending command.");
      }
      if (command === "SET_OUTPUT" && (!payload.output || typeof payload.on !== "boolean" || (payload.output === "eo_smps" && !current.eoSmpsEnabled))) throw new Error("Output unavailable or invalid.");
      // Fail closed unless the server confirms fresh telemetry and ownership.
      const result = await appApi<{ command: Parameters<typeof toCommand>[0] }>(
        `app-commands?device_id=${encodeURIComponent(deviceId)}`,
        { method: "POST", body: JSON.stringify({ command, payload }) },
      );
      recentRead = null; // Reads started before queueing can omit this command.
      const queued = toCommand(result.command);
      if (command === "STOP") {
        for (const old of submitted.values()) {
          if (old.status === "pending" && (old.command === "START" || old.command === "CLEAN")) old.status = "superseded";
        }
      }
      submitted.set(queued.id, queued);
      for (const notify of listeners) notify();
      return queued;
    },
  };
}

function toCommand(c: {
  id: string; command: string; payload: unknown; status: string;
  created_at: string; expires_at: string; device_message: string | null;
}): DeviceCommand {
  return {
    id: c.id,
    command: c.command as DeviceCommand["command"],
    payload: (c.payload ?? {}) as DeviceCommand["payload"],
    status: c.status as DeviceCommand["status"],
    createdAt: c.created_at,
    expiresAt: c.expires_at,
    deviceMessage: c.device_message,
  };
}

export interface CloudProvisioningResult {
  device: { id: string; name: string; hardware_id: string };
  provisioning: { device_id: string; device_token: string; endpoint: string; note: string };
}

export async function registerCloudDevice(hardwareId: string, name = "OYSTER-ESP32"): Promise<CloudProvisioningResult> {
  return appApi<CloudProvisioningResult>("app-devices", {
    method: "POST",
    body: JSON.stringify({ hardware_id: hardwareId, name }),
  });
}

export async function rotateCloudDeviceToken(hardwareId: string): Promise<CloudProvisioningResult> {
  return appApi<CloudProvisioningResult>("app-rotate-token", {
    method: "POST",
    body: JSON.stringify({ hardware_id: hardwareId }),
  });
}

export async function listCloudDevices(): Promise<Array<{ id: string; name: string; hardware_id: string; wifi_ssid?: string | null; access?: "owner" | "shared" }>> {
  const result = await appApi<{ devices: Array<{ id: string; name: string; hardware_id: string; wifi_ssid?: string | null; access?: "owner" | "shared" }> }>("app-devices");
  return result.devices ?? [];
}

export async function listSharedEmails(deviceId: string): Promise<string[]> {
  const result = await appApi<{ emails: string[] }>(`app-access?device_id=${encodeURIComponent(deviceId)}`);
  return result.emails;
}
export async function changeSharedAccess(deviceId: string, email: string, action: "grant" | "revoke"): Promise<void> {
  await appApi(`app-access?device_id=${encodeURIComponent(deviceId)}`, { method: "POST", body: JSON.stringify({ email, action }) });
}

// Browser-local, one-time handover. The server stores only the hash.
const HANDOVER_KEY = "oyster.handover";
export async function releaseForNextAccount(hardwareId: string) {
  const code = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2,"0")).join("");
  await appApi("app-handover", {method:"POST",body:JSON.stringify({action:"release",hardware_id:hardwareId,code})});
  localStorage.setItem(HANDOVER_KEY, JSON.stringify({hardwareId,code}));
}
export async function claimReleasedUnit(hardwareId: string): Promise<boolean> {
  let saved: {hardwareId?:string;code?:string};
  try { saved = JSON.parse(localStorage.getItem(HANDOVER_KEY) ?? "{}"); } catch { return false; }
  if (saved.hardwareId !== hardwareId || !saved.code) return false;
  await appApi("app-handover",{method:"POST",body:JSON.stringify({action:"claim",hardware_id:hardwareId,code:saved.code})});
  localStorage.removeItem(HANDOVER_KEY); return true;
}

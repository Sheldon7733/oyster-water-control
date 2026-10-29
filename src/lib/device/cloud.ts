// Cloud path: reads ESP32-reported state and queues commands for authenticated devices.
import { supabase } from "@/integrations/supabase/client";
import { connectionFromLastSeen } from "./commands";
import { REMOTE_DISABLED_MESSAGE } from "./cloud-registration";
import { checkCloudRegistration } from "./cloud-registration.functions";
import type { Alarm, DeviceCommand, DeviceService, DeviceSnapshot, DeviceState } from "./types";

export function createCloudService(deviceId: string): DeviceService {
  return {
    kind: "cloud",
    async load(): Promise<DeviceSnapshot> {
      const [dev, status, alarms, cmds] = await Promise.all([
        supabase.from("devices").select("*").eq("id", deviceId).single(),
        supabase.from("device_status").select("*").eq("device_id", deviceId).maybeSingle(),
        supabase.from("alarms").select("*").eq("device_id", deviceId).order("raised_at", { ascending: false }).limit(50),
        supabase.from("commands").select("*").eq("device_id", deviceId).order("created_at", { ascending: false }).limit(30),
      ]);
      if (dev.error) throw new Error(dev.error.message);
      if (status.error || alarms.error || cmds.error) throw new Error("Cloud reports could not be loaded. Remote commands remain disabled.");
      const d = dev.data;
      const st = status.data;
      const connection = connectionFromLastSeen(st?.last_seen_at ?? null);
      return {
        name: d.name,
        hardwareId: d.hardware_id,
        firmware: d.firmware_version,
        wifiSsid: d.wifi_ssid,
        state: connection === "online" ? ((st?.state as DeviceState) ?? "OFFLINE") : "OFFLINE",
        runtimeSeconds: st?.runtime_seconds ?? 0,
        connection,
        lastSeenAt: st?.last_seen_at ?? null,
        reportedOutputs: (st?.outputs as DeviceSnapshot["reportedOutputs"]) ?? {},
        eoSmpsEnabled: d.eo_smps_enabled,
        alarms: (alarms.data ?? []).map((a): Alarm => ({
          id: a.id,
          code: a.code,
          severity: a.severity as Alarm["severity"],
          message: a.message,
          active: a.active,
          raisedAt: a.raised_at,
          clearedAt: a.cleared_at,
        })),
        commands: (cmds.data ?? []).map(toCommand),
      };
    },
    async cloudRegistration() {
      const current = await this.load();
      return checkCloudRegistration({ data: { hardwareId: current.hardwareId } });
    },
    async send() {
      // Fail closed even if a caller bypasses disabled UI controls.
      throw new Error(REMOTE_DISABLED_MESSAGE);
    },
  };
}

function toCommand(c: {
  id: string;
  command: string;
  payload: unknown;
  status: string;
  created_at: string;
  expires_at: string;
  device_message: string | null;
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
